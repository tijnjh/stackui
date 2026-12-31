import { h } from "./dom.ts";
import { Component } from "./component.ts";
import { InNavigationKey } from "./keys.ts";
import { type BackAction, renderScreen } from "./navigation.ts";
import { type PageElements, interrupt, transition } from "./page-transition.ts";
import { isDesktop } from "./platform.ts";
import { Scope, Cell, derived, effect, environment, untracked } from "./reactive.ts";
import { type Segment, compareSegments, matchSegments, parseRouteFile } from "./route-path.ts";
import { View, mountChildren, setFill } from "./view.ts";

declare global {
  namespace StackUI {
    /** The Vite plugin adds the paths of the app here. */
    interface Register {}
  }
}

type Path = StackUI.Register extends { path: infer P extends string } ? P : string;

/** A path of the app, checked against the files in the routes directory. */
export type RoutePath = Path | `${Path}?${string}`;

export interface RouteContext<Params extends string = never> {
  params: Record<Params, string>;
  query: URLSearchParams;
}

export interface LayoutContext {
  /** The page, or the next layout. */
  content: View;
}

type PageClass = new (context: RouteContext<string>) => Component;
type Layout = new (context: LayoutContext) => Component;
type Loader = () => Promise<unknown>;

/** The default export of `virtual:stackui/routes`. */
export interface RouteManifest {
  files: Record<string, Loader>;
  /** The routes directory, for example `/src/routes`. */
  root: string;
  /** The base path of the app. */
  base: string;
}

interface Route {
  segments: Segment[];
  page: Loader;
  layouts: Loader[];
}

/** A page in a navigation stack. */
export interface StackPage {
  /** With the query. */
  path: string;
  /** The same key means the same page, with its state. */
  key: string;
  /** The title of the page below it. */
  backTitle: string;
}

/** What the router saves with each entry of the browser history. */
interface Entry {
  index: number;
  /** The navigation stack, from its first page to the current one. */
  stack: StackPage[];
}

interface Match {
  url: string;
  path: string;
  entry: Entry;
  layouts: Layout[];
  page: () => View;
  /** False when the browser has already shown an animation, for example for a swipe from the edge. */
  isAnimated: boolean;
}

class Router {
  readonly #current = new Cell<Match | null>(null);
  readonly #path = new Cell("/");
  #routes: Route[] = [];
  #notFound: { page: Loader | null; layouts: Loader[] } = { page: null, layouts: [] };
  #base = "";
  #navigation = 0;
  #lastIndex = 0;
  #title = "";

  /** The path of the current page, without the query. Reading it in a view tracks it. */
  get path(): string {
    return this.#path.value;
  }

  get current(): Match | null {
    return this.#current.value;
  }

  /** Open a page on top of the current one. */
  push(path: RoutePath): void {
    const { index, stack } = this.#entry();
    this.#navigate({ index: index + 1, stack: [...stack, { path, key: uniqueKey(), backTitle: this.#title }] }, false);
  }

  /** Open a page in place of the current one. */
  replace(path: RoutePath): void {
    const { index, stack } = this.#entry();
    const { path: current, key, backTitle } = stack.at(-1)!;
    const page = { path, key: path === current ? key : uniqueKey(), backTitle };
    this.#navigate({ index, stack: stack.length > 1 ? [...stack.slice(0, -1), page] : [firstPage(path)] }, true);
  }

  /** The navigation stack of the current page. */
  get stack(): readonly StackPage[] {
    return this.#entry().stack;
  }

  /** Open a page as the first one of its navigation stack, like a change of tab. Or open the stack that a tab had. */
  select(path: RoutePath, stack: readonly StackPage[] = [firstPage(path)]): void {
    const { index } = this.#entry();
    // each page gets an entry in the history, so that going back stays in the tab
    const entries = stack.map((_, depth) => ({ index: index + 1 + depth, stack: stack.slice(0, depth + 1) }));
    for (const entry of entries.slice(0, -1)) this.#save(entry, false);
    this.#navigate(entries.at(-1)!, false);
  }

  /** Only offer Forward for entries observed in this session. A push discards the forward branch. */
  get canGoForward(): boolean {
    const current = this.current;
    return current !== null && current.entry.index < this.#lastIndex;
  }

  back(): void {
    history.back();
  }

  /** Go back to the first page of the navigation stack, which is at this path. */
  backToRoot(path: RoutePath): void {
    const depth = this.#entry().stack.length - 1;
    if (depth > 0) history.go(-depth);
    else this.replace(path);
  }

  /** Load the code of a page before it opens. */
  preload(path: RoutePath): void {
    const found = this.#find(path.split("?")[0]!);
    // a failure shows when the page really opens
    for (const load of [...found.layouts, ...(found.page ? [found.page] : [])]) load().catch(() => {});
  }

  /** The address for a link, with the base path. */
  href(path: string): string {
    return this.#base + path;
  }

  /** Where the back button of the current page goes, or `null` for the first page of a stack. */
  backAction(match: Match): BackAction | null {
    const { stack } = match.entry;
    if (stack.length > 1) return { title: stack.at(-1)!.backTitle || "Back", action: () => this.back() };

    // a page that was opened by its address goes back to the page above it
    const parts = match.path.split("/").filter(Boolean);
    for (let length = parts.length - 1; length > 0; length--) {
      const parent = `/${parts.slice(0, length).join("/")}`;
      if (this.#find(parent).page !== this.#notFound.page) {
        return { title: "Back", action: () => this.replace(parent as RoutePath) };
      }
    }
    return null;
  }

  setTitle(title: string): void {
    this.#title = title;
    if (title) document.title = title;
  }

  start(manifest: RouteManifest): () => void {
    this.#base = manifest.base.replace(/\/$/, "");
    this.#readManifest(manifest);
    this.#lastIndex = this.#entry().index;

    const onPopState = (event: PopStateEvent) => void this.#load(!event.hasUAVisualTransition);
    window.addEventListener("popstate", onPopState);
    void this.#load();

    return () => {
      window.removeEventListener("popstate", onPopState);
      this.#navigation++;
      this.#current.value = null;
    };
  }

  #readManifest({ files, root }: RouteManifest): void {
    const parsed = Object.entries(files).map(([file, load]) => {
      const name = file.slice(root.length + 1);
      return { directory: name.split("/").slice(0, -1).join("/"), load, route: parseRouteFile(name) };
    });

    const layouts = new Map<string, Loader>();
    for (const { route, load } of parsed) if (route.kind === "layout") layouts.set(route.directory, load);

    const layoutsOf = (directory: string) => {
      const parts = directory ? directory.split("/") : [];
      return ["", ...parts.map((_, index) => parts.slice(0, index + 1).join("/"))].flatMap(
        (path) => layouts.get(path) ?? [],
      );
    };

    this.#routes = parsed
      .flatMap(({ directory, load, route }) =>
        route.kind === "page" ? [{ segments: route.segments, page: load, layouts: layoutsOf(directory) }] : [],
      )
      .sort((a, b) => compareSegments(a.segments, b.segments));
    const notFound = parsed.find(({ route }) => route.kind === "not-found");
    this.#notFound = { page: notFound?.load ?? null, layouts: layoutsOf("") };
  }

  #find(path: string): { page: Loader | null; layouts: Loader[]; params: Record<string, string> } {
    for (const route of this.#routes) {
      const params = matchSegments(route.segments, path);
      if (params) return { page: route.page, layouts: route.layouts, params };
    }
    return { ...this.#notFound, params: {} };
  }

  #entry(): Entry {
    const entry = (history.state as { stackui?: Entry } | null)?.stackui;
    return entry?.stack ? entry : { index: 0, stack: [firstPage(this.#location())] };
  }

  #save(entry: Entry, replaces: boolean): void {
    const url = this.href(entry.stack.at(-1)!.path);
    if (replaces) history.replaceState({ stackui: entry }, "", url);
    else {
      history.pushState({ stackui: entry }, "", url);
      this.#lastIndex = entry.index;
    }
  }

  #navigate(entry: Entry, replaces: boolean): void {
    this.#save(entry, replaces);
    void this.#load();
  }

  /** The current path with its query, without the base path. */
  #location(): string {
    const { pathname, search } = window.location;
    return ((pathname.startsWith(this.#base) ? pathname.slice(this.#base.length) : pathname) || "/") + search;
  }

  async #load(isAnimated = true): Promise<void> {
    const navigation = ++this.#navigation;
    const { search } = window.location;
    const path = this.#location().slice(0, search ? -search.length : undefined);
    const entry = this.#entry();
    this.#lastIndex = Math.max(this.#lastIndex, entry.index);
    const found = this.#find(path);
    this.#path.value = path;

    let layouts: Layout[] = [];
    let page: () => View;
    try {
      layouts = await Promise.all(found.layouts.map((load) => loadDefault<Layout>(load)));
      const Page = found.page && (await loadDefault<PageClass>(found.page));
      const context = { params: found.params, query: new URLSearchParams(search) };
      page = Page ? () => new Page(context) : () => message("Page not found", path);
    } catch (error) {
      console.error(error);
      page = () => message("This page did not load", "Check your connection and try again.");
    }

    // a newer navigation started while this one was loading
    if (navigation !== this.#navigation) return;
    this.#current.value = { url: path + search, path, entry, layouts, page, isAnimated };
  }
}

/** The first page of a stack is the same page each time, so a tab keeps its state. */
function firstPage(path: string): StackPage {
  return { path, key: `root ${path}`, backTitle: "" };
}

let keys = 0;

/** Also unique after a reload, because the history keeps the old keys. */
function uniqueKey(): string {
  return `page ${Date.now()} ${++keys}`;
}

const components = new WeakMap<Loader, unknown>();

async function loadDefault<T>(load: Loader): Promise<T> {
  if (!components.has(load)) {
    const { default: component } = (await load()) as { default?: unknown };
    if (!(typeof component === "function" && component.prototype instanceof Component)) {
      throw new Error("A route file must have a class that extends Component as its default export");
    }
    components.set(load, component);
  }
  return components.get(load) as T;
}

export const router = new Router();

/** Shows layout number `layouts.length`, or the page when there are no more layouts. */
export class OutletView extends View {
  readonly parents: Layout[];

  constructor(parents: Layout[] = []) {
    super();
    this.parents = parents;
  }

  protected build(): HTMLElement {
    const el = h("div", "sui-outlet sui-box");
    setFill(el, { x: true, y: true });
    const { parents } = this;

    // during a change of layouts, an old outlet can still see the new match
    const match = derived(() => {
      const { current } = router;
      return current && parents.every((layout, index) => current.layouts[index] === layout) ? current : null;
    });
    const layout = derived(() => match.value?.layouts[parents.length] ?? null);
    const isPage = derived(() => match.value !== null && layout.value === null);

    mountChildren(el, [
      () => {
        const Layout = layout.value;
        if (Layout) return new Layout({ content: new OutletView([...parents, Layout]) });
        return isPage.value ? new PagesView(() => match.value) : null;
      },
    ]);
    return el;
  }
}

interface OpenPage extends PageElements {
  key: string;
  index: number;
  path: string;
  isRoot: boolean;
  /** The key of the first page of its stack. */
  stack: string;
  scope: Scope;
  title: () => string;
  focused: Element | null;
}

const maxOpenPages = 12;

/** Keeps the pages below the current one alive, so that going back restores their state and scroll position. */
class PagesView extends View {
  readonly match: () => Match | null;

  constructor(match: () => Match | null) {
    super();
    this.match = match;
  }

  protected build(): HTMLElement {
    // the bars are above all pages, so that pages slide below them
    const bars = h("div", "sui-bars");
    const el = h("div", "sui-pages", {}, bars);
    setFill(el, { x: true, y: true });
    const owner = Scope.current!;
    let pages: OpenPage[] = [];
    let active: OpenPage | null = null;
    let changes = 0;
    const title = new Cell<(() => string) | null>(null);

    const close = (page: OpenPage) => {
      page.scope.dispose();
      page.el.remove();
      page.bar?.remove();
    };

    const show = (match: Match) => {
      const { index, stack } = match.entry;
      const { key } = stack.at(-1)!;
      const previous = active;
      if (previous?.key === key) {
        previous.index = index;
        return;
      }

      let page = pages.find((candidate) => candidate.key === key);
      if (!page) {
        page = openPage(owner, key, match);
        el.append(page.el);
        if (page.bar) bars.append(page.bar);
      }

      const direction = previous && match.isAnimated ? directionBetween(previous, page, index) : 0;
      const inSidebar = isDesktop(el) && document.activeElement?.closest(".sui-tab-bar");
      if (previous && !inSidebar) previous.focused = document.activeElement;
      page.index = index;
      active = page;
      title.value = page.title;
      // the most recent page is last
      pages = [...pages.filter((candidate) => candidate !== page), page];

      // pages in front of this one are gone, but first pages of tabs stay
      const stale = pages.filter(
        (other) => other !== page && !other.key.startsWith("root ") && other.index >= index,
      );
      const excess = pages.slice(0, Math.max(0, pages.length - maxOpenPages));
      const closing = new Set([...stale, ...excess]);
      pages = pages.filter((other) => !closing.has(other));
      for (const other of closing) if (other !== previous) close(other);

      const interrupted = interrupt(el, [...pages, ...closing]);
      for (const other of [...pages, ...closing]) {
        other.el.classList.toggle("sui-page-hidden", other !== page);
        other.bar?.classList.toggle("sui-page-hidden", other !== page);
      }

      // Arrow navigation can continue in the sidebar. A push still moves focus to the detail pane.
      if (!inSidebar) {
        if (page.focused instanceof HTMLElement && page.focused !== document.body) page.focused.focus({ preventScroll: true });
        else if (previous) page.el.focus({ preventScroll: true });
      }

      // the row that opened the other page was still selected
      for (const row of page.el.querySelectorAll(".sui-selected")) row.classList.remove("sui-selected");

      if (!previous) return;
      const change = ++changes;
      void transition(el, previous, page, direction, interrupted, () => change === changes).then(() => {
        if (closing.has(previous)) close(previous);
      });
    };

    effect(() => {
      const match = this.match();
      if (match) untracked(() => show(match));
    });
    effect(() => router.setTitle(title.value?.() ?? ""));
    return el;
  }
}

function openPage(owner: Scope, key: string, match: Match): OpenPage {
  const scope = new Scope(owner);
  const back = router.backAction(match);
  const { el, bar, title } = scope.run(() => {
    const isInNavigation = environment(InNavigationKey);
    try {
      return renderScreen(() => match.page(), isInNavigation, back, true);
    } catch (error) {
      console.error(error);
      return renderScreen(() => message("Something went wrong", "This page could not be shown."), isInNavigation, back, true);
    }
  });
  el.classList.add("sui-page");
  el.tabIndex = -1;
  const { index, stack } = match.entry;
  const isRoot = stack.length === 1;
  return { key, index, path: match.path, isRoot, stack: stack[0]!.key, el, bar, scope, title, focused: null };
}

/** 1 for a page on top of the previous one, -1 for a page below it, and 0 for a change of tab. */
function directionBetween(previous: OpenPage, page: OpenPage, index: number): number {
  if (page.stack === previous.stack) return Math.sign(index - previous.index);
  // a page that was opened by its address is the first of its stack, and still has a page above it in the path
  return previous.isRoot && page.path !== "/" && previous.path.startsWith(`${page.path}/`) ? -1 : 0;
}

function message(title: string, detail: string): View {
  const content = h("div", "sui-message", { role: "alert" }, h("h1", "", {}, title), h("p", "", {}, detail));
  return new ElementView(content);
}

class ElementView extends View {
  readonly el: HTMLElement;

  constructor(el: HTMLElement) {
    super();
    this.el = el;
  }

  protected build(): HTMLElement {
    return this.el;
  }
}
