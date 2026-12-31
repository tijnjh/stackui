import { Axis } from "./enums.ts";

export interface Drag {
  /**
   * The distance from where the drag began, the position on the screen, and the speed in pixels per second.
   * Down and right are positive.
   */
  move(distance: number, at: number, velocity: number): void;
  /** `velocity` is in pixels per second. Like on iOS, it is the last speed of a finger that stops before it lifts. */
  end(velocity: number): void;
}

/** How far a finger moves before a tap becomes a drag. */
const threshold = 6;

/** The controls that follow a finger themselves. */
const ownDrag = ".sui-slider, .sui-segmented, .sui-scroll-x, textarea";

/**
 * Follows a finger or the mouse along one axis. `begin` runs when the direction is clear, and returns null
 * to leave the drag to the browser, which then scrolls.
 */
export function trackDrag(el: HTMLElement, axis: Axis, begin: (direction: 1 | -1) => Drag | null): void {
  let start: { x: number; y: number } | null = null;
  let drag: Drag | null = null;
  let origin = 0;
  let samples: { time: number; at: number }[] = [];
  let hasDragged = false;

  const velocity = () => {
    const [first, last] = [samples[0]!, samples.at(-1)!];
    return last.time > first.time ? ((last.at - first.at) / (last.time - first.time)) * 1000 : 0;
  };

  const down = (x: number, y: number, target: EventTarget | null) => {
    hasDragged = false;
    start = (target as Element).closest(ownDrag) ? null : { x, y };
  };

  /** Returns whether the drag is ours. */
  const move = (x: number, y: number, time: number, canBegin: boolean): boolean => {
    const at = axis === Axis.Horizontal ? x : y;
    if (start && !drag) {
      const [dx, dy] = [x - start.x, y - start.y];
      if (Math.hypot(dx, dy) < threshold) return false;
      const [along, across] = axis === Axis.Horizontal ? [dx, dy] : [dy, dx];
      if (canBegin && Math.abs(along) > Math.abs(across)) drag = begin(along > 0 ? 1 : -1);
      start = null;
      // without a jump, also when the first move is a large one
      origin = at - along + Math.sign(along) * threshold;
      samples = [];
      if (drag) {
        hasDragged = true;
        el.classList.add("sui-dragging");
      }
    }
    if (!drag) return false;
    samples = [...samples.filter((sample) => time - sample.time < 100), { time, at }];
    drag.move(at - origin, at, velocity());
    return true;
  };

  const up = () => {
    start = null;
    if (!drag) return;
    const ended = drag;
    drag = null;
    el.classList.remove("sui-dragging");
    ended.end(velocity());
  };

  el.addEventListener(
    "touchstart",
    ({ touches, target }) => {
      if (touches.length === 1) down(touches[0]!.clientX, touches[0]!.clientY, target);
      else start = null;
    },
    { passive: true },
  );
  // touch-action is not enough for Safari, which only leaves the finger to the page when the first move is prevented
  el.addEventListener(
    "touchmove",
    (event) => {
      // the second finger can be on another element
      if (event.touches.length > 1) start = null;
      const { clientX, clientY } = event.touches[0]!;
      if (!move(clientX, clientY, event.timeStamp, event.cancelable)) return;
      if (event.cancelable) event.preventDefault();
      // a sheet would follow the same finger
      event.stopPropagation();
    },
    { passive: false },
  );
  for (const type of ["touchend", "touchcancel"] as const) el.addEventListener(type, up);

  el.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    down(event.clientX, event.clientY, event.target);
    const controller = new AbortController();
    const { signal } = controller;
    window.addEventListener("pointermove", (it) => move(it.clientX, it.clientY, it.timeStamp, true), { signal });
    for (const type of ["pointerup", "pointercancel"] as const) {
      window.addEventListener(
        type,
        () => {
          controller.abort();
          up();
        },
        { signal },
      );
    }
  });
  // the mouse would drag the address of a link
  el.addEventListener("dragstart", (event) => event.preventDefault());

  // the end of a drag is not a tap
  el.addEventListener(
    "click",
    (event) => {
      // a click by code or keyboard is not part of the drag
      if (!hasDragged || !event.isTrusted || event.detail === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    { capture: true },
  );
}

/** How far something follows a finger that is `distance` past its end, as in a scroll view of iOS. */
export function rubberBand(distance: number, size: number): number {
  return (distance * size * 0.55) / (size + 0.55 * distance);
}
