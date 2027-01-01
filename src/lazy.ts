import { isAppearing, isLeaving } from "./animation.ts";
import { h, px } from "./dom.ts";
import { Axis } from "./enums.ts";
import { KeptKey } from "./keys.ts";
import { Scope, batch, environment } from "./reactive.ts";

/** What the layout knows about a row of a lazy `ForEach`. */
export interface LazyRow {
  /** `null` while the row is away from the screen. */
  el: HTMLElement | null;
  /** The length that the row has in the layout. For a row that is away, it can be an estimate. */
  length: number;
  /** The length that the row had on the screen. */
  measured: number | null;
}

/** Before the first row is on the screen. It is the smallest row that a finger can tap. */
export const firstEstimate = 44;

/** The indexes of the rows between two positions, from the first one up to and not including the last one. */
export function rowsBetween(rows: readonly LazyRow[], from: number, to: number, spacing: number): [number, number] {
  let first = rows.length;
  let position = 0;
  for (const [index, { length }] of rows.entries()) {
    if (position >= to) return [Math.min(first, index), index];
    if (index < first && position + length > from) first = index;
    position += length + spacing;
  }
  return [first, rows.length];
}

/** Leaves out rows without a length, such as those with an image that still loads. */
export function averageLength(rows: readonly LazyRow[]): number | null {
  let total = 0;
  let count = 0;
  for (const { measured } of rows) {
    if (!measured) continue;
    total += measured;
    count++;
  }
  return count ? total / count : null;
}

/** Takes a change of length out of the first `count` rows, from those that are away. Returns what is left of the change. */
export function absorb(rows: readonly LazyRow[], count: number, change: number): number {
  const away = rows.slice(0, count).filter((row) => !row.el);
  const total = away.reduce((sum, row) => sum + row.length, 0);
  if (total === 0) return change;
  for (const row of away) row.length *= Math.max(0, 1 - change / total);
  return Math.max(0, change - total);
}

/** Puts the nodes in this order, back to front. It only moves what is out of place, because a move resets focus and scroll position. */
export function placeBefore(container: HTMLElement, nodes: readonly Node[], end: Node): boolean {
  let hasMoved = false;
  let following = end;
  for (const node of nodes.toReversed()) {
    if (nextStaying(node) !== following) {
      container.insertBefore(node, following);
      hasMoved = true;
    }
    following = node;
  }
  return hasMoved;
}

function nextStaying(el: Node): Node | null {
  let node = el.nextSibling;
  while (node && isLeaving(node)) node = node.nextSibling;
  return node;
}

/**
 * State below a lazy row outlives the elements of the row. `owner` gets back what it saved when the row left the screen,
 * and saves again the next time. Outside a lazy row this does nothing.
 */
export function keep<T>(owner: object, save: () => T): T | undefined {
  const kept = environment(KeptKey);
  if (!kept) return undefined;
  const value = kept.get(owner) as T | undefined;
  // the same view can be in the row twice
  kept.delete(owner);
  Scope.current!.onDispose(() => kept.set(owner, save()));
  return value;
}

/** A row that someone uses stays, also far from the screen. */
function isInUse(el: HTMLElement): boolean {
  return el.contains(document.activeElement) || el.classList.contains("sui-dragging") || el.querySelector("dialog") !== null;
}

interface RowActions<R> {
  /** Makes the element of a row. */
  show(row: R): void;
  /** Lets go of the element, and keeps the state. */
  hide(row: R): void;
}

/** The rows of one `ForEach`. Those near the screen are elements, and gaps have the length of the others. */
export class LazyRange<R extends LazyRow = LazyRow> {
  rows: readonly R[] = [];
  readonly container: HTMLElement;
  readonly #end: Node;
  readonly #viewport: LazyViewport;
  readonly #actions: RowActions<R>;
  #gaps: { el: HTMLElement; length: number }[] = [];
  /** The rows and gaps, in their order on the screen. */
  #nodes: HTMLElement[] = [];
  #shown: R[] = [];
  #spacing = 0;
  /** A margin of a section depends on the section before it, so sections do not go away. Their rows do. */
  #hasSections = false;

  constructor(container: HTMLElement, end: Node, viewport: LazyViewport, actions: RowActions<R>) {
    this.container = container;
    this.#end = end;
    this.#viewport = viewport;
    this.#actions = actions;
  }

  /** Brings the elements in line with `rows`. */
  arrange(): void {
    const { isVertical } = this.#viewport;
    const gaps: { el: HTMLElement; length: number }[] = [];
    const nodes: HTMLElement[] = [];
    const shown: R[] = [];
    let away: number | null = null;
    let hasChanged = false;

    const closeGap = () => {
      if (away === null) return;
      const gap = this.#gaps[gaps.length] ?? { el: h("div", "sui-lazy-gap", { "aria-hidden": "true" }), length: -1 };
      if (gap.length !== away) {
        gap.length = away;
        gap.el.style[isVertical ? "height" : "width"] = px(away);
        hasChanged = true;
      }
      gaps.push(gap);
      nodes.push(gap.el);
      away = null;
    };

    for (const row of this.rows) {
      if (row.el) {
        closeGap();
        shown.push(row);
        nodes.push(row.el);
      } else {
        away = away === null ? row.length : away + this.#spacing + row.length;
      }
    }
    closeGap();

    for (const { el } of this.#gaps.slice(gaps.length)) el.remove();
    // a gap in the wrong place would make a row move, and that row can have the focus
    for (const [index, node] of nodes.entries()) {
      if (gaps.some(({ el }) => el === node) && nextStaying(node) !== (nodes[index + 1] ?? this.#end)) node.remove();
    }
    if (placeBefore(this.container, nodes, this.#end) || nodes.length !== this.#nodes.length) hasChanged = true;
    this.#gaps = gaps;
    this.#nodes = nodes;
    this.#shown = shown;
    if (hasChanged) this.#viewport.hasChanged = true;
  }

  /** Reads the lengths of the rows on the screen. */
  measure(): void {
    if (!this.#nodes[0]?.getClientRects().length) return;
    const { isVertical } = this.#viewport;
    const spacing = parseFloat(getComputedStyle(this.container)[isVertical ? "rowGap" : "columnGap"]) || 0;
    if (spacing !== this.#spacing) {
      this.#spacing = spacing;
      this.arrange();
    }

    const edges = this.#shown.map((row) => this.#viewport.edgesOf(row.el!));
    for (const [index, row] of this.#shown.entries()) {
      if (isAppearing(row.el!)) continue;
      const { start, end } = edges[index]!;
      const next = this.#shown[index + 1];
      // up to the next row, to include a margin
      const isBeforeNext = next && row.el!.nextElementSibling === next.el;
      const length = isBeforeNext ? edges[index + 1]!.start - start - spacing : end - start;
      // browsers round a position that is far from the start, and all estimates would follow that
      if (row.measured === null || Math.abs(length - row.measured) >= 0.5) row.measured = length;
      row.length = row.measured;
    }
  }

  /** Makes the rows that are less than `margin` from the screen. */
  fill({ start, end }: Edges, margin: number): void {
    // the lengths of new rows can make room for more rows
    for (let pass = 0; pass < 20; pass++) {
      const [first] = this.#nodes;
      if (!first?.getClientRects().length) return;
      const origin = this.#viewport.edgesOf(first).start;
      const range = rowsBetween(this.rows, start - margin - origin, end + margin - origin, this.#spacing);
      const isFirst = this.rows.every((row) => row.measured === null);
      // one row, to estimate how many there have to be
      if (isFirst) range[1] = Math.min(range[1], range[0] + 1);

      const missing = (this.#hasSections ? this.rows : this.rows.slice(...range)).filter((row) => !row.el);
      if (missing.length === 0) return;
      for (const row of missing) this.#actions.show(row);
      if (missing.some(({ el }) => el!.classList.contains("sui-section"))) this.#hasSections = true;
      this.arrange();
      this.measure();
      if (isFirst) this.settle();
      this.#viewport.hold();
      // rows without a length never fill the screen
      if (!isFirst && missing.every(({ length }) => length === 0)) return;
    }
  }

  /** Removes the rows that are more than `margin` from the screen. */
  trim({ start, end }: Edges, margin: number): void {
    if (this.#hasSections) return;
    const far = this.#shown.filter(({ el }) => {
      const edges = this.#viewport.edgesOf(el!);
      return (edges.end < start - margin || edges.start > end + margin) && !isInUse(el!);
    });
    if (far.length === 0) return;
    for (const row of far) {
      const el = row.el!;
      this.#actions.hide(row);
      el.remove();
    }
    this.arrange();
  }

  /** Gives each row that is away the best known length. */
  settle(): void {
    const average = averageLength(this.rows);
    for (const row of this.rows) if (!row.el) row.length = row.measured ?? average ?? row.length;
    this.arrange();
  }

  /** Takes a change of length out of the gaps before `el`. Returns what is left of the change. */
  absorb(el: Element, change: number): number {
    const index = this.rows.findIndex((row) => row.el?.contains(el));
    const isBefore = Boolean(this.#end.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    const count = index >= 0 ? index : isBefore ? this.rows.length : 0;
    const rest = absorb(this.rows, count, change);
    if (rest !== change) this.arrange();
    return rest;
  }
}

interface Edges {
  start: number;
  end: number;
}

/** How long a scroll view is still before the scroll has ended, in milliseconds. Some browsers have no event for it. */
const restTime = 150;

/** A scroll view with lazy rows. It decides which rows exist, and keeps what is on the screen in place. */
export class LazyViewport {
  readonly isVertical: boolean;
  /** Whether the current update has changed the elements. */
  hasChanged = false;
  readonly #scroller: HTMLElement;
  readonly #content: HTMLElement;
  readonly #onLayout: (() => void) | undefined;
  readonly #ranges = new Set<LazyRange>();
  /** What is on the screen, and how far it is from the start of the content. The first one stays in place. */
  #anchors: { el: Element; offset: number }[] = [];
  /** Whether there are only gaps on the screen, after a jump. */
  #isBlank = false;
  #screen: Edges = { start: 0, end: 0 };
  #scrollOffset = 0;
  #isRtl = false;
  #scale = 1;
  #isUpdating = false;
  #isScrolling = false;
  #isTouching = false;
  #stop: (() => void) | null = null;

  /** `onLayout` runs after a change of the rows or the size. */
  constructor(scroller: HTMLElement, content: HTMLElement, axis: Axis, onLayout?: () => void) {
    this.#scroller = scroller;
    this.#content = content;
    this.isVertical = axis === Axis.Vertical;
    this.#onLayout = onLayout;
    if (onLayout) this.#start();
    Scope.current!.onDispose(() => this.#stop?.());
  }

  add(range: LazyRange): void {
    if (!this.#stop) this.#start();
    // the browser would move the content too
    this.#scroller.style.setProperty("overflow-anchor", "none");
    this.#ranges.add(range);
    Scope.current!.onDispose(() => this.#ranges.delete(range));
    if (range.container.isConnected) this.update();
    // a new view is not in the document yet
    else queueMicrotask(() => this.update());
  }

  /** Where an element is on the screen, in the direction of the rows. */
  edgesOf(el: Element): Edges {
    const { top, bottom, left, right } = el.getBoundingClientRect();
    const [start, end] = this.isVertical ? [top, bottom] : this.#isRtl ? [-right, -left] : [left, right];
    return { start: start / this.#scale, end: end / this.#scale };
  }

  isBeforeScreen(el: Element): boolean {
    return this.edgesOf(el).end <= this.#screen.start;
  }

  /** The new element of a row stays in place too. */
  replaceAnchor(from: Element, to: Element): void {
    for (const anchor of this.#anchors) if (anchor.el === from) anchor.el = to;
  }

  /** After a change of order, no row has to stay in place. */
  releaseAnchors(): void {
    this.#anchors = [];
  }

  /** Makes and removes rows, after `change`. */
  update(change?: () => void): void {
    this.#run(change, false);
  }

  #start(): void {
    const scroller = this.#scroller;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame = 0;

    const rest = () => {
      clearTimeout(timer);
      this.#isScrolling = false;
      this.update();
    };
    const restSoon = () => {
      clearTimeout(timer);
      timer = setTimeout(rest, restTime);
    };
    const listen = (type: string, listener: () => void) => scroller.addEventListener(type, listener, { signal, passive: true });
    const hasEndEvent = "onscrollend" in scroller;
    listen("scroll", () => {
      this.#isScrolling = true;
      if (hasEndEvent) clearTimeout(timer);
      else restSoon();
      this.update();
    });
    listen("scrollend", rest);
    listen("touchstart", () => (this.#isTouching = true));
    for (const type of ["touchend", "touchcancel"]) {
      listen(type, () => {
        this.#isTouching = false;
        restSoon();
      });
    }

    const observe = () => {
      observer.observe(scroller);
      observer.observe(this.#content);
    };
    const observer = new ResizeObserver(() => {
      this.#run(undefined, true);
      if (!this.hasChanged) return;
      // the browser reports an error when an observer sees its own changes
      observer.disconnect();
      frame = requestAnimationFrame(observe);
    });
    observe();

    this.#stop = () => {
      controller.abort();
      observer.disconnect();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }

  #run(change: (() => void) | undefined, isResize: boolean): void {
    // the update that is running also reaches new ranges
    if (this.#isUpdating) return change?.();
    // a row can change state when it disappears, and the views that follow it wait for the end of the update
    batch(() => {
      this.#isUpdating = true;
      this.hasChanged = false;
      try {
        if (this.#readLayout(isResize)) this.#layOut(change);
        else change?.();
      } finally {
        this.#isUpdating = false;
      }
    });
    if (isResize || this.hasChanged) this.#onLayout?.();
  }

  get #length(): number {
    return this.isVertical ? this.#scroller.clientHeight : this.#scroller.clientWidth;
  }

  get #currentOffset(): number {
    return this.isVertical ? this.#scroller.scrollTop : Math.abs(this.#scroller.scrollLeft);
  }

  get #maximumOffset(): number {
    return (this.isVertical ? this.#scroller.scrollHeight : this.#scroller.scrollWidth) - this.#length;
  }

  /** Returns whether there is a layout, because a view outside the document or in a closed dialog has none. */
  #readLayout(isResize: boolean): boolean {
    const scroller = this.#scroller;
    if (this.#ranges.size === 0 || this.#length === 0) return false;
    this.#isRtl = !this.isVertical && getComputedStyle(scroller).direction === "rtl";

    // a dialog is smaller while it opens
    const { width, height } = scroller.getBoundingClientRect();
    const [visual, actual] = this.isVertical ? [height, scroller.offsetHeight] : [width, scroller.offsetWidth];
    this.#scale = Math.abs(visual - actual) < 1 ? 1 : visual / actual;
    this.#screen = this.edgesOf(scroller);

    const offset = this.#currentOffset;
    // when content gets shorter, the browser has already moved its end into view
    const isAtEnd = isResize && offset >= this.#maximumOffset - 1;
    this.#scrollOffset = isAtEnd ? Math.max(offset, this.#scrollOffset) : offset;
    return true;
  }

  #layOut(change: (() => void) | undefined): void {
    const ranges = this.#ranges;
    const screen = this.#screen;
    const length = screen.end - screen.start;

    change?.();
    for (const range of ranges) range.measure();
    this.hold();
    this.#findAnchors();

    // someone who jumps to the end wants the end, and not where the estimates put it
    const jumpsToEnd = this.#isBlank && this.#scrollOffset >= this.#maximumOffset - 1;

    for (const range of ranges) range.fill(screen, length);
    for (const range of ranges) range.trim(screen, length * 1.5);
    if (jumpsToEnd) this.#scrollTo(this.#maximumOffset);

    if (!this.#isMoving) {
      this.#findAnchors();
      for (const range of ranges) range.settle();
      this.hold();
    }
    this.#findAnchors();
    this.#scrollOffset = this.#currentOffset;
  }

  get #isMoving(): boolean {
    return this.#isScrolling || this.#isTouching;
  }

  #scrollTo(offset: number): void {
    this.#scrollOffset = offset;
    if (this.isVertical) this.#scroller.scrollTop = offset;
    else this.#scroller.scrollLeft = this.#isRtl ? -offset : offset;
  }

  #offsetOf(el: Element): number {
    return this.edgesOf(el).start - this.edgesOf(this.#content).start;
  }

  /**
   * Keeps what is on the screen in place, when something before it gets longer or shorter. A new scroll position
   * would stop the scroll of a finger, so until the end of the scroll the gaps take the difference.
   */
  hold(): void {
    const anchor = this.#anchors.find(({ el }) => this.#content.contains(el) && !isLeaving(el));
    if (!anchor) return;
    let change = this.#offsetOf(anchor.el) - anchor.offset;
    if (Math.abs(change) < 0.5) return;
    if (this.#isMoving) {
      for (const range of [...this.#ranges].reverse()) if (change !== 0) change = range.absorb(anchor.el, change);
    }
    // the content was shorter for a moment, and then the browser can have moved its end into view
    const offset = this.#scrollOffset + change;
    if (Math.abs(offset - this.#currentOffset) >= 0.5) this.#scrollTo(offset);
    for (const other of this.#anchors) other.offset += change;
  }

  #findAnchors(): void {
    this.#anchors = [];
    this.#isBlank = false;
    const { start, end } = this.#screen;
    const origin = this.edgesOf(this.#content).start;
    // at the top, new rows push the others down
    if (origin >= start) return;

    const containers = new Set<Element>();
    for (const { container } of this.#ranges) {
      if (!this.#content.contains(container)) continue;
      for (let el = container; el !== this.#scroller && !containers.has(el); el = el.parentElement!) containers.add(el);
    }
    const visit = (parent: Element) => {
      for (const el of parent.children) {
        if (el.matches(".sui-lazy-gap, .sui-layer, dialog") || isLeaving(el)) continue;
        const edges = this.edgesOf(el);
        if (edges.start >= end) return;
        if (edges.end <= start) continue;
        if (containers.has(el)) visit(el);
        else this.#anchors.push({ el, offset: edges.start - origin });
      }
    };
    visit(this.#content);
    this.#isBlank = this.#anchors.length === 0;
  }
}
