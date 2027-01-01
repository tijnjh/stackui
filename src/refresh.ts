import { Animation, glide } from "./animation.ts";
import { createSpinner } from "./controls.ts";
import { h, px } from "./dom.ts";
import { rubberBand, trackDrag } from "./drag.ts";
import { Axis } from "./enums.ts";

// The numbers of UIRefreshControl, which were measured frame by frame in the simulator of iOS 26.2.

/** The space for the spinner. A pull follows the finger exactly up to here, and then less and less. */
const height = 60;
/** The refresh starts when the pull is this part of the scroll view, while the finger is still down. */
const triggerFraction = 0.198;
const minimumTrigger = 73;

const settling = Animation.spring({ response: 0.344, dampingFraction: 1 });
const ending = Animation.easeInOut({ duration: 0.3 });
const turning = Animation.spring({ response: 2.34, dampingFraction: 1 });

/** Refreshes the content when a finger pulls it down. */
export function makeRefreshable(scroller: HTMLElement, action: () => Promise<unknown>): void {
  const spinner = createSpinner();
  const spokes = [...spinner.children] as HTMLElement[];
  const indicator = h("div", "sui-refresh", { "aria-hidden": "true" }, h("div", "", {}, spinner));
  scroller.prepend(indicator);

  let isHeld = false;
  let isRefreshing = false;
  let running: globalThis.Animation | undefined;

  const place = (size: number) => {
    running?.cancel();
    indicator.style.height = px(size);
  };
  const settle = (size: number, animation: Animation) => {
    const from = indicator.getBoundingClientRect().height;
    place(size);
    running = glide(indicator, "height", px(from), px(size), animation);
  };

  const trigger = () => Math.max(minimumTrigger, triggerFraction * scroller.clientHeight);

  /** The spokes appear one after the other. */
  const reveal = (pulled: number) => {
    if (isRefreshing) return;
    const progress = Math.min(1, Math.max(0, pulled / trigger()));
    // close to the ease in and out of UIKit
    const opacity = progress * progress * (3 - 2 * progress);
    for (const [index, spoke] of spokes.entries()) {
      spoke.style.opacity = String(opacity * Math.max(0, opacity + index * (opacity - 1)));
    }
  };
  reveal(0);

  const close = () => {
    indicator.classList.remove("sui-refreshing");
    indicator.setAttribute("aria-hidden", "true");
    scroller.removeAttribute("aria-busy");

    // what is above the screen can go at once, so that the content that shows stays in place
    const scrolled = Math.min(Math.max(0, scroller.scrollTop), height);
    if (scrolled > 0) {
      place(height - scrolled);
      scroller.scrollTop -= scrolled;
    }
    settle(0, ending);
    glide(spinner, "scale", "1", "0.001", ending);
    const turn = glide(spinner, "rotate", "0deg", "180deg", ending);
    const reset = () => {
      if (isRefreshing) return;
      spinner.style.scale = spinner.style.rotate = "";
      reveal(0);
    };
    if (turn) turn.finished.then(reset, () => {});
    else reset();
  };

  const refresh = async () => {
    isRefreshing = true;
    for (const spoke of spokes) spoke.style.opacity = "";
    spinner.style.scale = "";
    indicator.classList.add("sui-refreshing");
    indicator.removeAttribute("aria-hidden");
    scroller.setAttribute("aria-busy", "true");
    glide(spinner, "rotate", "180deg", "0deg", turning);
    try {
      await action();
    } finally {
      isRefreshing = false;
      // the content waits for the finger
      if (!isHeld) close();
    }
  };

  const pull = (pulled: number) => {
    reveal(pulled);
    if (isHeld && !indicator.classList.contains("sui-refreshing") && pulled >= trigger()) {
      void refresh();
    }
  };

  const release = () => {
    isHeld = false;
    if (isRefreshing) settle(height, settling);
    else if (indicator.classList.contains("sui-refreshing")) close();
    else settle(0, settling);
  };

  trackDrag(scroller, Axis.Vertical, (direction) => {
    if (direction < 0 || scroller.scrollTop > 0) return null;
    const start = indicator.getBoundingClientRect().height;
    const exact = Math.max(height, start * 2);
    isHeld = true;
    return {
      move(distance) {
        const wanted = Math.max(0, start + distance);
        const pulled = Math.min(wanted, exact) + rubberBand(Math.max(0, wanted - exact), scroller.clientHeight);
        place(pulled);
        pull(pulled);
        // the spokes fade out again after the refresh
        if (!indicator.classList.contains("sui-refreshing")) reveal(pulled);
      },
      end: release,
    };
  });

  // a finger that first scrolls to the top goes on into the bounce of Safari, which has a negative position
  let isTouching = false;
  scroller.addEventListener("touchstart", () => (isTouching = true), { passive: true });
  scroller.addEventListener(
    "scroll",
    () => {
      if (isHeld && !isTouching) return;
      const bounce = -scroller.scrollTop;
      if (bounce < 0 || indicator.offsetHeight > 0) return;
      isHeld = isTouching;
      pull(bounce);
    },
    { passive: true },
  );
  for (const type of ["touchend", "touchcancel"]) {
    scroller.addEventListener(type, () => {
      isTouching = false;
      if (isHeld) release();
    });
  }
}
