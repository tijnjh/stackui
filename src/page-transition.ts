import { isDesktop } from "./platform.ts";
import { Animation, NavigationSpring, play, prefersReducedMotion } from "./animation.ts";
import { h } from "./dom.ts";

/** A page and its navigation bar. The bar is in a layer above all pages. */
export interface PageElements {
  el: HTMLElement;
  bar: HTMLElement | null;
}

/** Where everything was when the previous transition was interrupted. */
export type Interruption = Map<Element, { translate: string; scale: string; opacity: string }>;

const slide = Animation.spring(NavigationSpring);

// the pieces of the bars fade one after the other, at fractions of the time that the slide takes
const { duration } = slide.timing;
const fadeOutBy = (end: number) => new Animation({ duration: end * duration, easing: "ease-out", delay: 0 });
const fadeInFrom = (start: number) =>
  new Animation({ duration: (1 - start) * duration, easing: "ease-in", delay: start * duration });

/** Stops the running transition, and remembers where everything was. */
export function interrupt(container: HTMLElement, pages: PageElements[]): Interruption {
  const running = (container.getAnimations?.({ subtree: true }) ?? []).filter((it) => transitionAnimations.has(it));
  const styles: Interruption = new Map();
  for (const { effect } of running) {
    const el = (effect as KeyframeEffect).target!;
    const { translate, scale, opacity } = getComputedStyle(el);
    styles.set(el, { translate, scale, opacity });
  }

  for (const { el, bar } of pages) {
    el.classList.remove("sui-page-front", "sui-page-leaving");
    bar?.classList.remove("sui-page-leaving");
  }

  for (const animation of running) animation.cancel();
  return styles;
}

/** How far the page behind moves. */
const behindOffset = "-30% 0";

const transitionAnimations = new WeakSet<globalThis.Animation>();

function run(el: Element, keyframes: Keyframe[], animation = slide): Promise<unknown> {
  const done = play(el, keyframes, animation);
  const started = el.getAnimations().at(-1);
  if (started) transitionAnimations.add(started);
  return done;
}

/**
 * Slides the pages below the bars, while the pieces of the bars fade.
 * `direction` is 1 for a new page, -1 for going back, and 0 for no animation.
 */
export async function transition(
  container: HTMLElement,
  from: PageElements,
  to: PageElements,
  direction: number,
  interrupted: Interruption,
  isLatest: () => boolean,
): Promise<void> {
  if (isDesktop(container) || direction === 0 || prefersReducedMotion() || !from.el.animate) return;

  const isPush = direction > 0;
  const [front, behind] = isPush ? [to.el, from.el] : [from.el, to.el];
  const startOf = (el: Element, fallback: string) => interrupted.get(el)?.translate ?? fallback;

  let dim = container.querySelector(":scope > .sui-page-dim");
  // the first child, so that it is above the page behind and below the front page
  if (!dim) container.prepend((dim = h("div", "sui-page-dim")));
  const dimStart = interrupted.get(dim)?.opacity ?? (isPush ? 0 : 1);

  front.classList.add("sui-page-front");
  from.el.classList.add("sui-page-leaving");
  from.bar?.classList.add("sui-page-leaving");

  const animations = [
    run(front, [{ translate: startOf(front, isPush ? "100% 0" : "0 0") }, { translate: isPush ? "0 0" : "100% 0" }]),
    run(behind, [{ translate: startOf(behind, isPush ? "0 0" : behindOffset) }, { translate: isPush ? behindOffset : "0 0" }]),
    run(dim, [{ opacity: dimStart }, { opacity: isPush ? 1 : 0 }]),
    ...animateBar(from.bar, to.bar, isPush, container.clientWidth / 2, interrupted),
  ];
  await Promise.all(animations);

  // an interruption has already cleaned up, and a new transition can be running
  if (!isLatest()) return;
  interrupt(container, [from, to]);
}

function animateBar(
  from: HTMLElement | null,
  to: HTMLElement | null,
  isPush: boolean,
  edge: number,
  styles: Interruption,
): Promise<unknown>[] {
  // each piece fades on its own, because opacity on a parent turns off the blur of its children
  const glass = (bar: HTMLElement | null) => [...(bar?.querySelectorAll(".sui-glass") ?? [])];
  const title = (bar: HTMLElement | null) => [...(bar?.querySelectorAll(".sui-bar-title") ?? [])];

  const leave = (el: Element, movement: Keyframe, end: number) => {
    const style = styles.get(el);
    return [
      run(el, [style ? { translate: style.translate, scale: style.scale } : {}, movement]),
      run(el, [style ? { opacity: style.opacity } : {}, { opacity: 0 }], fadeOutBy(end)),
    ];
  };
  const enter = (el: Element, movement: Keyframe, start: number) => {
    const style = styles.get(el);
    return [
      run(el, [style ? { translate: style.translate, scale: style.scale } : movement, {}]),
      run(el, [{ opacity: style?.opacity ?? 0 }, {}], fadeInFrom(start)),
    ];
  };

  // the title of the front page comes from the edge of the screen and goes back to it
  const frontTitle = { translate: `${edge}px 0` };
  const behindTitle = { translate: "-60px 0" };

  return [
    ...glass(from).flatMap((el) => leave(el, { scale: 0.85 }, 0.4)),
    ...glass(to).flatMap((el) => enter(el, { scale: 0.85 }, 0.4)),
    ...title(from).flatMap((el) => leave(el, isPush ? behindTitle : frontTitle, isPush ? 0.6 : 0.75)),
    ...title(to).flatMap((el) => enter(el, isPush ? frontTitle : behindTitle, isPush ? 0.25 : 0.4)),
  ];
}
