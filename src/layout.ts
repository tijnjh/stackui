import { h, px } from "./dom.ts";
import { Alignment, Axis, HorizontalAlignment, VerticalAlignment } from "./enums.ts";
import { HorizontalViewportKey, InListKey, ListStyleKey, RefreshKey, VerticalViewportKey } from "./keys.ts";
import { LazyViewport } from "./lazy.ts";
import { makeRefreshable } from "./refresh.ts";
import { makeSwipeable } from "./swipe.ts";
import { Scope, type Value, bind, environment } from "./reactive.ts";
import { type Color, type ShapeStyle, applyFill } from "./style.ts";
import { type Child, type Shape, View, isOptions, mountChildren, setFill } from "./view.ts";

interface StackOptions<A> {
  alignment?: A;
  spacing?: Value<number>;
}

type StackArguments<O> = [options: O, ...children: Child[]] | Child[];

function splitOptions<O extends object>(args: StackArguments<O>): [O, Child[]] {
  const [first, ...rest] = args;
  return isOptions(first) ? [first as O, rest as Child[]] : [{} as O, args as Child[]];
}

class StackView extends View {
  protected override paintsOnBase = true;
  readonly axis: Axis;
  readonly options: StackOptions<HorizontalAlignment | VerticalAlignment>;
  readonly children: Child[];
  readonly isLazy: boolean;

  constructor(
    axis: Axis,
    options: StackOptions<HorizontalAlignment | VerticalAlignment>,
    children: Child[],
    isLazy = false,
  ) {
    super();
    this.axis = axis;
    this.options = options;
    this.children = children;
    this.isLazy = isLazy;
  }

  protected build(): HTMLElement {
    const isVertical = this.axis === Axis.Vertical;
    const el = h("div", isVertical ? "sui-box sui-vstack" : "sui-hstack");
    if (this.options.alignment) el.style.alignItems = this.options.alignment;
    bind(this.options.spacing ?? 8, (spacing) => (el.style.gap = px(spacing)));
    if (this.isLazy) {
      // the size must not depend on which rows there are
      setFill(el, { x: isVertical, y: !isVertical });
      mountChildren(el, this.children, { viewport: environment(isVertical ? VerticalViewportKey : HorizontalViewportKey) });
      return el;
    }
    if (this.options.spacing === undefined) el.classList.add("sui-default-spacing");
    setFill(el, {});
    mountChildren(el, this.children);
    return el;
  }
}

export function VStack(...args: StackArguments<StackOptions<HorizontalAlignment>>): View {
  return new StackView(Axis.Vertical, ...splitOptions<StackOptions<HorizontalAlignment>>(args));
}

export function HStack(...args: StackArguments<StackOptions<VerticalAlignment>>): View {
  return new StackView(Axis.Horizontal, ...splitOptions<StackOptions<VerticalAlignment>>(args));
}

/**
 * A `VStack` for many views in a `ScrollView`. It only makes the views of a `ForEach` that are near the screen.
 * They keep their state while they are away.
 */
export function LazyVStack(...args: StackArguments<StackOptions<HorizontalAlignment>>): View {
  return new StackView(Axis.Vertical, ...splitOptions<StackOptions<HorizontalAlignment>>(args), true);
}

/** Like `LazyVStack`, in a `ScrollView` with a horizontal axis. */
export function LazyHStack(...args: StackArguments<StackOptions<VerticalAlignment>>): View {
  return new StackView(Axis.Horizontal, ...splitOptions<StackOptions<VerticalAlignment>>(args), true);
}

class ZStackView extends View {
  protected override paintsOnBase = true;
  readonly alignment: Alignment;
  readonly children: Child[];

  constructor(alignment: Alignment, children: Child[]) {
    super();
    this.alignment = alignment;
    this.children = children;
  }

  protected build(): HTMLElement {
    const el = h("div", "sui-zstack");
    el.style.placeItems = this.alignment;
    setFill(el, {});
    mountChildren(el, this.children);
    return el;
  }
}

/** Later children are in front. */
export function ZStack(...args: StackArguments<{ alignment?: Alignment }>): View {
  const [{ alignment = Alignment.Center }, children] = splitOptions<{ alignment?: Alignment }>(args);
  return new ZStackView(alignment, children);
}

class SpacerView extends View {
  readonly minLength: number;

  constructor(minLength: number) {
    super();
    this.minLength = minLength;
  }

  protected build(): HTMLElement {
    const el = h("div", "sui-spacer");
    el.style.flexBasis = px(this.minLength);
    return el;
  }
}

export function Spacer({ minLength = 0 }: { minLength?: number } = {}): View {
  return new SpacerView(minLength);
}

class DividerView extends View {
  protected build(): HTMLElement {
    const el = h("div", "sui-divider", { role: "separator" });
    setFill(el, { x: true, y: false });
    return el;
  }
}

export function Divider(): View {
  return new DividerView();
}

class ScrollViewView extends View {
  readonly axis: Axis;
  readonly showsIndicators: boolean;
  readonly children: Child[];

  constructor(axis: Axis, showsIndicators: boolean, children: Child[]) {
    super();
    this.axis = axis;
    this.showsIndicators = showsIndicators;
    this.children = children;
  }

  protected build(): HTMLElement {
    const isVertical = this.axis === Axis.Vertical;
    const content = h("div", isVertical ? "sui-box sui-vstack" : "sui-hstack");
    const el = h("div", isVertical ? "sui-scroll" : "sui-scroll-x", {}, content);
    provideViewport(el, content, this.axis);
    mountChildren(content, this.children);
    const refresh = environment(RefreshKey);
    if (refresh && isVertical) makeRefreshable(el, refresh);
    if (!this.showsIndicators) el.classList.add("sui-no-indicators");
    setFill(el, { x: true, y: isVertical });
    return el;
  }
}

interface ScrollOptions {
  showsIndicators?: boolean;
}

/** Scrolls vertically, unless it starts with another axis. */
export function ScrollView(axis: Axis, ...args: StackArguments<ScrollOptions>): View;
export function ScrollView(...args: StackArguments<ScrollOptions>): View;
export function ScrollView(...args: [Axis, ...StackArguments<ScrollOptions>] | StackArguments<ScrollOptions>): View {
  const [first, ...rest] = args;
  const hasAxis = typeof first === "string";
  const [{ showsIndicators = true }, children] = splitOptions<ScrollOptions>(
    (hasAxis ? rest : args) as StackArguments<ScrollOptions>,
  );
  return new ScrollViewView(hasAxis ? first : Axis.Vertical, showsIndicators, children);
}

/** Lets the content be lazy. Without a layout, as in tests with jsdom, there is no way to know what is on the screen. */
function provideViewport(scroller: HTMLElement, content: HTMLElement, axis: Axis, onLayout?: () => void): void {
  if (typeof ResizeObserver === "undefined") return;
  const key = axis === Axis.Vertical ? VerticalViewportKey : HorizontalViewportKey;
  Scope.current!.provide(key, new LazyViewport(scroller, content, axis, onLayout));
}

// Shapes

class ShapeView extends View implements Shape {
  protected override paintsOnBase = true;
  readonly clipPath: string;
  readonly isCircle: boolean;
  readonly fillStyle: Value<ShapeStyle> | null;
  readonly strokeStyle: { color: Value<Color>; lineWidth: number } | null;

  constructor(clipPath: string, isCircle = false) {
    super();
    this.clipPath = clipPath;
    this.isCircle = isCircle;
    this.fillStyle = null;
    this.strokeStyle = null;
  }

  fill(style: Value<ShapeStyle>): this {
    return this.with({ fillStyle: style });
  }

  /** An outline instead of a filled shape. */
  stroke(color: Value<Color>, { lineWidth = 1 }: { lineWidth?: number } = {}): this {
    return this.with({ strokeStyle: { color, lineWidth } });
  }

  clip(el: HTMLElement): void {
    el.style.clipPath = this.clipPath;
  }

  protected build(): HTMLElement {
    const el = h("div", "sui-shape");
    setFill(el, { x: true, y: true });

    const paint = h("div", "sui-shape-paint");
    if (this.isCircle) paint.classList.add("sui-circle");
    paint.style.borderRadius = this.isCircle ? "50%" : (/round (.+)\)/.exec(this.clipPath)?.[1] ?? "0");
    el.append(paint);

    if (this.strokeStyle) {
      const { color, lineWidth } = this.strokeStyle;
      bind(color, ({ css }) => (paint.style.border = `${lineWidth}px solid ${css}`));
    }
    if (this.fillStyle !== null) bind(this.fillStyle, (style) => applyFill(paint, style));
    else if (!this.strokeStyle) paint.style.background = "currentColor";
    return el;
  }
}

export type { ShapeView };

export function Rectangle(): ShapeView {
  return new ShapeView("inset(0)");
}

export function RoundedRectangle({ cornerRadius }: { cornerRadius: number }): ShapeView {
  return new ShapeView(`inset(0 round ${px(cornerRadius)})`);
}

export function Capsule(): ShapeView {
  return new ShapeView("inset(0 round 9999px)");
}

export function Circle(): ShapeView {
  return new ShapeView("circle(closest-side)", true);
}

// Lists

class ListView extends View {
  readonly children: Child[];
  readonly isForm: boolean;

  constructor(children: Child[], isForm = false) {
    super();
    this.children = children;
    this.isForm = isForm;
  }

  protected build(): HTMLElement {
    const content = h("div", "sui-list-content");
    const el = h("div", `sui-scroll sui-list${this.isForm ? " sui-form" : ""}`, {}, content);
    el.dataset.style = environment(ListStyleKey);
    setFill(el, { x: true, y: true });
    provideViewport(el, content, Axis.Vertical, () => alignSeparators(content));
    mountRows(content, this.children);
    el.addEventListener("click", selectRow);
    const refresh = environment(RefreshKey);
    if (refresh) makeRefreshable(el, refresh);
    return el;
  }
}

/** A separator starts at the first text of the row above it, like the default `listRowSeparatorLeading` in SwiftUI. */
function alignSeparators(content: HTMLElement): void {
  const isRtl = getComputedStyle(content).direction === "rtl";
  const starts = [...content.querySelectorAll<HTMLElement>(".sui-row")].map((row) => {
    const text = row.querySelector(".sui-text:not(.sui-segmented *, .sui-swipe-actions *), .sui-input");
    if (!text?.getClientRects().length) return { row, start: null };
    const [outer, inner] = [row.getBoundingClientRect(), text.getBoundingClientRect()];
    return { row, start: isRtl ? outer.right - inner.right : inner.left - outer.left };
  });
  // written after all of them are read, so that the page is laid out once
  const set = (row: Element | null, name: string, start: number | null) => {
    if (!(row instanceof HTMLElement) || !row.matches(".sui-row")) return;
    if (start === null) row.style.removeProperty(name);
    else row.style.setProperty(name, px(start));
  };
  for (const { row, start } of starts) {
    set(row, "--sui-text-start", start);
    set(row.nextElementSibling, "--sui-separator-start", start);
  }
}

/** A row stays selected while the page that it opened is there. The router clears it. Other rows only light up. */
function selectRow(event: MouseEvent): void {
  const row = (event.target as Element).closest(".sui-row > .sui-button");
  if (!row || (row.matches(".sui-link") && !event.defaultPrevented)) return;
  row.classList.add("sui-selected");
  if (!row.matches(".sui-link")) setTimeout(() => row.classList.remove("sui-selected"), 50);
}

/** A scrolling list. Each child is a row, use `Section` for groups. It only makes the rows of a `ForEach` that are near the screen. */
export function List(...children: Child[]): View {
  return new ListView(children).environment(InListKey, true);
}

/** A list of settings and inputs. On a Mac it has groups, and a `List` has not. */
export function Form(...children: Child[]): View {
  return new ListView(children, true).environment(InListKey, true);
}

function mountRows(container: HTMLElement, children: Child[]): void {
  const wrapChild = (el: HTMLElement) => {
    if (el.classList.contains("sui-section")) return el;
    const row = h("div", "sui-row sui-box", {}, el);
    // a form of macOS shows the names of fields and segmented controls beside them
    const name = el.matches(".sui-input") ? el.getAttribute("placeholder") : el.matches(".sui-segmented") ? el.getAttribute("aria-label") : null;
    if (name) row.prepend(h("span", "sui-row-label", { "aria-hidden": "true" }, name));
    setFill(row, { x: true, y: false });
    makeSwipeable(row, el);
    return row;
  };
  // a section outside a list is in a stack that is not lazy
  mountChildren(container, children, { wrapChild, viewport: environment(InListKey) ? environment(VerticalViewportKey) : null });
}

interface SectionOptions {
  header?: Value<string>;
  footer?: Value<string>;
}

class SectionView extends View {
  readonly options: SectionOptions;
  readonly children: Child[];

  constructor(options: SectionOptions, children: Child[]) {
    super();
    this.options = options;
    this.children = children;
  }

  protected build(): HTMLElement {
    const { header: headerText, footer: footerText } = this.options;
    const rows = h("div", "sui-rows");
    const el = h("div", "sui-section", { role: "group" }, rows);
    setFill(el, { x: true, y: false });

    if (headerText !== undefined) {
      const header = h("div", "sui-section-header");
      el.prepend(header);
      bind(headerText, (text) => {
        header.textContent = text;
        el.ariaLabel = text;
      });
    }
    if (footerText !== undefined) {
      const footer = h("div", "sui-section-footer");
      el.append(footer);
      bind(footerText, (text) => (footer.textContent = text));
    }

    mountRows(rows, this.children);
    return el;
  }
}

/** Starts with the text of its header, or with `{ header, footer }`. */
export function Section(header: string, ...children: Child[]): View;
export function Section(...args: StackArguments<SectionOptions>): View;
export function Section(...args: [header: string, ...children: Child[]] | StackArguments<SectionOptions>): View {
  const [first, ...rest] = args;
  if (typeof first === "string") return new SectionView({ header: first }, rest as Child[]);
  return new SectionView(...splitOptions<SectionOptions>(args as StackArguments<SectionOptions>));
}
