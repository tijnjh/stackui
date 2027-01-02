import {
  Animation,
  AnimationKey,
  Transition,
  currentAnimation,
  insertAnimated,
  isLeaving,
  moveTransition,
  removeAnimated,
  setAnimationStyle,
  setTransition,
} from "./animation.ts";
import type { ViewModifier } from "./component.ts";
import { h, px } from "./dom.ts";
import {
  type AccessibilityTraits,
  Alignment,
  type ButtonBorderShape,
  type ButtonStyle,
  type ColorScheme,
  ContentMode,
  type ControlSize,
  Edge,
  type FontWeight,
  type KeyboardType,
  type ListStyle,
  type PickerStyle,
  type SubmitLabel,
  type SymbolVariant,
  type TextAlignment,
  type TextCase,
  type TextContentType,
  type TextFieldStyle,
  type TextSelectability,
  type TitleDisplayMode,
} from "./enums.ts";
import {
  AutocompleteKey,
  ButtonBorderShapeKey,
  ButtonStyleKey,
  ControlSizeKey,
  DisabledKey,
  KeptKey,
  KeyboardTypeKey,
  LabelsHiddenKey,
  LineLimitKey,
  ListStyleKey,
  PickerStyleKey,
  RefreshKey,
  ScreenKey,
  SheetKey,
  SubmitActionKey,
  SubmitLabelKey,
  SymbolVariantKey,
  TextFieldStyleKey,
} from "./keys.ts";
import { LazyRange, type LazyRow, type LazyViewport, firstEstimate, keep, placeBefore } from "./lazy.ts";
import {
  type AlertOptions,
  type ConfirmationDialogOptions,
  type PresentationDetent,
  type SheetOptions,
  presentAlert,
  presentConfirmationDialog,
  presentSheet,
} from "./presentation.ts";
import {
  type Binding,
  ComputedBinding,
  type EnvironmentKey,
  Scope,
  type Value,
  bind,
  effect,
  environment,
  isReactive,
  resolve,
  untracked,
} from "./reactive.ts";
import type { SearchOptions } from "./search.ts";
import { type Angle, type Color, type Font, type ShapeStyle, applyFill } from "./style.ts";
import { type SwipeActionsOptions, addSwipeActions, moveSwipeActions } from "./swipe.ts";

/** Everything that can be placed inside a container view. */
export type Child = View | DynamicContent | readonly Child[];

/** Inside the framework, content can also be replaced as a whole by a function that reads state. */
export type Content = Child | readonly Content[] | (() => Content) | null | undefined;

export interface Rendered {
  /** The outermost element so far. */
  el: HTMLElement;
  /** The element that the view itself made. */
  readonly base: HTMLElement;
  /** What has been painted on `el`. A modifier that paints below this needs a new element. */
  layer: number;
  /** Inherited properties that are set on `el`. The innermost modifier wins, as in SwiftUI. */
  keys: Set<string>;
}

enum Layer {
  Content,
  Background,
  Overlay,
  Clip,
  Effect,
  /** A native control, which has styles of its own. */
  Control,
}

interface Modifier {
  environment?(scope: Scope): void;
  apply?(view: Rendered): void;
}

export interface FrameOptions {
  width?: number;
  height?: number;
  minWidth?: number;
  maxWidth?: number;
  minHeight?: number;
  maxHeight?: number;
  alignment?: Alignment;
}

/**
 * The built-in views extend this class. Extend `Component` for your own views.
 * Subclasses here must not use `#private` members, because modifiers copy the view and a copy does not have them.
 */
export abstract class View {
  /** Whether modifiers may paint directly on the element from `build`. */
  protected paintsOnBase = false;
  private modifiers: readonly Modifier[] = [];

  protected abstract build(): HTMLElement;

  render(): HTMLElement {
    const scope = new Scope();
    return scope.run(() =>
      untracked(() => {
        // outer modifiers go first, so that inner ones override them
        for (const modifier of this.modifiers.toReversed()) modifier.environment?.(scope);

        const base = this.build();
        const view: Rendered = {
          el: base,
          base,
          layer: this.paintsOnBase ? Layer.Content : Layer.Control,
          keys: new Set(),
        };
        for (const modifier of this.modifiers) modifier.apply?.(view);
        return view.el;
      }),
    );
  }

  /** Views are immutable: each modifier returns a changed copy. */
  protected with(changes: object): this {
    return Object.assign(Object.create(Object.getPrototypeOf(this)), this, changes);
  }

  private modified(modifier: Modifier): this {
    return this.with({ modifiers: [...this.modifiers, modifier] });
  }

  private applying(apply: (view: Rendered) => void): this {
    return this.modified({ apply });
  }

  private painting(layer: Layer, paint: (el: HTMLElement) => void): this {
    return this.applying((view) => paint(paintable(view, layer)));
  }

  private inheriting<T>(key: string, value: Value<T>, apply: (el: HTMLElement, value: T, view: Rendered) => void): this {
    return this.applying((view) => {
      if (view.keys.has(key)) return;
      view.keys.add(key);
      const { el, keys } = view;
      bind(value, (next) => apply(el, next, { ...view, keys }));
    });
  }

  // Layout

  /** 16 points on all edges by default. */
  padding(length?: Value<number>): this;
  padding(edges: Edge | readonly Edge[], length?: Value<number>): this;
  padding(first: Value<number> | Edge | readonly Edge[] = 16, second: Value<number> = 16): this {
    const hasEdges = typeof first === "string" || Array.isArray(first);
    const edges = hasEdges ? [first as Edge | Edge[]].flat() : [Edge.All];
    const length = hasEdges ? second : (first as Value<number>);

    return this.applying((view) => {
      const el = wrap(view);
      bind(length, (value) => {
        for (const edge of edges) el.style.setProperty(paddingProperties[edge], px(value));
      });
    });
  }

  /** Use `Infinity` for `maxWidth` or `maxHeight` to take all available space. */
  frame(options: Value<FrameOptions>): this {
    return this.applying((view) => {
      const el = wrap(view);
      bind(options, (frame) => {
        const { style } = el;
        style.width = frame.width === undefined ? "" : px(frame.width);
        style.height = frame.height === undefined ? "" : px(frame.height);
        style.minWidth = frame.minWidth === undefined ? "" : px(frame.minWidth);
        style.minHeight = frame.minHeight === undefined ? "" : px(frame.minHeight);
        style.maxWidth = frame.maxWidth === undefined ? "" : px(frame.maxWidth);
        style.maxHeight = frame.maxHeight === undefined ? "" : px(frame.maxHeight);
        style.flexShrink = frame.width === undefined && frame.height === undefined ? "" : "0";
        align(el, frame.alignment ?? Alignment.Center);
        setFill(el, {
          x: frame.width !== undefined ? false : frame.maxWidth !== undefined ? true : undefined,
          y: frame.height !== undefined ? false : frame.maxHeight !== undefined ? true : undefined,
        });
      });
    });
  }

  /** Keep the ideal size, do not shrink or wrap. */
  fixedSize(): this {
    return this.applying((view) => {
      const el = wrap(view);
      el.classList.add("sui-fixed-size");
      setFill(el, { x: false, y: false });
    });
  }

  aspectRatio(ratio: Value<number>, { contentMode = ContentMode.Fit }: { contentMode?: ContentMode } = {}): this {
    return this.applying((view) => {
      const el = wrap(view);
      el.classList.add("sui-aspect");
      el.dataset.mode = contentMode === ContentMode.Fit ? "fit" : "fill";
      bind(ratio, (value) => (el.style.aspectRatio = String(value)));
    });
  }

  offset(offset: Value<{ x?: number; y?: number }>): this {
    return this.painting(Layer.Effect, (el) =>
      bind(offset, ({ x = 0, y = 0 }) => (el.style.translate = `${px(x)} ${px(y)}`)),
    );
  }

  zIndex(index: Value<number>): this {
    return this.applying(({ el }) => bind(index, (value) => (el.style.zIndex = String(value))));
  }

  // Appearance

  foregroundStyle(color: Value<Color>): this {
    return this.inheriting("color", color, (el, { css }) => {
      el.style.color = css;
      el.style.setProperty("--sui-foreground", css);
    });
  }

  /** The accent color of controls. */
  tint(color: Value<Color>): this {
    return this.inheriting("tint", color, (el, { css }) => {
      el.style.setProperty("--sui-tint", css);
      el.style.setProperty("--sui-chosen-tint", css);
      el.style.setProperty("--sui-tinted-fill", `color-mix(in srgb, ${css} 18%, transparent)`);
    });
  }

  /** A style fills the bounds of the view, or the shape `in` them. */
  background(style: Value<ShapeStyle>, options?: { in?: Shape }): this;
  background(content: View): this;
  background(options: { alignment?: Alignment }, content: View): this;
  background(
    first: Value<ShapeStyle> | View | { alignment?: Alignment },
    second: { in?: Shape } | View = {},
  ): this {
    if (first instanceof View) return this.background({}, first);
    if (second instanceof View) {
      const { alignment } = first as { alignment?: Alignment };
      return this.painting(Layer.Background, (el) => el.prepend(layerElement("sui-background", second, alignment)));
    }

    const { in: shape } = second;
    return this.painting(Layer.Background, (el) => {
      let target = el;
      if (shape) {
        target = h("div", "sui-layer sui-background");
        shape.clip(target);
        el.prepend(target);
      }
      bind(first as Value<ShapeStyle>, (style) => applyFill(target, style));
    });
  }

  overlay(content: Child): this;
  overlay(options: { alignment?: Alignment }, content: Child): this;
  overlay(...args: [content: Child] | [options: { alignment?: Alignment }, content: Child]): this {
    const [{ alignment }, content] = args.length === 2 ? args : [{ alignment: undefined }, args[0]];
    return this.painting(Layer.Overlay, (el) => el.append(layerElement("sui-overlay", content, alignment)));
  }

  /** The border is drawn inside the bounds and does not change the layout. */
  border(color: Value<Color>, { width = 1 }: { width?: number } = {}): this {
    return this.painting(Layer.Overlay, (el) => {
      el.style.outlineOffset = px(-width);
      bind(color, ({ css }) => (el.style.outline = `${width}px solid ${css}`));
    });
  }

  clipShape(shape: Shape): this {
    return this.painting(Layer.Clip, (el) => shape.clip(el));
  }

  cornerRadius(radius: Value<number>): this {
    return this.painting(Layer.Clip, (el) =>
      bind(radius, (value) => (el.style.clipPath = `inset(0 round ${px(value)})`)),
    );
  }

  shadow(options: Value<{ color?: Color; radius: number; x?: number; y?: number }>): this {
    return this.painting(Layer.Effect, (el) =>
      bind(options, ({ color, radius, x = 0, y = 0 }) => {
        el.style.filter = `drop-shadow(${px(x)} ${px(y)} ${px(radius)} ${color?.css ?? "rgb(0 0 0 / 0.33)"})`;
      }),
    );
  }

  opacity(opacity: Value<number>): this {
    return this.painting(Layer.Effect, (el) => bind(opacity, (value) => (el.style.opacity = String(value))));
  }

  blur(options: Value<{ radius: number }>): this {
    return this.painting(Layer.Effect, (el) =>
      bind(options, ({ radius }) => (el.style.filter = radius ? `blur(${px(radius)})` : "")),
    );
  }

  /** The view keeps its space in the layout. */
  hidden(isHidden: Value<boolean> = true): this {
    return this.painting(Layer.Effect, (el) =>
      bind(isHidden, (value) => (el.style.visibility = value ? "hidden" : "")),
    );
  }

  scaleEffect(scale: Value<number>): this {
    return this.painting(Layer.Effect, (el) => bind(scale, (value) => (el.style.scale = String(value))));
  }

  /** Clockwise. */
  rotationEffect(angle: Value<Angle>): this {
    return this.painting(Layer.Effect, (el) => bind(angle, ({ degrees }) => (el.style.rotate = `${degrees}deg`)));
  }

  preferredColorScheme(scheme: Value<ColorScheme | null>): this {
    return this.modified({
      apply() {
        const { style } = document.documentElement;
        bind(scheme, (value) => (style.colorScheme = value ?? ""));
        Scope.current?.onDispose(() => (style.colorScheme = ""));
      },
    });
  }

  // Text

  font(font: Value<Font>): this {
    return this.inheriting("font", font, (el, value, { keys }) => value.apply(el, keys.has("weight")));
  }

  fontWeight(weight: Value<FontWeight>): this {
    return this.inheriting("weight", weight, (el, value) => el.style.setProperty("--sui-weight", String(value)));
  }

  bold(isActive: Value<boolean> = true): this {
    return this.inheriting("weight", isActive, (el, value) => el.style.setProperty("--sui-weight", value ? "var(--sui-bold, 600)" : ""));
  }

  italic(isActive: Value<boolean> = true): this {
    return this.inheriting("italic", isActive, (el, value) => (el.style.fontStyle = value ? "italic" : ""));
  }

  underline(isActive: Value<boolean> = true): this {
    return this.inheriting("underline", isActive, (el, value) => el.classList.toggle("sui-underline", value));
  }

  strikethrough(isActive: Value<boolean> = true): this {
    return this.inheriting("strike", isActive, (el, value) => el.classList.toggle("sui-strikethrough", value));
  }

  kerning(points: Value<number>): this {
    return this.applying(({ el }) =>
      bind(points, (value) => el.style.setProperty("--sui-kerning", px(value))),
    );
  }

  multilineTextAlignment(alignment: Value<TextAlignment>): this {
    return this.inheriting("text-align", alignment, (el, value) => (el.style.textAlign = value));
  }

  textCase(textCase: Value<TextCase | null>): this {
    return this.inheriting("case", textCase, (el, value) => (el.style.textTransform = value ?? "none"));
  }

  monospacedDigit(): this {
    return this.inheriting("digits", true, (el) => (el.style.fontVariantNumeric = "tabular-nums"));
  }

  textSelection(selectability: Value<TextSelectability>): this {
    return this.inheriting("selection", selectability, (el, value) => (el.style.userSelect = value));
  }

  lineLimit(lines: Value<number | null>): this {
    return this.environment(LineLimitKey, lines);
  }

  symbolVariant(variant: Value<SymbolVariant>): this {
    return this.environment(SymbolVariantKey, variant);
  }

  // Controls

  buttonStyle(style: ButtonStyle): this {
    return this.environment(ButtonStyleKey, style);
  }

  buttonBorderShape(shape: ButtonBorderShape): this {
    return this.environment(ButtonBorderShapeKey, shape);
  }

  controlSize(size: ControlSize): this {
    return this.environment(ControlSizeKey, size);
  }

  textFieldStyle(style: TextFieldStyle): this {
    return this.environment(TextFieldStyleKey, style);
  }

  pickerStyle(style: PickerStyle): this {
    return this.environment(PickerStyleKey, style);
  }

  listStyle(style: ListStyle): this {
    return this.environment(ListStyleKey, style);
  }

  labelsHidden(): this {
    return this.environment(LabelsHiddenKey, true);
  }

  keyboardType(type: KeyboardType): this {
    return this.environment(KeyboardTypeKey, type);
  }

  textContentType(type: TextContentType): this {
    return this.environment(AutocompleteKey, type);
  }

  submitLabel(label: SubmitLabel): this {
    return this.environment(SubmitLabelKey, label);
  }

  /** Runs when the user presses return in a text field. */
  onSubmit(action: () => void): this {
    return this.environment(SubmitActionKey, action);
  }

  /**
   * Buttons that appear when someone swipes the row of a list. The first one is closest to the edge,
   * and also runs with a full swipe. Use it once for each edge.
   */
  swipeActions(options: SwipeActionsOptions, ...buttons: View[]): this;
  swipeActions(...buttons: View[]): this;
  swipeActions(first: SwipeActionsOptions | View, ...rest: View[]): this {
    const [options, buttons] = first instanceof View ? [{}, [first, ...rest]] : [first, rest];
    return this.applying(({ el }) => addSwipeActions(el, options, buttons));
  }

  /** Lets someone pull a list or scroll view down to refresh it. The spinner stays until the promise is done. */
  refreshable(action: () => Promise<unknown>): this {
    return this.environment(RefreshKey, action);
  }

  /** Adds a search field to the screen. Filter your content with the text. */
  searchable({ text, prompt = "Search" }: SearchOptions): this {
    return this.applying(() => {
      const screen = environment(ScreenKey);
      if (screen) screen.search.value = { text, prompt, submit: environment(SubmitActionKey) };
    });
  }

  /** Also disables everything inside this view. A child cannot enable itself again. */
  disabled(isDisabled: Value<boolean> = true): this {
    return this.modified({
      environment(scope) {
        const inherited = scope.lookup(DisabledKey) as (() => boolean) | undefined;
        scope.provide(DisabledKey, () => (inherited?.() ?? false) || resolve(isDisabled));
      },
    });
  }

  /** Two-way: follows the focus, and moves it when the binding changes. */
  focused(isFocused: Binding<boolean>): this {
    return this.applying(({ base }) => {
      const input = controlIn(base);
      input.addEventListener("focus", () => (isFocused.value = true));
      input.addEventListener("blur", () => (isFocused.value = false));
      effect(() => {
        const wanted = isFocused.value;
        // a new view is not in the document yet
        queueMicrotask(() => {
          if (wanted !== (document.activeElement === input)) wanted ? input.focus({ preventScroll: true }) : input.blur();
        });
      });
    });
  }

  // Events

  onTapGesture(action: () => void): this {
    return this.applying(({ el }) => {
      el.classList.add("sui-tappable");
      el.role ??= "button";
      el.tabIndex = 0;
      el.addEventListener("click", action);
      el.addEventListener("keydown", (event) => {
        if (event.target !== el || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        action();
      });
    });
  }

  onHover(action: (isHovering: boolean) => void): this {
    return this.applying(({ el }) => {
      el.addEventListener("pointerenter", () => action(true));
      el.addEventListener("pointerleave", () => action(false));
    });
  }

  onAppear(action: () => void): this {
    return this.applying(() => {
      const scope = Scope.current!;
      queueMicrotask(() => {
        if (!scope.disposed) scope.run(action);
      });
    });
  }

  onDisappear(action: () => void): this {
    return this.applying(() => Scope.current!.onDispose(action));
  }

  /** Async work that starts with the view. The signal aborts when the view goes away. */
  task(action: (signal: AbortSignal) => Promise<void>): this {
    return this.applying(() => {
      const controller = new AbortController();
      Scope.current!.onDispose(() => controller.abort());
      queueMicrotask(() => {
        if (controller.signal.aborted) return;
        action(controller.signal).catch((error: unknown) => {
          if (!controller.signal.aborted) throw error;
        });
      });
    });
  }

  onChange<T>({ of }: { of: Value<T> }, action: (oldValue: T, newValue: T) => void): this {
    return this.applying(() => {
      let previous = untracked(() => resolve(of));
      bind(of, (next) => {
        if (Object.is(next, previous)) return;
        const old = previous;
        previous = next;
        action(old, next);
      });
    });
  }

  // Animation

  /** Animate every change inside this view. */
  animation(animation: Animation): this {
    return this.modified({
      environment: (scope) => scope.provide(AnimationKey, animation),
      apply: ({ el }) => setAnimationStyle(el, animation),
    });
  }

  /** How this view appears and disappears in an animated change. */
  transition(transition: Transition): this {
    return this.applying(({ el }) => setTransition(el, transition));
  }

  // Navigation and presentation

  navigationTitle(title: Value<string>): this {
    return this.applying(() => {
      const screen = environment(ScreenKey);
      if (screen) bind(title, (value) => (screen.title.value = value));
    });
  }

  navigationBarTitleDisplayMode(mode: TitleDisplayMode): this {
    return this.applying(() => {
      const screen = environment(ScreenKey);
      if (screen) screen.displayMode.value = mode;
    });
  }

  /** Use `ToolbarItem` to choose a place. Other views go to the trailing side. */
  toolbar(...items: View[]): this {
    return this.applying(() => {
      const screen = environment(ScreenKey);
      if (screen) screen.toolbar.value = [...screen.toolbar.value, ...items];
    });
  }

  sheet(options: SheetOptions, content: () => View): this {
    return this.applying((view) => presentSheet(paintable(view, Layer.Effect), options, content));
  }

  /** The heights where a sheet can rest, for the content of the sheet. It opens at the first one. */
  presentationDetents(detents: readonly PresentationDetent[]): this {
    return this.applying(() => {
      const sheet = environment(SheetKey);
      if (sheet) sheet.detents = detents;
    });
  }

  /** `actions` are buttons. Each one also closes the alert. An alert without actions gets an OK button. */
  alert(title: Value<string>, options: AlertOptions, actions?: () => View[]): this {
    return this.applying((view) => presentAlert(paintable(view, Layer.Effect), title, options, actions));
  }

  /**
   * A popover that points at this view, so put it on the button that opens it.
   * It has no cancel button: a tap outside cancels, and runs the action with `ButtonRole.Cancel` if there is one.
   */
  confirmationDialog(title: Value<string>, options: ConfirmationDialogOptions, actions?: () => View[]): this {
    return this.applying((view) => presentConfirmationDialog(paintable(view, Layer.Effect), title, options, actions));
  }

  // Accessibility

  accessibilityLabel(label: Value<string>): this {
    return this.applying(({ base }) => bind(label, (value) => controlIn(base).setAttribute("aria-label", value)));
  }

  accessibilityHidden(isHidden: Value<boolean> = true): this {
    return this.applying(({ el }) => bind(isHidden, (value) => el.setAttribute("aria-hidden", String(value))));
  }

  accessibilityAddTraits(trait: AccessibilityTraits): this {
    return this.applying(({ base }) => base.setAttribute("role", trait));
  }

  /** Becomes `data-testid`. */
  accessibilityIdentifier(identifier: string): this {
    return this.applying(({ base }) => (controlIn(base).dataset.testid = identifier));
  }

  // Other

  environment<T>(key: EnvironmentKey<T>, value: T): this {
    return this.modified({ environment: (scope) => scope.provide(key, value) });
  }

  /** Apply your own `ViewModifier`. */
  modifier(modifier: ViewModifier): View {
    return modifier.body(this);
  }

  /** Direct access to the DOM, for what the framework does not cover. */
  element(configure: (el: HTMLElement) => void): this {
    return this.applying(({ base }) => configure(base));
  }
}

/** A shape can clip other views and paint backgrounds. */
export interface Shape {
  clip(el: HTMLElement): void;
}

const paddingProperties: Record<Edge, string> = {
  [Edge.Top]: "padding-top",
  [Edge.Bottom]: "padding-bottom",
  [Edge.Leading]: "padding-inline-start",
  [Edge.Trailing]: "padding-inline-end",
  [Edge.Horizontal]: "padding-inline",
  [Edge.Vertical]: "padding-block",
  [Edge.All]: "padding",
};

function wrap(view: Rendered): HTMLElement {
  const inner = view.el;
  const outer = h("div", "sui-box");
  outer.append(inner);
  moveTransition(inner, outer);
  moveSwipeActions(inner, outer);
  setFill(outer, {});

  view.el = outer;
  view.layer = Layer.Content;
  view.keys = new Set();
  return outer;
}

function paintable(view: Rendered, layer: Layer): HTMLElement {
  if (view.layer >= layer) wrap(view);
  view.layer = layer;
  return view.el;
}

function align(el: HTMLElement, alignment: Alignment): void {
  const [vertical = "", horizontal = ""] = alignment.split(" ");
  el.style.justifyContent = vertical;
  el.style.alignItems = horizontal;
}

function layerElement(className: string, content: Child, alignment = Alignment.Center): HTMLElement {
  const el = h("div", `sui-box sui-layer ${className}`);
  align(el, alignment);
  mountChild(content, { container: el });
  return el;
}

/** Labels wrap their input, so attributes have to go to the input. */
function controlIn(base: HTMLElement): HTMLElement {
  return base.querySelector<HTMLElement>("input, select, textarea") ?? base;
}

// Fill: whether a view takes all the space that its parent offers. A container fills when a child does.

export interface Fill {
  /** `undefined` follows the children. */
  x?: boolean | undefined;
  y?: boolean | undefined;
}

const fills = new WeakMap<Element, Fill>();

export function setFill(el: HTMLElement, fill: Fill): void {
  fills.set(el, fill);
  syncFill(el);
}

export function syncFill(el: Element): void {
  const fill = fills.get(el);
  if (!fill) return;

  const children = [...el.children];
  const some = (className: string) => children.some((child) => child.classList.contains(className));
  const x = fill.x ?? (some("sui-fill-x") || (el.classList.contains("sui-hstack") && some("sui-spacer")));
  const y = fill.y ?? (some("sui-fill-y") || (el.classList.contains("sui-vstack") && some("sui-spacer")));

  if (x === el.classList.contains("sui-fill-x") && y === el.classList.contains("sui-fill-y")) return;
  el.classList.toggle("sui-fill-x", x);
  el.classList.toggle("sui-fill-y", y);
  if (el.parentElement) syncFill(el.parentElement);
}

// Children

export interface Host {
  container: HTMLElement;
  /** Lists use this to put each child in a row. */
  wrapChild?: (el: HTMLElement) => HTMLElement;
  /** Lazy containers have this. A `ForEach` in it only makes the rows near the screen. */
  viewport?: LazyViewport | null;
}

/** Content that places a changing number of views in its parent. */
export abstract class DynamicContent {
  abstract mount(host: Host, before: Node | null): void;
}

export function mountChildren(el: HTMLElement, children: readonly Content[], options: Omit<Host, "container"> = {}): void {
  mountChild(children, { container: el, ...options });
  syncFill(el);
}

export function mountChild(child: Content, host: Host, before: Node | null = null): void {
  if (!child) return;

  if (child instanceof View) host.container.insertBefore(renderInto(host, child), before);
  else if (child instanceof DynamicContent) child.mount(host, before);
  else if (typeof child === "function") {
    const region = new Region(host, before);
    effect(() => region.replace(child));
  }
  else for (const item of child as readonly Content[]) mountChild(item, host, before);
}

function renderInto(host: Host, view: View): HTMLElement {
  const el = view.render();
  return host.wrapChild?.(el) ?? el;
}

/** A place between two markers, with content that can be replaced. */
class Region {
  readonly #host: Host;
  readonly #owner = Scope.current;
  readonly #start = new Comment();
  readonly #end = new Comment();
  #scope: Scope | null = null;

  constructor(host: Host, before: Node | null) {
    this.#host = host;
    host.container.insertBefore(this.#start, before);
    host.container.insertBefore(this.#end, before);
  }

  /** `content` can read state, the caller decides whether that is tracked. */
  replace(content: () => Content): void {
    const animation = this.#scope ? untracked(currentAnimation) : null;
    this.#scope?.dispose();
    this.#scope = new Scope(this.#owner);

    this.#scope.run(() => {
      const child = content();
      untracked(() => {
        for (const node of nodesBetween(this.#start, this.#end)) {
          if (node instanceof HTMLElement) removeAnimated(node, animation);
          else node.remove();
        }

        mountChild(child, this.#host, this.#end);
        syncFill(this.#host.container);

        for (const node of nodesBetween(this.#start, this.#end)) {
          if (node instanceof HTMLElement && !isLeaving(node)) insertAnimated(node, animation);
        }
      });
    });
  }
}

function nodesBetween(start: Node, end: Node): ChildNode[] {
  const nodes: ChildNode[] = [];
  for (let node = start.nextSibling; node && node !== end; node = node.nextSibling) nodes.push(node);
  return nodes;
}

interface Branch {
  readonly condition: Value<unknown>;
  readonly content: () => Child;
}

class IfContent extends DynamicContent {
  readonly #branches: readonly Branch[];

  constructor(branches: readonly Branch[]) {
    super();
    this.#branches = branches;
  }

  /** The last branch, so nothing can follow it. */
  else(content: () => Child): DynamicContent {
    return this.elseIf(true, content);
  }

  /** Use this for `else if`, as often as you need. */
  elseIf(condition: Value<unknown>, content: () => Child): IfContent {
    return new IfContent([...this.#branches, { condition, content }]);
  }

  mount(host: Host, before: Node | null): void {
    const region = new Region(host, before);
    let shown: { branch: Branch | undefined; content: Content } | undefined = keep(this, () => shown);
    let previous: Branch | undefined | null = null;

    // conditions after the first true one do not run, they can depend on the ones before them
    bind<Branch | undefined>(
      () => this.#branches.find(({ condition }) => resolve(condition)),
      (branch) => {
        if (branch === previous) return;
        previous = branch;
        region.replace(() => {
          if (!shown || shown.branch !== branch) shown = { branch, content: branch?.content() };
          return shown.content;
        });
      },
    );
  }
}

/** Shows the first branch with a true condition, and keeps its content until a different branch is the first. */
export function If(condition: Value<unknown>, content: () => Child): IfContent {
  return new IfContent([{ condition, content }]);
}

type Id<T> = keyof T | ((item: T) => unknown);

interface Row<T> extends LazyRow {
  readonly id: unknown;
  item: T;
  /** Has the state of the row, also while there is no element. */
  view: View | null;
  /** What the views inside `view` keep while there is no element. */
  kept: WeakMap<object, unknown> | null;
  scope: Scope | null;
}

class ForEachContent<T> extends DynamicContent {
  readonly #items: Value<readonly T[]>;
  readonly #id: (item: T) => unknown;
  readonly #content: (item: T, id: unknown) => View;
  readonly #keepsChanged: boolean;

  constructor(items: Value<readonly T[]>, id: Id<T>, content: (item: T, id: unknown) => View, keepsChanged: boolean) {
    super();
    this.#items = items;
    this.#id = typeof id === "function" ? id : (item) => item[id];
    this.#content = content;
    this.#keepsChanged = keepsChanged;
  }

  mount(host: Host, before: Node | null): void {
    const owner = Scope.current;
    const { container, viewport } = host;
    const end = new Comment();
    container.insertBefore(end, before);

    const show = (row: Row<T>) => {
      const scope = (row.scope = new Scope(owner));
      if (viewport) scope.provide(KeptKey, (row.kept ??= new WeakMap()));
      row.el = scope.run(() => renderInto(host, (row.view ??= this.#content(row.item, row.id))));
    };
    const hide = (row: Row<T>) => {
      row.scope?.dispose();
      row.scope = row.el = null;
    };
    let rows: Row<T>[] =
      keep(this, () => {
        rows.forEach(hide);
        return rows;
      }) ?? [];
    let mounted = false;

    const range = viewport && new LazyRange(container, end, viewport, { show, hide });

    bind(this.#items, (items) => {
      const animation = mounted ? currentAnimation() : null;
      mounted = true;
      const inserted: Row<T>[] = [];

      const replaceRows = () => {
        const previous = new Map(rows.map((row) => [row.id, row]));
        const next = new Map<unknown, Row<T>>();

        for (const item of items) {
          const id = this.#id(item);
          if (next.has(id)) throw new Error(`ForEach: the id ${String(id)} is used more than once`);

          const existing = previous.get(id);
          if (existing && (this.#keepsChanged || Object.is(existing.item, item))) {
            existing.item = item;
            next.set(id, existing);
            if (!range && !existing.el) show(existing);
            continue;
          }

          const { length = firstEstimate, measured = null } = existing ?? {};
          const row: Row<T> = { id, item, view: null, kept: null, el: null, scope: null, length, measured };
          next.set(id, row);
          if (!range || existing?.el) show(row);

          if (existing?.el) {
            existing.el.replaceWith(row.el!);
            viewport?.replaceAnchor(existing.el, row.el!);
          } else if (!existing) inserted.push(row);
        }

        const staying = [...next.keys()].filter((id) => previous.has(id));
        const isMoved = rows.filter(({ id }) => next.has(id)).some(({ id }, index) => id !== staying[index]);

        for (const row of rows) {
          const { id, el } = row;
          if (next.get(id) === row) continue;
          hide(row);
          if (el && !next.has(id)) removeAnimated(el, viewport?.isBeforeScreen(el) ? null : animation);
        }
        rows = [...next.values()];

        if (range) {
          if (isMoved) viewport.releaseAnchors();
          range.rows = rows;
          range.arrange();
          return;
        }
        placeBefore(container, rows.map(({ el }) => el!), end);
        syncFill(container);
      };

      if (viewport) viewport.update(replaceRows);
      else replaceRows();
      for (const { el } of inserted) if (el && !viewport?.isBeforeScreen(el)) insertAnimated(el, animation);
    });

    if (range) viewport.add(range);
  }
}

interface Identifiable {
  readonly id: unknown;
}

/**
 * One view per item. A view is made again when its item is replaced by a different object.
 * Items without an `id` of their own need `{ id }`, the name of a property or a function.
 */
export function ForEach<T extends Identifiable>(items: Value<readonly T[]>, content: (item: T) => View): DynamicContent;
export function ForEach<T>(
  items: Value<readonly T[]>,
  options: { id: Id<T> },
  content: (item: T) => View,
): DynamicContent;
/** Like `ForEach($items) { $item in ... }`: gives a binding to each item, and keeps its view when the item changes. */
export function ForEach<T extends Identifiable>(
  items: Binding<T[]>,
  content: (item: Binding<T>) => View,
): DynamicContent;
export function ForEach<T>(
  items: Binding<T[]>,
  options: { id: Id<T> },
  content: (item: Binding<T>) => View,
): DynamicContent;
export function ForEach<T>(
  items: Value<readonly T[]> | Binding<T[]>,
  ...args: [content: (item: never) => View] | [options: { id: Id<T> }, content: (item: never) => View]
): DynamicContent {
  const [{ id }, content] = args.length === 2 ? args : [{ id: "id" as keyof T }, args[0]];
  if (isReactive(items) || Array.isArray(items)) {
    return new ForEachContent(items as Value<readonly T[]>, id, content as (item: T) => View, false);
  }
  return forEachBinding(items as Binding<T[]>, id, content as (item: Binding<T>) => View);
}

function forEachBinding<T>(items: Binding<T[]>, id: Id<T>, content: (item: Binding<T>) => View): DynamicContent {
  const idOf = typeof id === "function" ? id : (item: T) => item[id];

  return new ForEachContent<T>(
    () => items.value,
    id,
    (initial, key) => {
      let last = initial;
      const item = new ComputedBinding<T>(
        // effects of a removed item can still run once
        () => (last = items.value.find((candidate) => idOf(candidate) === key) ?? last),
        (next) => (items.value = untracked(() => items.value).map((other) => (idOf(other) === key ? next : other))),
      );
      return content(item);
    },
    true,
  );
}

export function isOptions(value: unknown): value is object {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof View) &&
    !(value instanceof DynamicContent) &&
    !isReactive(value)
  );
}
