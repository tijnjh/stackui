import { Edge } from "./enums.ts";
import { batch, environment, environmentKey } from "./reactive.ts";

interface Timing {
  /** seconds */
  duration: number;
  easing: string;
  delay: number;
}

interface PresetOptions {
  duration?: number;
  extraBounce?: number;
}

interface SpringOptions {
  duration?: number;
  bounce?: number;
  response?: number;
  dampingFraction?: number;
  velocity?: number;
}

/** Equivalent to SwiftUI's `Animation`. All durations are in seconds. */
export class Animation {
  static readonly Linear = new Animation({ duration: 0.35, easing: "linear", delay: 0 });
  static readonly EaseIn = new Animation({ duration: 0.35, easing: "cubic-bezier(0.42, 0, 1, 1)", delay: 0 });
  static readonly EaseOut = new Animation({ duration: 0.35, easing: "cubic-bezier(0, 0, 0.58, 1)", delay: 0 });
  static readonly EaseInOut = new Animation({ duration: 0.35, easing: "cubic-bezier(0.42, 0, 0.58, 1)", delay: 0 });
  static readonly Smooth = Animation.smooth();
  static readonly Snappy = Animation.snappy();
  static readonly Bouncy = Animation.bouncy();
  static readonly Default = Animation.spring();

  readonly timing: Timing;

  constructor(timing: Timing) {
    this.timing = timing;
  }

  static linear({ duration }: { duration: number }): Animation {
    return new Animation({ ...Animation.Linear.timing, duration });
  }

  static easeIn({ duration }: { duration: number }): Animation {
    return new Animation({ ...Animation.EaseIn.timing, duration });
  }

  static easeOut({ duration }: { duration: number }): Animation {
    return new Animation({ ...Animation.EaseOut.timing, duration });
  }

  static easeInOut({ duration }: { duration: number }): Animation {
    return new Animation({ ...Animation.EaseInOut.timing, duration });
  }

  /** A spring without bounce. */
  static smooth({ duration = 0.5, extraBounce = 0 }: PresetOptions = {}): Animation {
    return Animation.spring({ duration, bounce: extraBounce });
  }

  /** A spring with a small bounce. */
  static snappy({ duration = 0.5, extraBounce = 0 }: PresetOptions = {}): Animation {
    return Animation.spring({ duration, bounce: 0.15 + extraBounce });
  }

  /** A spring with a clear bounce. */
  static bouncy({ duration = 0.5, extraBounce = 0 }: PresetOptions = {}): Animation {
    return Animation.spring({ duration, bounce: 0.3 + extraBounce });
  }

  /** `duration` is how long the spring seems to take. It needs a bit longer to come to rest. */
  static spring(options?: { duration?: number; bounce?: number }): Animation;
  /** `velocity` is in distances per second, where 1 is the full distance to the target. */
  static spring(options: { response?: number; dampingFraction?: number; velocity?: number }): Animation;
  static spring(options: SpringOptions = {}): Animation {
    if (!("response" in options || "dampingFraction" in options)) {
      const { duration = 0.5, bounce = 0, velocity = 0 } = options;
      return Animation.spring({ response: duration, dampingFraction: 1 - bounce, velocity });
    }
    const { response = 0.5, dampingFraction = 0.825, velocity = 0 } = options;
    const damping = Math.min(Math.max(dampingFraction, 0.1), 1);
    const omega = (2 * Math.PI) / response;
    const duration = (damping < 1 ? 7 : 9.2) / (damping * omega);

    const position = (time: number) => {
      const decay = Math.exp(-damping * omega * time);
      if (damping === 1) return 1 - decay * (1 + (omega - velocity) * time);
      const damped = omega * Math.sqrt(1 - damping ** 2);
      return 1 - decay * (Math.cos(damped * time) + ((damping * omega - velocity) / damped) * Math.sin(damped * time));
    };

    const steps = 40;
    const points = Array.from({ length: steps }, (_, step) => position((step / steps) * duration).toFixed(4));
    return new Animation({ duration, easing: `linear(${points.join(", ")}, 1)`, delay: 0 });
  }

  delay(delay: number): Animation {
    return new Animation({ ...this.timing, delay });
  }

  speed(speed: number): Animation {
    return new Animation({ ...this.timing, duration: this.timing.duration / speed });
  }
}

// These were fitted to the frames of iOS 27 apps.

/** The spring of iOS page transitions. It takes 0.4 seconds. */
export const NavigationSpring = { response: 0.28, dampingFraction: 1 };

/** The spring of iOS sheets. It takes 0.5 seconds. */
export const SheetSpring = { response: 0.344, dampingFraction: 1 };

/** The spring of iOS alerts and action sheets. It takes 0.4 seconds. */
export const PromptSpring = { response: 0.275, dampingFraction: 1 };

export const AnimationKey = environmentKey<Animation | null>(null);

let explicitAnimation: Animation | null = null;

/** The animation that applies to a change that is made right now. */
export function currentAnimation(): Animation | null {
  return explicitAnimation ?? environment(AnimationKey);
}

export function setAnimationStyle(el: HTMLElement, { timing }: Animation): void {
  el.classList.add("sui-animated");
  el.style.setProperty("--sui-duration", `${timing.duration}s`);
  el.style.setProperty("--sui-easing", timing.easing);
  el.style.setProperty("--sui-delay", `${timing.delay}s`);
}

let resetTimer: ReturnType<typeof setTimeout> | undefined;

/** Animate all view changes that `body` causes. */
export function withAnimation(body: () => void): void;
export function withAnimation(animation: Animation, body: () => void): void;
export function withAnimation(first: Animation | (() => void), second?: () => void): void {
  const animation = first instanceof Animation ? first : Animation.Default;
  const body = first instanceof Animation ? second! : first;

  const root = document.documentElement;
  setAnimationStyle(root, animation);
  clearTimeout(resetTimer);
  resetTimer = setTimeout(
    () => root.classList.remove("sui-animated"),
    (animation.timing.duration + animation.timing.delay) * 1000 + 50,
  );

  const previous = explicitAnimation;
  explicitAnimation = animation;
  try {
    batch(body);
  } finally {
    explicitAnimation = previous;
  }
}

/** How a view appears and disappears when the change is animated. */
export class Transition {
  static readonly Identity = new Transition({ insertion: {}, removal: {} });
  static readonly Opacity = new Transition({ insertion: { opacity: 0 }, removal: { opacity: 0 } });
  static readonly Scale = new Transition({ insertion: { scale: 0.01 }, removal: { scale: 0.01 } });
  static readonly Slide = new Transition({ insertion: { translate: "-100vw 0" }, removal: { translate: "100vw 0" } });

  readonly insertion: Keyframe;
  readonly removal: Keyframe;

  constructor({ insertion, removal }: { insertion: Keyframe; removal: Keyframe }) {
    this.insertion = insertion;
    this.removal = removal;
  }

  static move({ edge }: { edge: Edge.Top | Edge.Bottom | Edge.Leading | Edge.Trailing }): Transition {
    const translate = {
      [Edge.Top]: "0 -100%",
      [Edge.Bottom]: "0 100%",
      [Edge.Leading]: "-100% 0",
      [Edge.Trailing]: "100% 0",
    }[edge];
    return new Transition({ insertion: { translate }, removal: { translate } });
  }

  static scale(scale: number): Transition {
    return new Transition({ insertion: { scale }, removal: { scale } });
  }

  static asymmetric({ insertion, removal }: { insertion: Transition; removal: Transition }): Transition {
    return new Transition({ insertion: insertion.insertion, removal: removal.removal });
  }

  combined({ with: other }: { with: Transition }): Transition {
    return new Transition({
      insertion: { ...this.insertion, ...other.insertion },
      removal: { ...this.removal, ...other.removal },
    });
  }
}

const transitions = new WeakMap<Element, Transition>();

export function setTransition(el: Element, transition: Transition): void {
  transitions.set(el, transition);
}

/** The outermost element of a view is the one that is inserted and removed. */
export function moveTransition(from: Element, to: Element): void {
  const transition = transitions.get(from);
  if (transition) transitions.set(to, transition);
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

/** Runs keyframes with an `Animation`. Resolves at the end, also when the animation is interrupted. */
export function play(el: Element, keyframes: Keyframe[], animation: Animation): Promise<unknown> {
  // jsdom has no web animations
  if (!el.animate) return Promise.resolve();
  const { duration, easing, delay } = animation.timing;
  return el
    .animate(keyframes, { duration: duration * 1000, delay: delay * 1000, easing, fill: "both" })
    .finished.catch(() => {});
}

/**
 * Moves one property to a new value. The style has that value at once and the animation only covers it,
 * so a finger can stop it halfway.
 */
export function glide(
  el: HTMLElement,
  property: string,
  from: string,
  to: string,
  { timing }: Animation,
): globalThis.Animation | undefined {
  el.style.setProperty(property, to);
  if (from === to || prefersReducedMotion() || !el.animate) return undefined;
  return el.animate([{ [property]: from }, { [property]: to }], { duration: timing.duration * 1000, easing: timing.easing });
}

function stopAnimations(el: Element): void {
  for (const animation of el.getAnimations?.() ?? []) animation.cancel();
}

const leaving = new WeakSet<Node>();

export function isLeaving(node: Node): boolean {
  return leaving.has(node);
}

const appearing = new WeakSet<Node>();

/** A row that appears does not have its final height yet. */
export function isAppearing(node: Node): boolean {
  return appearing.has(node);
}

export function insertAnimated(el: HTMLElement, animation: Animation | null): void {
  if (!animation || !el.animate || el.classList.contains("sui-lazy-gap")) return;

  if (el.classList.contains("sui-row")) {
    const height = el.offsetHeight;
    appearing.add(el);
    el.style.overflowY = "clip";
    void play(el, [{ height: 0, minHeight: 0, opacity: 0 }, { height: `${height}px`, minHeight: 0, opacity: 1 }], animation).then(
      () => {
        appearing.delete(el);
        if (leaving.has(el)) return;
        el.style.overflowY = "";
        stopAnimations(el);
      },
    );
    return;
  }

  const from = transitionFor(el).insertion;
  void play(el, [from, {}], animation).then(() => {
    // a view can be removed while it still appears
    if (!leaving.has(el)) stopAnimations(el);
  });
}

export function removeAnimated(el: HTMLElement, animation: Animation | null): void {
  if (leaving.has(el)) return;
  if (!animation || !el.animate || !el.isConnected || el.classList.contains("sui-lazy-gap")) {
    el.remove();
    return;
  }

  leaving.add(el);
  el.inert = true;
  const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = el;

  if (el.classList.contains("sui-row")) {
    // the buttons of a swipe are beside the row
    el.style.overflowY = "clip";
    const keyframes = [
      { height: `${offsetHeight}px`, minHeight: 0, opacity: 1 },
      { height: 0, minHeight: 0, opacity: 0 },
    ];
    void play(el, keyframes, animation).then(() => el.remove());
    return;
  }

  // the remaining views take the space at once, as in SwiftUI
  Object.assign(el.style, {
    position: "absolute",
    left: `${offsetLeft}px`,
    top: `${offsetTop}px`,
    width: `${offsetWidth}px`,
    height: `${offsetHeight}px`,
    margin: "0",
  });
  void play(el, [{}, transitionFor(el).removal], animation).then(() => el.remove());
}

function transitionFor(el: Element): Transition {
  if (prefersReducedMotion()) return Transition.Opacity;
  return transitions.get(el) ?? Transition.Opacity;
}
