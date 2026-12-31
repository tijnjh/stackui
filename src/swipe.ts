import { Animation, glide, isLeaving, withAnimation } from "./animation.ts";
import { h } from "./dom.ts";
import { rubberBand, trackDrag } from "./drag.ts";
import { Axis, Edge } from "./enums.ts";
import { ActionRunnerKey } from "./keys.ts";
import { Scope } from "./reactive.ts";
import { type View, mountChildren } from "./view.ts";

export interface SwipeActionsOptions {
  /** `Edge.Trailing` by default. */
  edge?: Edge.Leading | Edge.Trailing;
  /** A swipe across the whole row runs the first action. */
  allowsFullSwipe?: boolean;
}

interface Slot {
  el: HTMLElement;
  allowsFullSwipe: boolean;
}

type Slots = Map<Edge.Leading | Edge.Trailing, Slot>;

// These numbers were measured in SwiftUI and UIKit, on simulators with iOS 26.2 to 27.3.

/** The space around and between the buttons. */
const gap = 10;
/** A shorter drag changes nothing. */
const minimumDrag = 20;
/** A finger that lifts at this speed, in pixels per second, sends the row where it was going. */
const minimumSpeed = 48;
/** How far a finger goes for a full swipe, as a part of the row. */
const fullSwipe = { [Edge.Leading]: 0.58, [Edge.Trailing]: 0.69 };
/** A row that is ready for a full swipe leaves this much of itself on the screen. */
const fullSwipeInset = 29;
/** Closer than this to its place, a row joins its neighbors again. This one is an estimate. */
const joinDistance = 12;
/** The spring of each movement of a row. */
const spring = { response: 0.628, dampingFraction: 1 };

/** On a phone, a full swipe to the leading edge also has to end close to that edge. */
function isFullSwipe(edge: Edge.Leading | Edge.Trailing, distance: number, fromLeading: number, rowWidth: number): boolean {
  if (distance < Math.min(rowWidth, 370) * fullSwipe[edge]) return false;
  const zone = 30 + (370 - Math.max(286, Math.min(rowWidth, 370))) * 0.16;
  return edge === Edge.Leading || rowWidth > 440 || fromLeading < zone;
}

const slotsOf = new WeakMap<Element, Slots>();

/** The buttons wait here until a list makes a row for the view. */
export function addSwipeActions(
  view: HTMLElement,
  { edge = Edge.Trailing, allowsFullSwipe = true }: SwipeActionsOptions,
  buttons: View[],
): void {
  const slots: Slots = slotsOf.get(view) ?? new Map();
  slotsOf.set(view, slots);
  const el = slots.get(edge)?.el ?? h("div", "sui-swipe-actions", { "data-edge": edge });
  slots.set(edge, { el, allowsFullSwipe });

  const scope = new Scope();
  // a row that is deleted always collapses
  scope.provide(ActionRunnerKey, (action: () => void) => withAnimation(action));
  scope.run(() => mountChildren(el, buttons));
}

export function moveSwipeActions(from: Element, to: Element): void {
  const slots = slotsOf.get(from);
  if (slots) slotsOf.set(to, slots);
}

/**
 * Lets the row follow a finger. `--sui-swipe` is how far the row should be to its leading edge, and is negative
 * on the other side. `--sui-swipe-lag` is how far it still is from there, and goes to zero with a spring, also
 * while the finger moves on. `--sui-swipe-full` goes to one when the first button takes all the space.
 */
export function makeSwipeable(row: HTMLElement, view: HTMLElement): void {
  const slots = slotsOf.get(view);
  if (!slots) return;
  row.append(...[...slots.values()].map(({ el }) => el));

  let lag: globalThis.Animation | undefined;
  let filling: globalThis.Animation | undefined;
  let isFull = false;
  let watching: AbortController | null = null;

  const read = (property: string) => Number(getComputedStyle(row).getPropertyValue(property)) || 0;
  const position = () => read("--sui-swipe") + read("--sui-swipe-lag");
  const slotAt = (at: number) => slots.get(at > 0 ? Edge.Trailing : Edge.Leading);

  /** Places the buttons of a slot, and returns its width when it is open. */
  const measure = ({ el }: Slot): number => {
    let from = gap;
    for (const button of el.children as HTMLCollectionOf<HTMLElement>) {
      if (button.matches("dialog")) continue;
      // the first button is wider during a full swipe
      const width = Number(button.style.getPropertyValue("--sui-size")) || button.offsetWidth;
      button.style.setProperty("--sui-from", String(from));
      button.style.setProperty("--sui-size", String(width));
      from += width + gap;
    }
    return from;
  };

  const place = (at: number) => {
    row.style.setProperty("--sui-swipe", String(at));
    if (at !== 0) row.classList.add("sui-swiped");
    else rejoin();
  };

  /** The row and its neighbors keep their round corners until the row is almost back between them. */
  const rejoin = () => {
    if (read("--sui-swipe") !== 0) return;
    if (Math.abs(position()) > joinDistance) requestAnimationFrame(rejoin);
    else row.classList.remove("sui-swiped");
  };

  /** Moves the row from where it is now, without a change of speed. */
  const slide = (at: number, velocity = 0) => {
    const distance = at - position();
    lag?.cancel();
    const animation = Animation.spring({ ...spring, velocity: distance === 0 ? 0 : velocity / distance });
    lag = glide(row, "--sui-swipe-lag", String(-distance), "0", animation);
    place(at);
  };

  const fill = (full: boolean) => {
    if (full === isFull) return;
    isFull = full;
    const from = read("--sui-swipe-full");
    filling?.cancel();
    filling = glide(row, "--sui-swipe-full", String(from), full ? "1" : "0", Animation.spring(spring));
  };

  const settle = (at: number, velocity = 0) => {
    slide(at, velocity);
    if (!isLeaving(row)) fill(false);
    if (at === 0 || isLeaving(row)) {
      watching?.abort();
      watching = null;
    } else if (!watching) {
      watching = new AbortController();
      closeOnOtherInput(watching.signal);
    }
  };

  // like on iOS, the first tap or scroll somewhere else only closes the row
  const closeOnOtherInput = (signal: AbortSignal) => {
    const scroller = row.closest(".sui-scroll");
    scroller?.addEventListener("scroll", () => settle(0), { signal, passive: true });
    document.addEventListener(
      "pointerdown",
      ({ target }) => {
        if (row.contains(target as Node)) return;
        settle(0);
        if (!scroller?.contains(target as Node)) return;
        const ignored = new AbortController();
        scroller.addEventListener("click", stop, { capture: true, signal: ignored.signal });
        document.addEventListener("pointerdown", () => ignored.abort(), { capture: true, once: true });
      },
      { capture: true, signal },
    );
  };

  const open = (edge: Edge.Leading | Edge.Trailing) => {
    const width = measure(slots.get(edge)!);
    settle(edge === Edge.Trailing ? width : -width);
  };

  for (const [edge, { el }] of slots) {
    el.addEventListener("click", () => {
      // a row that is deleted moves on in the same direction
      if (isLeaving(row)) settle(edge === Edge.Trailing ? row.offsetWidth : -row.offsetWidth);
      else settle(0);
    });
    // the buttons can also be reached with a keyboard or screen reader
    el.addEventListener("focusin", ({ target }) => {
      if (!watching && (target as Element).matches(":focus-visible")) open(edge);
    });
    el.addEventListener("focusout", ({ relatedTarget }) => {
      if (watching && !row.classList.contains("sui-dragging") && relatedTarget && !el.contains(relatedTarget as Node)) settle(0);
    });
  }

  trackDrag(row, Axis.Horizontal, (direction) => {
    const start = position();
    const isRtl = getComputedStyle(row).direction === "rtl";
    const toLeading = isRtl ? 1 : -1;
    const slot = slotAt(start || direction * toLeading);
    if (!slot || isLeaving(row)) return null;

    const edge = slot === slots.get(Edge.Trailing) ? Edge.Trailing : Edge.Leading;
    const side = edge === Edge.Trailing ? 1 : -1;
    const width = measure(slot);
    const { left, right, width: rowWidth } = row.getBoundingClientRect();
    const leadingEdge = isRtl ? right - start : left + start;
    let at = start;
    let dragged = 0;
    // the finger can catch a row that still moves
    lag?.cancel();
    place(start);
    fill(false);

    return {
      move(distance, x, velocity) {
        dragged = distance * toLeading;
        const wanted = Math.max(0, (start + dragged) * side);
        const past = Math.max(0, wanted - width);
        at = side * (slot.allowsFullSwipe ? Math.min(wanted, rowWidth) : Math.min(wanted, width) + rubberBand(past, rowWidth));

        const wasFull = isFull;
        fill(slot.allowsFullSwipe && isFullSwipe(edge, wanted, Math.abs(x - leadingEdge), rowWidth));
        // ready for a full swipe, the row runs ahead of the finger
        if (isFull && !wasFull) slide(side * (rowWidth - fullSwipeInset), velocity * toLeading);
        else if (wasFull && !isFull) slide(at, velocity * toLeading);
        else if (!isFull) place(at);
      },
      end(velocity) {
        if (isFull) {
          slot.el.querySelector<HTMLElement>("button, a")?.click();
          return;
        }
        const speed = velocity * toLeading;
        const isOpening =
          Math.abs(dragged) < minimumDrag
            ? start !== 0
            : Math.abs(speed) >= minimumSpeed
              ? speed * side > 0
              : at * side > width / 2;
        settle(isOpening ? width * side : 0, speed);
      },
    };
  });

  // after the listener of the drag, which stops the click at the end of a swipe
  row.addEventListener(
    "click",
    (event) => {
      if (!watching || (event.target as Element).closest(".sui-swipe-actions")) return;
      stop(event);
      settle(0);
    },
    { capture: true },
  );
}

function stop(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}
