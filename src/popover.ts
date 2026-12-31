import { isDesktop } from "./platform.ts";
import { Animation, play, prefersReducedMotion } from "./animation.ts";
import { h, uniqueId } from "./dom.ts";
import { Scope } from "./reactive.ts";

// The sizes are from screenshots of iOS 27, and the springs from recordings of its popovers.

const cornerRadius = 34;
/** Between the panel and its source, with the arrow in it. */
const sourceGap = 13;
const arrowHalfWidth = 15.5;
/** The tip would be here if it was sharp. */
const arrowPoint = 13.75;
/** The outline is this much higher than the panel at both ends, for the arrow. */
const outlineMargin = 14;
/** Between the panel and the sides of the window. */
const windowMargin = 9.5;

/** The panel starts and ends at this scale, at the tip of its arrow. */
const smallest = 0.2;
const openSpring = Animation.spring({ response: (2 * Math.PI) / 17, dampingFraction: 0.76 });
const closeSpring = Animation.spring({ response: (2 * Math.PI) / 18, dampingFraction: 0.86 });
const fade = (delay: number, duration: number) => new Animation({ delay, duration, easing: "ease-in-out" });

interface Placement {
  left: number;
  top: number;
  /** The side of the panel that has the arrow. There is none when the panel covers its source. */
  arrow: { side: "top" | "bottom"; x: number } | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/** Above the source, or below it when there is no room, or over it when there is no room at all. */
export function placePopover(
  source: { x: number; y: number; width: number; height: number },
  panel: { width: number; height: number },
  window: { width: number; height: number; top: number; bottom: number },
): Placement {
  const center = source.x + source.width / 2;
  const left = clamp(center - panel.width / 2, windowMargin, window.width - windowMargin - panel.width);
  const reach = panel.width / 2 - arrowHalfWidth;
  const x = clamp(center - left, panel.width / 2 - reach, panel.width / 2 + reach);

  const above = source.y - sourceGap - panel.height;
  if (above >= window.top + windowMargin) return { left, top: above, arrow: { side: "bottom", x } };

  const below = source.y + source.height + sourceGap;
  if (below + panel.height <= window.height - window.bottom - windowMargin) {
    return { left, top: below, arrow: { side: "top", x } };
  }

  const middle = source.y + (source.height - panel.height) / 2;
  return { left, top: clamp(middle, window.top + 16, window.height - window.bottom - 16 - panel.height), arrow: null };
}

/** A corner in Apple's continuous style: x and y are distances from the corner, in radiuses. */
const continuousCorner = [
  [1.52866, 0],
  [1.08849, 0, 0.86841, 0, 0.66993, 0.0655],
  [0.63149, 0.07491],
  [0.37282, 0.16906, 0.16906, 0.37282, 0.07491, 0.63149],
  [0, 0.86841, 0, 1.08849, 0, 1.52866],
];

/** The outline of the panel with its arrow, clockwise. The panel starts at a y of `outlineMargin`. */
export function popoverPath(width: number, height: number, arrow: Placement["arrow"]): string {
  const corner = (cornerX: number, cornerY: number, isClockwise: boolean) => {
    const isLeft = cornerX === 0;
    const isTop = cornerY === 0;
    // a corner next to the arrow gets the room that the arrow leaves
    const isBesideArrow = arrow?.side === (isTop ? "top" : "bottom");
    const room = isBesideArrow ? Math.max(0, (isLeft ? arrow!.x : width - arrow!.x) - arrowHalfWidth) : Infinity;
    const at = (x: number, y: number) =>
      `${(isLeft ? x : width - x).toFixed(2)} ${(outlineMargin + (isTop ? y : height - y)).toFixed(2)}`;

    if (room < cornerRadius * 1.52866) {
      const radius = Math.min(cornerRadius, room);
      const [start, end] = isClockwise ? [at(radius, 0), at(0, radius)] : [at(0, radius), at(radius, 0)];
      return `L${start}A${radius} ${radius} 0 0 1 ${end}`;
    }
    // the corner is symmetrical, so the other direction swaps x and y
    const points = continuousCorner.map((numbers) => {
      const pairs: string[] = [];
      for (let i = 0; i < numbers.length; i += 2) {
        const [along, across] = [numbers[i]! * cornerRadius, numbers[i + 1]! * cornerRadius];
        pairs.push(isClockwise ? at(along, across) : at(across, along));
      }
      return `${pairs.length === 3 ? "C" : "L"}${pairs.join(" ")}`;
    });
    return points.join("");
  };

  const arrowPath = (side: "top" | "bottom") => {
    if (arrow?.side !== side) return "";
    const direction = side === "top" ? 1 : -1;
    const edge = side === "top" ? 0 : height;
    const at = (x: number, out: number) => `${(arrow.x + x * direction).toFixed(2)} ${(outlineMargin + edge - out * direction).toFixed(2)}`;
    return (
      `L${at(-arrowHalfWidth, 0)}Q${at(-13.75, 0)} ${at(-11.5, 2.25)}L${at(-2, 11.75)}` +
      `Q${at(0, arrowPoint)} ${at(2, 11.75)}L${at(11.5, 2.25)}Q${at(13.75, 0)} ${at(arrowHalfWidth, 0)}`
    );
  };

  const outline =
    arrowPath("top") + corner(width, 0, true) + corner(width, height, false) + arrowPath("bottom") +
    corner(0, height, true) + corner(0, 0, false);
  return `M${outline.slice(1)}Z`;
}

/** The outline with its shadow. The shadow is only outside, because the panel is translucent. */
function outlineOf(id: string): { svg: Element; setPath: (path: string) => void } {
  const template = document.createElement("template");
  template.innerHTML = `
    <svg class="sui-popover-outline" aria-hidden="true">
      <filter id="${id}-shadow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur in="SourceAlpha" stdDeviation="18"/>
        <feOffset dy="9"/>
        <feComposite operator="out" in2="SourceAlpha"/>
        <feComponentTransfer><feFuncA type="linear" slope="0.12"/></feComponentTransfer>
      </filter>
      <linearGradient id="${id}-rim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="currentColor" stop-opacity="0.06"/>
        <stop offset="0.12" stop-color="currentColor" stop-opacity="0.26"/>
        <stop offset="0.88" stop-color="currentColor" stop-opacity="0.26"/>
        <stop offset="1" stop-color="currentColor" stop-opacity="0.06"/>
      </linearGradient>
      <path filter="url(#${id}-shadow)"/>
      <path fill="none" stroke="url(#${id}-rim)" stroke-width="0.5"/>
    </svg>`;
  const svg = template.content.firstElementChild!;
  const paths = svg.querySelectorAll("path");
  return { svg, setPath: (path) => paths.forEach((it) => it.setAttribute("d", path)) };
}

/** Gives a panel the shape of a popover, and keeps it at its source. Returns the element for the content. */
export function anchorPopover(panel: HTMLElement, source: HTMLElement): HTMLElement {
  const glass = h("div", "sui-popover-glass");
  const { svg, setPath } = outlineOf(uniqueId());
  const content = h("div", "sui-popover-content");
  panel.append(glass, svg, content);

  const place = () => {
    if (isDesktop(panel)) {
      panel.style.left = panel.style.top = panel.style.transformOrigin = "";
      return;
    }
    // the insets of the screen are the padding of the dialog
    const { paddingTop, paddingBottom, paddingRight } = getComputedStyle(panel.parentElement!);
    const size = { width: panel.offsetWidth, height: panel.offsetHeight };
    const rect = source.getBoundingClientRect();
    // Keep an anchored confirmation in the same usable segment as its button.
    const segments = (window as Window & { viewport?: { segments?: DOMRect[] } }).viewport?.segments;
    const segment = segments && segments.length > 1 ? segments.find(area =>
      rect.x + rect.width / 2 >= area.left && rect.x + rect.width / 2 < area.right &&
      rect.y + rect.height / 2 >= area.top && rect.y + rect.height / 2 < area.bottom) : undefined;
    const offset = segment?.left ?? 0;
    const { left, top, arrow } = placePopover({ x: rect.x - offset, y: rect.y, width: rect.width, height: rect.height }, size, {
      width: segment?.width ?? window.innerWidth - (parseFloat(paddingRight) || 0),
      height: segment?.bottom ?? window.innerHeight,
      top: segment?.top ?? (parseFloat(paddingTop) || 0),
      bottom: parseFloat(paddingBottom) || 0,
    });
    const path = popoverPath(size.width, size.height, arrow);
    setPath(path);
    glass.style.clipPath = `path("${path}")`;
    const onPixel = (value: number) => `${Math.round(value * devicePixelRatio) / devicePixelRatio}px`;
    panel.style.left = onPixel(left + offset);
    panel.style.top = onPixel(top);
    const tip = arrow?.side === "top" ? -sourceGap : size.height + sourceGap;
    panel.style.transformOrigin = arrow ? `${arrow.x}px ${tip}px` : "center";
  };

  // the first observation comes before the first paint
  if (typeof ResizeObserver === "undefined") return content;
  const observer = new ResizeObserver(place);
  observer.observe(panel);
  observer.observe(panel.parentElement!);
  window.addEventListener("resize", place);
  Scope.current!.onDispose(() => {
    observer.disconnect();
    window.removeEventListener("resize", place);
  });
  return content;
}

/** The pieces fade on their own, because opacity on the panel turns off the blur of the glass. */
function piecesOf(panel: HTMLElement): { surface: Element[]; content: Element } {
  const [glass, outline, content] = panel.children;
  return { surface: [glass!, outline!], content: content! };
}

export function enterPopover(panel: HTMLElement): Promise<unknown> {
  const { surface, content } = piecesOf(panel);
  const appear = (animation: Animation) => (el: Element) => play(el, [{ opacity: 0 }, {}], animation);
  if (prefersReducedMotion()) return Promise.all([...surface, content].map(appear(fade(0, 0.2))));
  return Promise.all([
    play(panel, [{ scale: smallest }, {}], openSpring),
    ...surface.map(appear(fade(0, 0.06))),
    appear(fade(0.09, 0.1))(content),
    play(content, [{ filter: "blur(8px)" }, { filter: "blur(0)" }], fade(0.1, 0.09)),
  ]);
}

export function leavePopover(panel: HTMLElement): Promise<unknown> {
  // everything starts from what is on the screen, also halfway through opening
  const { surface, content } = piecesOf(panel);
  const disappear = (animation: Animation) => (el: Element) =>
    play(el, [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], animation);
  if (prefersReducedMotion()) return Promise.all([...surface, content].map(disappear(fade(0, 0.2))));

  const { filter } = getComputedStyle(content);
  void play(panel, [{ scale: getComputedStyle(panel).scale }, { scale: smallest }], closeSpring);
  void play(content, [{ filter: filter === "none" ? "blur(0)" : filter }, { filter: "blur(8px)" }], closeSpring);
  void disappear(closeSpring)(content);
  // the panel is gone before the spring comes to rest
  return Promise.all(surface.map(disappear(fade(0.165, 0.118))));
}
