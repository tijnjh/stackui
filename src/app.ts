import "./styles.css";
import { h } from "./dom.ts";
import { followKeyboard } from "./keyboard.ts";
import { renderScreen } from "./navigation.ts";
import { type Platform, PlatformKey, installPlatform } from "./platform.ts";
import { installCommands } from "./desktop.ts";
import { Scope, effect, environment } from "./reactive.ts";
import { OutletView, type RouteManifest, router } from "./router.ts";
import { View, mountChildren } from "./view.ts";

class AppView extends View {
  readonly source: RouteManifest | View;

  constructor(source: RouteManifest | View, readonly platform?: Platform) {
    super();
    this.source = source;
  }

  /** Show the app. Returns a function that removes it. */
  mount(target: string | Element): () => void {
    const container = typeof target === "string" ? document.querySelector(target) : target;
    if (!container) throw new Error(`There is no element that matches ${String(target)}`);

    const scope = new Scope(null);
    installPlatform(scope, this.platform);
    const { source } = this;
    if (!(source instanceof View)) scope.onDispose(router.start(source));
    const el = scope.run(() => this.render());
    container.append(el);
    el.append(createStatusBar());
    scope.onDispose(followKeyboard(el));
    showPageBelowStatusBar();
    // Safari on iOS only applies :active when there is a listener for touches
    el.addEventListener("touchstart", () => {}, { passive: true });
    // in a tab, Safari zooms with two fingers whatever the viewport tag says
    el.addEventListener("gesturestart", (event) => event.preventDefault());
    // Apple devices have San Francisco, which has the right spacing of its own. Chrome has another name for it
    const isApple = /^(Mac|iP)/.test(navigator.platform);
    document.documentElement.classList.toggle("sui-apple", isApple);
    const isPretendard = getComputedStyle(el).fontFamily.includes("StackUI Pretendard");
    el.classList.toggle("sui-pretendard", isPretendard && !isApple);

    return () => {
      scope.dispose();
      el.remove();
    };
  }

  protected build(): HTMLElement {
    const el = h("div", "sui-app sui-box");
    const platform = environment(PlatformKey);
    effect(() => {
      const next = platform();
      el.dataset.platform = next;
      if (next !== "mobile") return installCommands(el);
    });
    const { source } = this;
    if (source instanceof View) el.append(renderScreen(() => source, false).el);
    else mountChildren(el, [new OutletView()]);
    return el;
  }
}

/** Gives the status bar the color of the page. Safari looks at the element, and Android at `theme-color`. */
function createStatusBar(): HTMLElement {
  const el = h("div", "sui-status-bar");
  const update = () => {
    const { backgroundColor } = getComputedStyle(el);
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) meta.content = backgroundColor;
  };
  el.addEventListener("transitionend", update);
  requestAnimationFrame(update);
  return el;
}

/**
 * Lets an app on the home screen draw behind the status bar. iOS reads this tag when the user adds the app.
 * Before iOS 27.3 it blurs the navigation bar too, so there the status bar gets the color of the page.
 */
function showPageBelowStatusBar(): void {
  const name = "apple-mobile-web-app-status-bar-style";
  const [, major, minor] = /iPhone.* Version\/(\d+)\.(\d+)/.exec(navigator.userAgent) ?? [];
  const isSupported = Number(major) > 27 || (Number(major) === 27 && Number(minor) >= 3);
  if (isSupported && !document.querySelector(`meta[name="${name}"]`)) {
    document.head.append(h("meta", "", { name, content: "black-translucent" }));
  }
}

/** The start of an app: the routes from `virtual:stackui/routes`, or a single view. */
export function App(source: RouteManifest | View, options: { platform?: Platform } = {}): AppView {
  return new AppView(source, options.platform);
}
