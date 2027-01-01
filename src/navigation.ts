import { prefersReducedMotion } from "./animation.ts";
import { adaptSidebar } from "./desktop.ts";
import { PlatformKey } from "./platform.ts";
import { h } from "./dom.ts";
import { TitleDisplayMode, ToolbarItemPlacement } from "./enums.ts";
import {
  DismissKey,
  HorizontalViewportKey,
  InNavigationKey,
  InListKey,
  InTabsKey,
  ScreenKey,
  ScreenModel,
  VerticalViewportKey,
} from "./keys.ts";
import { type Binding, Scope, type Value, bind, Cell, ComputedBinding, effect, environment, untracked } from "./reactive.ts";
import { OutletView, type RoutePath, type StackPage, router } from "./router.ts";
import { makeScrubbable } from "./scrub.ts";
import { renderSearch } from "./search.ts";
import { Symbol, createSymbol } from "./symbols.ts";
import { type LabelContent, renderLabel } from "./text.ts";
import { View, mountChildren, setFill } from "./view.ts";
import { applyButtonStyle } from "./controls.ts";

export interface BackAction {
  title: string;
  action: () => void;
}

/** A full screen with its content below a navigation bar. */
export function renderScreen(
  content: () => View,
  hasNavigation: boolean,
  back: BackAction | null = null,
  routed = false,
): { el: HTMLElement; bar: HTMLElement | null; title: () => string } {
  const model = new ScreenModel();
  const scope = new Scope();
  scope.provide(ScreenKey, model);
  scope.provide(InListKey, false);
  scope.provide(VerticalViewportKey, null);
  scope.provide(HorizontalViewportKey, null);
  if (back) scope.provide(DismissKey, back.action);

  const body = h("div", "sui-screen-body sui-box");
  const el = h("div", "sui-screen", {}, body);
  setFill(el, { x: true, y: true });
  scope.run(() => mountChildren(body, [content()]));

  // a list or scroll view that starts at the top scrolls below the translucent bars
  const scroller = findLeadingScroller(body);
  if (scroller) el.classList.add("sui-edge-to-edge");
  const bar = hasNavigation ? scope.run(() => renderBar(el, model, back, scroller, routed)) : null;
  if (bar) el.prepend(bar);

  return { el, bar, title: () => model.title.value };
}

function findLeadingScroller(body: HTMLElement): HTMLElement | null {
  const scroller = body.querySelector<HTMLElement>(".sui-scroll");
  for (let node: Element | null = scroller; node && node !== body; node = node.parentElement) {
    const siblings = [...(node.parentElement?.children ?? [])].filter((child) => !child.matches("dialog, .sui-layer"));
    if (siblings.length > 1) return null;
  }
  return scroller;
}

function renderBar(
  screen: HTMLElement,
  model: ScreenModel,
  back: BackAction | null,
  scroller: HTMLElement | null,
  routed: boolean,
): HTMLElement {
  const platform = environment(PlatformKey);
  const leading = h("div", "sui-bar-leading");
  const title = h("div", "sui-bar-title");
  const trailing = h("div", "sui-bar-trailing");
  const bar = h("header", "sui-bar", {}, leading, title, trailing);

  // content fades out below the bar
  const edge = h("div", "sui-bar-edge");
  if (scroller?.classList.contains("sui-list")) edge.classList.add("sui-bar-edge-grouped");
  screen.append(edge);

  const largeTitle = h("h1", "sui-large-title");
  const refresh = scroller?.querySelector(":scope > .sui-refresh");
  if (refresh) refresh.after(largeTitle);
  else if (scroller) scroller.prepend(largeTitle);
  else screen.prepend(largeTitle);

  scroller?.addEventListener(
    "scroll",
    () => {
      edge.classList.toggle("sui-bar-edge-visible", scroller.scrollTop > 2);
      // the title in the bar appears when the large title is almost gone
      bar.classList.toggle("sui-bar-collapsed", scroller.scrollTop > largeTitle.offsetHeight - 12);
    },
    { passive: true },
  );

  effect(() => {
    const text = model.title.value;
    const items = model.toolbar.value;
    const hasSearch = model.search.value !== null;
    const isLarge = text !== "" && model.displayMode.value !== TitleDisplayMode.Inline;

    largeTitle.textContent = text;
    largeTitle.hidden = !isLarge;
    for (const el of [screen, bar]) {
      el.classList.toggle("sui-inline-title", !isLarge);
      el.classList.toggle("sui-pushed", back !== null);
    }

    const itemScope = new Scope();
    untracked(() =>
      itemScope.run(() => {
        const inPlace = (placement: ToolbarItemPlacement) =>
          items.filter(
            (item) => (item instanceof ToolbarItemView ? item.placement : ToolbarItemPlacement.Automatic) === placement,
          );
        // the items of a group share one pill
        const addGroup = (side: HTMLElement, placement: ToolbarItemPlacement, className = "") => {
          const views = inPlace(placement);
          if (views.length === 0) return;
          const group = h("div", `sui-glass sui-bar-group ${className}`);
          mountChildren(group, views);
          side.append(group);
        };

        const principal = inPlace(ToolbarItemPlacement.Principal);
        leading.replaceChildren();
        title.replaceChildren();
        trailing.replaceChildren();

        const mobileBack = back && renderBackButton(back);
        const arrows = routed ? renderHistory(back) : null;
        effect(() => {
          const idiom = platform();
          const desktop = idiom === "desktop";
          bar.role = desktop ? "toolbar" : null;
          bar.ariaLabel = desktop ? text || "Navigation" : null;
          if (!principal.length) {
            const duplicate = isLarge && !desktop;
            title.replaceChildren(h(duplicate ? "span" : "h1", "", duplicate ? { "aria-hidden": "true" } : {}, text));
          }
          if (desktop && arrows) {
            mobileBack?.remove();
            leading.prepend(arrows);
          } else {
            arrows?.remove();
            if (mobileBack) leading.prepend(mobileBack);
          }
          for (const el of [screen, bar]) {
            el.classList.toggle("sui-has-bar", text !== "" || items.length > 0 || back !== null || hasSearch || (desktop && routed));
          }
        });
        addGroup(leading, ToolbarItemPlacement.CancellationAction);
        addGroup(leading, ToolbarItemPlacement.TopBarLeading);
        if (principal.length) mountChildren(title, principal);
        addGroup(trailing, ToolbarItemPlacement.TopBarTrailing);
        addGroup(trailing, ToolbarItemPlacement.ConfirmationAction, "sui-bar-prominent");
        if (trailing.childElementCount) {
          effect(() => {
            if (platform() === "duo") return fitVerticalToolbar(bar, leading, trailing);
          });
        }
      }),
    );
    return itemScope.dispose;
  });

  const isAtBottom = !environment(InTabsKey);
  effect(() => {
    const search = model.search.value;
    if (search) untracked(() => renderSearch(search, screen, bar, largeTitle, isAtBottom));
  });
  return bar;
}

/** A short Duo rail keeps Back and the tab bar. The original action group becomes a popover. */
function fitVerticalToolbar(bar: HTMLElement, leading: HTMLElement, actions: HTMLElement) {
  if (typeof ResizeObserver === "undefined" || !actions.showPopover) return;
  const more = h("button", "sui-glass sui-back sui-more", {
    type: "button", "aria-label": "More actions", "aria-haspopup": "dialog",
  }, createSymbol(Symbol.Ellipsis));
  more.popoverTargetElement = actions;
  const close = () => {
    if (actions.matches(":popover-open")) actions.hidePopover();
  };
  const restore = () => {
    close();
    more.remove();
    actions.removeAttribute("popover");
    actions.removeAttribute("role");
    actions.removeAttribute("aria-label");
    actions.style.removeProperty("--sui-menu-top");
  };
  const layout = () => {
    const style = getComputedStyle(bar);
    const available = bar.clientHeight - parseFloat(style.paddingTop) - leading.offsetHeight;
    const count = actions.querySelectorAll(".sui-button").length;
    const needed = count * 48 + actions.childElementCount * 12;
    const text = actions.querySelector(".sui-button:not(:has(.sui-symbol, .sui-label))");
    if (style.getPropertyValue("--sui-vertical").trim() !== "1" || (!text && needed <= available)) {
      if (more.parentElement) restore();
      return;
    }
    if (!more.parentElement) {
      actions.popover = "auto";
      actions.setAttribute("role", "dialog");
      actions.setAttribute("aria-label", "More actions");
      bar.append(more);
    }
    actions.style.setProperty("--sui-menu-top", more.getBoundingClientRect().top + "px");
  };
  const observer = new ResizeObserver(layout);
  observer.observe(bar);
  observer.observe(leading);
  actions.addEventListener("click", close);
  return () => {
    observer.disconnect();
    actions.removeEventListener("click", close);
    restore();
  };
}

/** Unlike the iOS stack button, the desktop arrows can also retrace sidebar changes. */
function renderHistory(back: BackAction | null): HTMLElement {
  const button = (name: string, key: string, icon: Symbol) =>
    h("button", "sui-history-" + name.toLowerCase(), {
      type: "button",
      title: name,
      "aria-label": name,
      "aria-keyshortcuts": `Meta+${key} Control+${key}`,
    }, createSymbol(icon));
  const previous = button("Back", "[", Symbol.ChevronLeft);
  const next = button("Forward", "]", Symbol.ChevronRight);
  previous.addEventListener("click", () => {
    if (back) back.action();
    else router.back();
  });
  next.addEventListener("click", () => history.forward());
  effect(() => {
    previous.disabled = !back && !router.current?.entry.index;
    next.disabled = !router.canGoForward;
  });
  return h("div", "sui-history", {}, previous, next);
}

function renderBackButton({ title, action }: BackAction): HTMLElement {
  const label = title === "Back" ? title : `Back to ${title}`;
  const el = h("button", "sui-glass sui-back", { type: "button", "aria-label": label }, createSymbol(Symbol.ChevronLeft));
  el.addEventListener("click", action);
  return el;
}

class ToolbarItemView extends View {
  readonly placement: ToolbarItemPlacement;
  readonly content: View;

  constructor(placement: ToolbarItemPlacement, content: View) {
    super();
    this.placement = placement;
    this.content = content;
  }

  protected build(): HTMLElement {
    return this.content.render();
  }
}

export function ToolbarItem({ placement }: { placement: ToolbarItemPlacement }, content: View): View {
  return new ToolbarItemView(placement, content);
}

class NavigationStackView extends View {
  readonly content: View;

  constructor(content: View) {
    super();
    this.content = content;
  }

  protected build(): HTMLElement {
    if (this.content instanceof OutletView) return this.content.render();
    return renderScreen(() => this.content, true).el;
  }
}

/** Gives a navigation bar to the pages of a layout, or to a single view such as the content of a sheet. */
export function NavigationStack(content: View): View {
  return new NavigationStackView(content).environment(InNavigationKey, true);
}

function opensHere(event: MouseEvent): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

class NavigationLinkView extends View {
  readonly label: LabelContent;
  readonly path: RoutePath;

  constructor(label: LabelContent, path: RoutePath) {
    super();
    this.label = label;
    this.path = path;
  }

  protected build(): HTMLElement {
    const el = h("a", "sui-button sui-link", { href: router.href(this.path) }, renderLabel(this.label));
    applyButtonStyle(el);
    el.addEventListener("pointerenter", () => router.preload(this.path), { once: true });
    el.addEventListener("click", (event) => {
      if (!opensHere(event)) return;
      event.preventDefault();
      router.push(this.path);
    });
    setFill(el, {});
    return el;
  }
}

/** A link to a page of the app. The value is its path. */
export function NavigationLink(label: LabelContent, { value }: { value: RoutePath }): View {
  return new NavigationLinkView(label, value);
}

// Tabs

class TabItem<T = unknown> {
  readonly title: string;
  readonly symbol: Symbol;
  /** The path of a tab with routes. Otherwise what the selection of the `TabView` is when this tab is open. */
  readonly value: T;
  readonly content: (() => View) | null;
  readonly badgeValue: Value<string | number | null>;

  constructor(
    title: string,
    symbol: Symbol,
    value: T,
    content: (() => View) | null,
    badge: Value<string | number | null> = null,
  ) {
    this.title = title;
    this.symbol = symbol;
    this.value = value;
    this.content = content;
    this.badgeValue = badge;
  }

  /** Zero and `null` hide the badge. */
  badge(value: Value<string | number | null>): TabItem<T> {
    return new TabItem(this.title, this.symbol, this.value, this.content, value);
  }
}

/** In a layout, the value is a path of the app. */
export function Tab(title: string, options: { systemImage: Symbol; value: RoutePath }): TabItem<RoutePath>;
/** Without routes, a tab has content. It needs a value when the `TabView` has a selection. */
export function Tab<T>(title: string, options: { systemImage: Symbol; value: T }, content: () => View): TabItem<T>;
export function Tab(title: string, options: { systemImage: Symbol }, content: () => View): TabItem<undefined>;
export function Tab(
  title: string,
  { systemImage, value }: { systemImage: Symbol; value?: unknown },
  content: (() => View) | null = null,
): TabItem {
  return new TabItem(title, systemImage, value, content);
}

class TabViewView extends View {
  readonly content: View | null;
  readonly tabs: TabItem[];
  readonly selection: Binding<number>;

  constructor(content: View | null, tabs: TabItem[], selection: Binding<number>) {
    super();
    this.content = content;
    this.tabs = tabs;
    this.selection = selection;
  }

  protected build(): HTMLElement {
    Scope.current!.provide(InTabsKey, true);
    const main = h("div", "sui-tab-content sui-box");
    const bar = h("nav", "sui-glass sui-tab-bar", {}, h("div", "sui-tab-selection"));
    bar.style.setProperty("--sui-count", String(this.tabs.length));
    const el = h("div", "sui-tab-view", {}, main, bar);
    setFill(el, { x: true, y: true });

    if (this.content) {
      mountChildren(main, [this.content]);
      this.renderLinks(main, bar);
    } else {
      this.renderButtons(main, bar);
    }
    adaptSidebar(el, bar, main);
    return el;
  }

  private renderLinks(main: HTMLElement, bar: HTMLElement): void {
    // a tab opens again with the pages that it had
    const stacks = new Map<string, readonly StackPage[]>();
    const links = this.tabs.map((tab) => {
      const path = tab.value as RoutePath;
      const link = h("a", "sui-tab", { href: router.href(path) });
      link.addEventListener("click", (event) => {
        if (!opensHere(event)) return;
        event.preventDefault();
        if (link.getAttribute("aria-current") !== "page") router.select(path, stacks.get(path));
        else if (router.path !== path) router.backToRoot(path);
        else scrollToTop(main);
      });
      fillTab(link, tab);
      bar.append(link);
      return { path, link };
    });

    const tabOf = (path: string) =>
      links
        .filter((tab) => tab.path === "/" || path === tab.path || path.startsWith(`${tab.path}/`))
        .sort((a, b) => b.path.length - a.path.length)[0];

    effect(() => {
      const selected = tabOf(router.path);
      const { stack } = router;
      // a page can be open in the stack of another tab
      if (selected && tabOf(stack[0]!.path.split("?")[0]!) === selected) stacks.set(selected.path, stack);
      markSelected(
        bar,
        links.map(({ link }) => link),
        selected ? links.indexOf(selected) : -1,
      );
    });
    const elements = links.map(({ link }) => link);
    makeScrubbable(bar, elements, (index) => elements[index]!.click());
  }

  private renderButtons(main: HTMLElement, bar: HTMLElement): void {
    const scope = Scope.current!;
    const panes = new Map<number, HTMLElement>();
    const buttons = this.tabs.map((tab, index) => {
      const button = h("button", "sui-tab", { type: "button" });
      button.addEventListener("click", () => {
        if (this.selection.value === index) scrollToTop(main);
        this.selection.value = index;
      });
      fillTab(button, tab);
      bar.append(button);
      return button;
    });

    makeScrubbable(bar, buttons, (index) => (this.selection.value = index));

    effect(() => {
      const selected = this.selection.value;
      untracked(() => {
        const tab = this.tabs[selected];
        if (tab && !panes.has(selected)) {
          const pane = scope.run(() => renderScreen(tab.content!, false).el);
          pane.classList.add("sui-page");
          panes.set(selected, pane);
          main.append(pane);
        }
        for (const [index, pane] of panes) pane.classList.toggle("sui-page-hidden", index !== selected);
        markSelected(bar, buttons, selected);
      });
    });
  }
}

/** What iOS does for a tap on the tab that is already selected. */
function scrollToTop(content: HTMLElement): void {
  const behavior = prefersReducedMotion() ? "auto" : "smooth";
  for (const el of content.querySelectorAll(".sui-scroll, .sui-screen-body")) {
    if (!el.closest(".sui-page-hidden, dialog")) el.scrollTo({ top: 0, behavior });
  }
}

function markSelected(bar: HTMLElement, tabs: HTMLElement[], selected: number): void {
  for (const [index, tab] of tabs.entries()) {
    if (index === selected) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  }
  bar.classList.toggle("sui-no-selection", selected < 0);
  if (selected >= 0) bar.style.setProperty("--sui-index", String(selected));
}

function fillTab(el: HTMLElement, tab: TabItem): void {
  const icon = h("span", "sui-tab-icon", {}, createSymbol(tab.symbol));
  const badge = h("span", "sui-badge");
  icon.append(badge);
  el.append(icon, h("span", "", {}, tab.title));
  bind(tab.badgeValue, (value) => {
    badge.textContent = value ? String(value) : "";
    badge.hidden = !value;
  });
}

/**
 * In a layout: `TabView(this.context.content, Tab("Home", { systemImage: Symbol.House, value: "/" }), ...)`.
 * Without routes: `TabView(Tab("Home", { systemImage: Symbol.House }, () => new Home()), ...)`.
 * It can start with `{ selection }`, a binding to the value of the open tab.
 */
export function TabView(content: View, ...tabs: TabItem<RoutePath>[]): View;
export function TabView<T>(options: { selection: Binding<T> }, ...tabs: TabItem<NoInfer<T>>[]): View;
export function TabView(...tabs: TabItem[]): View;
export function TabView(...args: (View | { selection: Binding<unknown> } | TabItem)[]): View {
  const tabs = args.filter((arg) => arg instanceof TabItem);
  const [first] = args;
  if (first instanceof View) return new TabViewView(first, tabs, new Cell(0));
  if (first === undefined || first instanceof TabItem) return new TabViewView(null, tabs, new Cell(0));

  const { selection } = first;
  const index = new ComputedBinding(
    () => tabs.findIndex((tab) => Object.is(tab.value, selection.value)),
    (next) => (selection.value = tabs[next]!.value),
  );
  return new TabViewView(null, tabs, index);
}
