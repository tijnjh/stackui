import { Animation, PromptSpring, SheetSpring, play, prefersReducedMotion } from "./animation.ts";
import { h, uniqueId } from "./dom.ts";
import { ButtonStyle, Visibility } from "./enums.ts";
import {
  ActionRunnerKey,
  ButtonStyleKey,
  DismissKey,
  HorizontalViewportKey,
  InListKey,
  InNavigationKey,
  InTabsKey,
  RefreshKey,
  ScreenKey,
  SheetKey,
  VerticalViewportKey,
} from "./keys.ts";
import { PlatformKey, isDesktop } from "./platform.ts";
import { anchorPopover, enterPopover, leavePopover } from "./popover.ts";
import { type Binding, Scope, type Value, bind, effect, environment, untracked } from "./reactive.ts";
import { type View, mountChildren } from "./view.ts";

export interface SheetOptions {
  isPresented: Binding<boolean>;
  onDismiss?: () => void;
}

/** A height where a sheet can rest. Equivalent to SwiftUI's `PresentationDetent`. */
export class PresentationDetent {
  // a medium sheet covers 53% of the screen, with the gap of 8 below it
  static readonly Medium = new PresentationDetent((screen) => screen * 0.53 - 8);
  static readonly Large = new PresentationDetent((_, large) => large);

  /** Gets the heights of the screen and of a large sheet. */
  readonly resolve: (screen: number, large: number) => number;

  private constructor(resolve: (screen: number, large: number) => number) {
    this.resolve = resolve;
  }

  static height(height: number): PresentationDetent {
    return new PresentationDetent((_, large) => Math.min(height, large));
  }
}

export interface AlertOptions {
  isPresented: Binding<boolean>;
  message?: Value<string>;
}

export interface ConfirmationDialogOptions extends AlertOptions {
  /** Like in SwiftUI, the title only shows when this is `Visible`. Screen readers always read it. */
  titleVisibility?: Visibility;
}

interface Presentation {
  className: string;
  closesOnBackdrop: boolean;
  enter(panel: HTMLElement): Promise<unknown>;
  /** `velocity` is how fast the panel already moves down, in pixels per second. */
  leave(panel: HTMLElement, velocity: number): Promise<unknown>;
  /** Can return what happens when the user cancels, instead of only closing. */
  fill(panel: HTMLElement, dismiss: (velocity?: number) => void): (() => void) | void;
  onDismiss?: (() => void) | undefined;
}

/** The panel moves with a spring, while the dimming of the page fades. */
function springs(
  spring: { response: number; dampingFraction: number },
  from: Keyframe,
  to: Keyframe,
): Pick<Presentation, "enter" | "leave"> {
  const hidden = { opacity: 0 };
  return {
    enter(panel) {
      const animation = Animation.spring(spring);
      void play(panel.parentElement!, [{ backgroundColor: "transparent" }, {}], animation);
      return play(panel, [prefersReducedMotion() ? hidden : from, {}], animation);
    },
    leave(panel, releaseVelocity) {
      // starts from what is on the screen, also halfway through opening or dragging
      const { translate, scale, opacity } = getComputedStyle(panel);
      const remaining = window.innerHeight - panel.getBoundingClientRect().top;
      const animation = Animation.spring({ ...spring, velocity: remaining > 0 ? releaseVelocity / remaining : 0 });
      void play(panel.parentElement!, [{}, { backgroundColor: "transparent" }], animation);
      return play(panel, [{ translate, scale, opacity }, prefersReducedMotion() ? hidden : to], animation);
    },
  };
}

const desktopMotion = springs({ response: 0.18, dampingFraction: 1 }, { scale: 0.97, opacity: 0 }, { opacity: 0 });

/** Return accepts a sheet's confirmation action unless the field already handled it. */
function dialogKey(event: KeyboardEvent): void {
  const target = event.target as HTMLElement;
  if (event.defaultPrevented || event.isComposing || !isDesktop(target)) return;
  const dialog = target.closest("dialog")!;
  if (event.key === "." && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
  }
  if (event.key !== "Enter" || target.closest("button, a, select, textarea, [contenteditable]")) return;
  const accept = dialog.querySelector<HTMLButtonElement>(".sui-bar-prominent button:enabled");
  if (accept) {
    event.preventDefault();
    accept.click();
  }
}

/** Uses the native modal dialog for focus, Escape and the top layer. */
function present(host: HTMLElement, isPresented: Binding<boolean>, presentation: Presentation): void {
  const owner = Scope.current!;
  let close: ((animated: boolean) => void) | null = null;
  let releaseVelocity = 0;
  const dismiss = (velocity = 0) => {
    releaseVelocity = velocity;
    isPresented.value = false;
  };

  const open = () => {
    const panel = h("div", "sui-panel");
    const dialog = h("dialog", `sui-dialog ${presentation.className}`, {}, panel, h("div", "sui-status-bar"));
    const scope = new Scope(owner);
    scope.provide(DismissKey, () => dismiss());
    scope.provide(InListKey, false);
    scope.provide(InNavigationKey, false);
    scope.provide(InTabsKey, false);
    scope.provide(ScreenKey, null);
    scope.provide(SheetKey, null);
    scope.provide(RefreshKey, null);
    scope.provide(VerticalViewportKey, null);
    scope.provide(HorizontalViewportKey, null);
    scope.provide(ActionRunnerKey, ActionRunnerKey.defaultValue);

    // the dialog is a child of the view that presents it, which must not see its events
    for (const type of ["click", "keydown", "pointerdown", "touchstart", "touchmove", "touchend", "touchcancel"]) {
      dialog.addEventListener(type, (event) => event.stopPropagation());
    }
    dialog.addEventListener("keydown", dialogKey);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      cancel();
    });
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog && presentation.closesOnBackdrop) cancel();
    });

    // a button must not contain the buttons of a dialog
    const parent = host.closest("button, a")?.parentElement ?? host;
    parent.append(dialog);
    const cancel = scope.run(() => presentation.fill(panel, dismiss)) ?? dismiss;
    dialog.setAttribute("aria-modal", "true");
    if (dialog.classList.contains("sui-sheet")) {
      const title = panel.querySelector<HTMLElement>(".sui-bar-title");
      if (title?.textContent) {
        title.id ||= uniqueId();
        dialog.setAttribute("aria-labelledby", title.id);
      } else dialog.setAttribute("aria-label", "Sheet");
    }
    const motion = () => isDesktop(panel) ? desktopMotion : presentation;
    dialog.showModal();
    if (isDesktop(panel)) {
      panel.querySelector<HTMLButtonElement>('.sui-prompt-actions [data-role="cancel"]')?.focus();
    }

    void motion().enter(panel).then(() => {
      if (close) for (const running of panel.getAnimations?.({ subtree: true }) ?? []) running.cancel();
    });

    close = (animated) => {
      close = null;
      scope.dispose();
      presentation.onDismiss?.();
      const remove = () => {
        if (isDesktop(dialog)) dialog.close();
        dialog.remove();
      };
      if (!animated) return remove();

      dialog.classList.add("sui-closing");
      void motion().leave(panel, releaseVelocity).then(remove);
      releaseVelocity = 0;
    };
  };

  effect(() => {
    const wanted = isPresented.value;
    // on the first run the host is not in the document yet
    queueMicrotask(() => {
      if (owner.disposed || wanted === (close !== null)) return;
      if (wanted) untracked(open);
      else close?.(true);
    });
  });
  owner.onDispose(() => close?.(false));
}

const below = { translate: "0 calc(100% + 24px)" };

export function presentSheet(
  host: HTMLElement,
  { isPresented, onDismiss }: SheetOptions,
  content: () => View,
): void {
  present(host, isPresented, {
    className: "sui-sheet",
    closesOnBackdrop: true,
    ...springs(SheetSpring, below, below),
    onDismiss,
    fill(panel, dismiss) {
      const body = h("div", "sui-sheet-body sui-box");
      const grabber = h("div", "sui-grabber");
      panel.append(grabber, body);
      const sheet: { detents: readonly PresentationDetent[] } = { detents: [PresentationDetent.Large] };
      Scope.current!.provide(SheetKey, sheet);
      mountChildren(body, [content]);

      const { detents } = sheet;
      // like in SwiftUI, only a sheet with another height to go to shows its handle
      if (detents.length === 1 && detents[0] === PresentationDetent.Large) grabber.classList.add("sui-grabber-plain");
      makeDraggable(panel, grabber, detents, dismiss);
    },
  });
}

function detentHeight(detent: PresentationDetent, panel: HTMLElement): number {
  // not the height of the window, because a keyboard can change that
  const screen = panel.parentElement!;
  const large = screen.offsetHeight - parseFloat(getComputedStyle(screen).paddingTop);
  return detent.resolve(screen.offsetHeight, large);
}

function makeDraggable(
  panel: HTMLElement,
  grabber: HTMLElement,
  detents: readonly PresentationDetent[],
  dismiss: (velocity: number) => void,
): void {
  const setHeight = (height: number) => {
    panel.style.setProperty("--sui-sheet-height", `${height}px`);
    // a sheet that is not full height floats
    panel.classList.toggle("sui-floating", height < panel.parentElement!.offsetHeight * 0.85);
  };
  let detent = detents[0]!;
  setHeight(detentHeight(detent, panel));

  const onResize = () => setHeight(detentHeight(detent, panel));
  window.addEventListener("resize", onResize);
  Scope.current!.onDispose(() => window.removeEventListener("resize", onResize));

  const startDrag = (startY: number, startTime: number) => {
    // continue from the position on the screen when a running animation is grabbed
    const { translate } = getComputedStyle(panel);
    const startOffset = Number.parseFloat(translate.split(" ")[1] ?? "0") || 0;
    for (const animation of panel.getAnimations()) animation.cancel();

    const height = panel.offsetHeight;
    const maxHeight = Math.max(...detents.map((it) => detentHeight(it, panel)));
    let offset = startOffset;
    let samples = [{ time: startTime, y: startY }];

    const apply = () => {
      const grown = Math.max(0, -offset);
      const room = maxHeight - height;
      const over = Math.max(0, grown - room);
      const resisted = (over * height * 0.55) / (height + 0.55 * over);
      setHeight(height + Math.min(grown, room) + resisted);
      panel.style.translate = `0 ${Math.max(0, offset)}px`;
    };
    apply();

    const move = (y: number, time: number) => {
      offset = startOffset + y - startY;
      samples = [...samples.filter((sample) => time - sample.time < 100), { time, y }];
      apply();
    };

    const end = () => {
      const first = samples[0]!;
      const last = samples.at(-1)!;
      const velocity = last.time > first.time ? ((last.y - first.y) / (last.time - first.time)) * 1000 : 0;

      // where a scroll with this speed would stop
      const projected = height - offset - (velocity / 1000) * (0.99 / (1 - 0.99));
      const heights = detents.map((it) => detentHeight(it, panel));
      const nearest = [0, ...heights].reduce((best, candidate) =>
        Math.abs(candidate - projected) < Math.abs(best - projected) ? candidate : best,
      );
      if (nearest === 0) return dismiss(Math.max(0, velocity));

      detent = detents[heights.indexOf(nearest)]!;
      const visible = panel.offsetHeight - Math.max(0, offset);
      setHeight(nearest);
      panel.style.translate = "";
      const distance = visible - nearest;
      const settle = Animation.spring({
        response: 0.3,
        dampingFraction: Math.abs(velocity) > 300 ? 0.8 : 1,
        velocity: distance ? -velocity / -distance : 0,
      });
      if (prefersReducedMotion() || Math.abs(distance) < 1) return;
      void play(panel, [{ translate: `0 ${-distance}px` }, { translate: "0 0" }], settle).then(() => {
        for (const animation of panel.getAnimations()) if (animation.playState === "finished") animation.cancel();
      });
    };

    return { move, end };
  };

  grabber.addEventListener("pointerdown", (down) => {
    grabber.setPointerCapture(down.pointerId);
    const drag = startDrag(down.clientY, down.timeStamp);
    const onMove = (move: PointerEvent) => drag.move(move.clientY, move.timeStamp);
    const onEnd = () => {
      grabber.removeEventListener("pointermove", onMove);
      drag.end();
    };
    grabber.addEventListener("pointermove", onMove);
    grabber.addEventListener("lostpointercapture", onEnd, { once: true });
  });

  // a finger can also drag the content, when the content itself has nothing to scroll in that direction
  let touch: { x: number; y: number; target: Element } | null = null;
  let drag: ReturnType<typeof startDrag> | null = null;

  panel.addEventListener(
    "touchstart",
    (event) => {
      const target = event.target as Element;
      const { clientX: x, clientY: y } = event.touches[0]!;
      const isTaken = event.touches.length > 1 || target.closest(".sui-grabber, .sui-slider, .sui-segmented, textarea");
      // Only a sheet with a grabber follows the finger. A wide Duo still has one.
      if (!drag) touch = isTaken || getComputedStyle(grabber).display === "none" ? null : { x, y, target };
    },
    { passive: true },
  );
  panel.addEventListener(
    "touchmove",
    (event) => {
      const { clientX, clientY } = event.touches[0]!;
      if (touch && !drag) {
        const [dx, dy] = [clientX - touch.x, clientY - touch.y];
        if (Math.hypot(dx, dy) < 3) return;
        const canGrow = panel.offsetHeight < Math.max(...detents.map((it) => detentHeight(it, panel))) - 1;
        const isForSheet = Math.abs(dy) > Math.abs(dx) && (dy > 0 || canGrow) && !isScrolled(touch.target, panel);
        if (isForSheet && event.cancelable) drag = startDrag(clientY, event.timeStamp);
        touch = null;
      }
      if (!drag) return;
      event.preventDefault();
      drag.move(clientY, event.timeStamp);
    },
    { passive: false },
  );
  const onTouchEnd = () => {
    drag?.end();
    drag = touch = null;
  };
  panel.addEventListener("touchend", onTouchEnd);
  panel.addEventListener("touchcancel", onTouchEnd);
}

function isScrolled(target: Element, panel: HTMLElement): boolean {
  for (let el: Element | null = target; el && el !== panel; el = el.parentElement) if (el.scrollTop > 0) return true;
  return false;
}

export function presentAlert(
  host: HTMLElement,
  title: Value<string>,
  options: AlertOptions,
  actions: (() => View[]) | undefined,
): void {
  present(host, options.isPresented, {
    className: "sui-alert",
    closesOnBackdrop: false,
    // an alert shrinks into place, and only fades when it closes
    ...springs(PromptSpring, { scale: 1.3, opacity: 0 }, { opacity: 0 }),
    fill: (panel, dismiss) =>
      fillPrompt(panel, dismiss, title, { ...options, titleVisibility: Visibility.Visible }, actions),
  });
}

export function presentConfirmationDialog(
  host: HTMLElement,
  title: Value<string>,
  options: ConfirmationDialogOptions,
  actions: (() => View[]) | undefined,
): void {
  present(host, options.isPresented, {
    className: "sui-confirmation",
    closesOnBackdrop: true,
    enter: enterPopover,
    leave: leavePopover,
    fill(panel, dismiss) {
      // a button in a list fills its row, but the popover points at its label
      const label = host.matches(".sui-row > .sui-button") ? host.querySelector<HTMLElement>(":scope > .sui-text, :scope > .sui-label") : null;
      return fillPrompt(anchorPopover(panel, label ?? host), dismiss, title, options, actions);
    },
  });
}

function fillPrompt(
  panel: HTMLElement,
  dismiss: () => void,
  title: Value<string>,
  options: ConfirmationDialogOptions,
  makeActions: (() => View[]) | undefined,
): () => void {
  const isTitleVisible = options.titleVisibility === Visibility.Visible;
  const heading = h("h2", "", { id: uniqueId(), hidden: !isTitleVisible });
  const text = h("div", "sui-prompt-text", { hidden: !isTitleVisible && options.message === undefined }, heading);
  bind(title, (value) => (heading.textContent = value));
  if (options.message !== undefined) {
    const message = h("p", "", { id: uniqueId() });
    panel.closest("dialog")!.setAttribute("aria-describedby", message.id);
    text.append(message);
    bind(options.message, (value) => (message.textContent = value));
  }

  const actions = h("div", "sui-prompt-actions");
  actions.addEventListener("click", (event) => {
    if ((event.target as Element).closest("button")) dismiss();
  });
  Scope.current!.provide(ButtonStyleKey, ButtonStyle.Automatic);
  const views = makeActions?.() ?? [];
  mountChildren(actions, views);

  if (views.length === 0) actions.append(h("button", "sui-button", { type: "button" }, "OK"));

  panel.append(text, actions);
  const dialog = panel.closest("dialog")!;
  if (dialog.classList.contains("sui-confirmation")) {
    const explicit = actions.querySelector<HTMLButtonElement>('[data-role="cancel"]');
    const cancel = explicit ?? h("button", "sui-button", { type: "button", "data-role": "cancel" }, "Cancel");
    const platform = environment(PlatformKey);
    effect(() => {
      if (platform() === "desktop") {
        if (!explicit) actions.append(cancel);
        if (dialog.open && document.activeElement === dialog) cancel.focus();
      } else {
        // Removing the focused control would leave keyboard events outside the modal.
        if (document.activeElement === cancel) dialog.focus();
        if (!explicit) cancel.remove();
      }
    });
  }
  dialog.setAttribute("role", "alertdialog");
  dialog.setAttribute("aria-labelledby", heading.id);
  // cancelling in another way also does what the cancel button does
  return () => (actions.querySelector<HTMLElement>('[data-role="cancel"]')?.click(), dismiss());
}
