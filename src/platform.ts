import { Cell, type Scope, environmentKey } from "./reactive.ts";

export type Platform = "mobile" | "desktop" | "ipad" | "duo";

interface Capabilities {
  width: number;
  height: number;
  fine: boolean;
  hover: boolean;
  anyFine: boolean;
  anyHover: boolean;
  coarse: boolean;
  ipad?: boolean;
  folded?: boolean;
  screen?: Pick<Screen, "width" | "height">;
}

// A flat Duo exposes no fold signal. Recognize its full displays and Safari's smaller
// viewports (including the range as browser chrome retracts) only on touch devices.
// https://webkit.org/blog/18486/
function duoDisplay({ width, height }: Pick<Screen, "width" | "height">): boolean {
  const short = Math.min(width, height);
  const long = Math.max(width, height);
  return (short === 466 && long === 678) || (short === 669 && long === 951) ||
    (width === 382 && height >= 580 && height <= 618) ||
    (width === 594 && height >= 368 && height <= 406) ||
    (width === 669 && height >= 867 && height <= 902) ||
    (width === 951 && height >= 585 && height <= 620);
}

/** The narrowest viewport of each layout, in any window. Known devices are recognized first. */
const breakpoints = { duo: 466, ipad: 744, desktop: 1024 };

export function detectPlatform(input: Capabilities): Platform {
  const { width, height, fine, hover, anyFine, anyHover, coarse, ipad, folded, screen } = input;
  // An iPad with a trackpad can report a Mac platform and a fine pointer.
  if (ipad) return width >= 600 ? "ipad" : "mobile";
  if (folded || (coarse && (duoDisplay(input) || (screen && duoDisplay(screen))))) return "duo";
  // A conventional phone in landscape is as wide as a tablet, but much shorter.
  if (width < breakpoints.duo || (coarse && height < 500)) return "mobile";
  if (width < breakpoints.ipad) return "duo";
  if (width >= breakpoints.desktop && ((fine && hover) || (anyFine && anyHover))) return "desktop";
  return "ipad";
}

export const PlatformKey = environmentKey<() => Platform>(() => "mobile");

/** The signal belongs to the mount. Only chrome subscribes, never a component's body. */
export function installPlatform(scope: Scope, override?: Platform): void {
  const platform = new Cell<Platform>(override ?? "mobile");
  scope.provide(PlatformKey, () => platform.value);
  if (override || !window.matchMedia) return;

  const fine = window.matchMedia("(pointer: fine)");
  const hover = window.matchMedia("(hover: hover)");
  const anyFine = window.matchMedia("(any-pointer: fine)");
  const anyHover = window.matchMedia("(any-hover: hover)");
  const coarse = window.matchMedia("(pointer: coarse)");
  const folded = window.matchMedia("(device-posture: folded), (horizontal-viewport-segments: 2), (vertical-viewport-segments: 2)");
  const ipad = navigator.platform === "iPad" || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const update = () => {
    platform.value = detectPlatform({
      width: window.innerWidth,
      height: window.innerHeight,
      screen: window.screen,
      coarse: coarse.matches,
      folded: folded.matches,
      ipad,
      fine: fine.matches,
      hover: hover.matches,
      anyFine: anyFine.matches,
      anyHover: anyHover.matches,
    });
  };
  update();
  window.addEventListener("resize", update);
  const queries = [fine, hover, anyFine, anyHover, coarse, folded];
  for (const query of queries) query.addEventListener("change", update);
  scope.onDispose(() => {
    window.removeEventListener("resize", update);
    for (const query of queries) query.removeEventListener("change", update);
  });
}

export function isDesktop(el: Element): boolean {
  return el.closest(".sui-app")?.getAttribute("data-platform") === "desktop";
}
