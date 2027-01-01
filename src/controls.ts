import { isDesktop } from "./platform.ts";
import { h, uniqueId } from "./dom.ts";
import {
  ButtonRole,
  DatePickerComponents,
  KeyboardType,
  PickerStyle,
  Axis,
} from "./enums.ts";
import {
  ActionRunnerKey,
  AutocompleteKey,
  ButtonBorderShapeKey,
  ButtonStyleKey,
  ControlSizeKey,
  DisabledKey,
  InListKey,
  KeyboardTypeKey,
  LabelsHiddenKey,
  PickerStyleKey,
  SubmitActionKey,
  SubmitLabelKey,
  TextFieldStyleKey,
} from "./keys.ts";
import { type Binding, type Value, bind, effect, environment, untracked } from "./reactive.ts";
import { makeScrubbable } from "./scrub.ts";
import { Color } from "./style.ts";
import { Symbol, createSymbol } from "./symbols.ts";
import { type LabelContent, type TextView, renderLabel } from "./text.ts";
import { View, setFill } from "./view.ts";

type Control = HTMLElement & { disabled: boolean };

function bindDisabled(...controls: Control[]): void {
  bind<boolean>(environment(DisabledKey), (isDisabled) => {
    for (const control of controls) control.disabled = isDisabled;
  });
}

/** A label on the leading side and a control on the trailing side. */
function field(label: LabelContent, control: HTMLElement, tag: "label" | "div" = "label"): HTMLElement {
  const title = renderLabel(label);
  title.classList.add("sui-field-label");
  const el = h(tag, "sui-field", {}, title, control);
  if (environment(LabelsHiddenKey)) el.classList.add("sui-labels-hidden");
  setFill(el, { x: !environment(LabelsHiddenKey), y: false });
  return el;
}

class ButtonView extends View {
  readonly label: LabelContent;
  readonly role: ButtonRole | null;
  readonly action: () => void;

  constructor(label: LabelContent, role: ButtonRole | null, action: () => void) {
    super();
    this.label = label;
    this.role = role;
    this.action = action;
  }

  protected build(): HTMLElement {
    const el = h("button", "sui-button", { type: "button" }, renderLabel(this.label));
    applyButtonStyle(el);
    if (this.role) el.dataset.role = this.role;
    bindDisabled(el);
    const run = environment(ActionRunnerKey);
    el.addEventListener("click", () => run(this.action));
    // a label that fills makes the button fill
    setFill(el, {});
    return el;
  }
}

export function applyButtonStyle(el: HTMLElement): void {
  el.dataset.style = environment(ButtonStyleKey);
  el.dataset.shape = environment(ButtonBorderShapeKey);
  el.dataset.size = environment(ControlSizeKey);
}

export function Button(label: LabelContent, action: () => void): View;
export function Button(label: LabelContent, options: { role?: ButtonRole }, action?: () => void): View;
export function Button(
  label: LabelContent,
  second: { role?: ButtonRole } | (() => void),
  action: () => void = () => {},
): View {
  if (typeof second === "function") return new ButtonView(label, null, second);
  return new ButtonView(label, second.role ?? null, action);
}

class ExternalLinkView extends View {
  readonly label: LabelContent;
  readonly url: string;

  constructor(label: LabelContent, url: string) {
    super();
    this.label = label;
    this.url = url;
  }

  protected build(): HTMLElement {
    const attributes = { href: this.url, target: "_blank", rel: "noreferrer" };
    const el = h("a", "sui-button", attributes, renderLabel(this.label));
    applyButtonStyle(el);
    setFill(el, {});
    return el;
  }
}

/** A link to another website. Use `NavigationLink` for pages of the app. */
export function Link(label: LabelContent, { destination }: { destination: string }): View {
  return new ExternalLinkView(label, destination);
}

class ToggleView extends View {
  readonly label: LabelContent;
  readonly isOn: Binding<boolean>;

  constructor(label: LabelContent, isOn: Binding<boolean>) {
    super();
    this.label = label;
    this.isOn = isOn;
  }

  protected build(): HTMLElement {
    // with the switch attribute, an iPhone draws its own switch, which you can drag and which gives a tap back
    const input = h("input", "sui-switch", { type: "checkbox", role: "switch", switch: true });
    effect(() => void (input.checked = this.isOn.value));
    input.addEventListener("change", () => (this.isOn.value = input.checked));
    bindDisabled(input);
    return field(this.label, input);
  }
}

export function Toggle(label: LabelContent, { isOn }: { isOn: Binding<boolean> }): View {
  return new ToggleView(label, isOn);
}

interface RangeOptions {
  /** The lowest and highest value. */
  in?: readonly [number, number];
  step?: number;
}

class SliderView extends View {
  readonly value: Binding<number>;
  readonly options: RangeOptions;

  constructor(value: Binding<number>, options: RangeOptions) {
    super();
    this.value = value;
    this.options = options;
  }

  protected build(): HTMLElement {
    const { in: [min, max] = [0, 1], step } = this.options;
    const el = h("input", "sui-slider", { type: "range", min, max, step: step ?? "any" });
    effect(() => {
      const { value } = this.value;
      el.value = String(value);
      el.style.setProperty("--sui-progress", String((value - min) / (max - min)));
    });
    el.addEventListener("input", () => (this.value.value = el.valueAsNumber));
    bindDisabled(el);
    setFill(el, { x: true, y: false });
    return el;
  }
}

/** The range is 0 to 1 by default. Give it a name with `.accessibilityLabel()`. */
export function Slider({ value, ...options }: { value: Binding<number> } & RangeOptions): View {
  return new SliderView(value, options);
}

/** Runs the action for a click, and again and again while the button is held. */
function repeatWhileHeld(button: HTMLButtonElement, action: () => void): void {
  let timer = 0;
  let hasRepeated = false;
  const stop = () => clearTimeout(timer);

  button.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    hasRepeated = false;
    stop();
    let delay = 250;
    const repeat = () => {
      if (button.disabled || !button.isConnected) return;
      hasRepeated = true;
      action();
      timer = window.setTimeout(repeat, delay);
      delay = Math.max(50, delay * 0.9);
    };
    timer = window.setTimeout(repeat, 500);
  });
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) button.addEventListener(type, stop);
  button.addEventListener("click", (event) => {
    // the release after repeating is not another step. a click by keyboard has no detail
    if (!hasRepeated || event.detail === 0) action();
    hasRepeated = false;
  });
}

class StepperView extends View {
  readonly label: LabelContent;
  readonly value: Binding<number>;
  readonly options: RangeOptions;

  constructor(label: LabelContent, value: Binding<number>, options: RangeOptions) {
    super();
    this.label = label;
    this.value = value;
    this.options = options;
  }

  protected build(): HTMLElement {
    const { in: [min, max] = [-Infinity, Infinity], step = 1 } = this.options;
    const isDisabled = environment(DisabledKey);

    const button = (name: string, symbol: Symbol, change: number, isAtEnd: (value: number) => boolean) => {
      const el = h("button", "", { type: "button", "aria-label": name }, createSymbol(symbol));
      const apply = () => (this.value.value = Math.min(max, Math.max(min, this.value.value + change)));
      repeatWhileHeld(el, apply);
      effect(() => void (el.disabled = isDisabled() || isAtEnd(this.value.value)));
      return el;
    };

    const control = h(
      "div",
      "sui-stepper",
      { role: "group" },
      button("Decrease", Symbol.Minus, -step, (value) => value <= min),
      button("Increase", Symbol.Plus, step, (value) => value >= max),
    );
    control.addEventListener("keydown", event => {
      if (!isDesktop(control) || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
      event.preventDefault();
      const buttons = control.querySelectorAll("button");
      const button = buttons[event.key === "ArrowUp" ? 1 : 0]!;
      button.click();
      if (button.disabled) buttons[event.key === "ArrowUp" ? 0 : 1]!.focus();
    });
    const el = field(this.label, control, "div");
    const title = el.firstElementChild!;
    title.id = uniqueId();
    control.setAttribute("aria-labelledby", title.id);
    return el;
  }
}

export function Stepper(label: LabelContent, { value, ...options }: { value: Binding<number> } & RangeOptions): View {
  return new StepperView(label, value, options);
}

class PickerView<T> extends View {
  readonly label: string;
  readonly selection: Binding<T>;
  readonly options: TextView[];

  constructor(label: string, selection: Binding<T>, options: TextView[]) {
    super();
    this.label = label;
    this.selection = selection;
    this.options = options;
  }

  protected build(): HTMLElement {
    return environment(PickerStyleKey) === PickerStyle.Segmented ? this.segmented() : this.menu();
  }

  private selectedIndex(): number {
    const { value } = this.selection;
    return this.options.findIndex((option) => Object.is(option.tagValue, value));
  }

  private select(index: number): void {
    this.selection.value = this.options[index]!.tagValue as T;
  }

  private menu(): HTMLElement {
    const select = h("select", "", { "aria-label": this.label });
    for (const option of this.options) select.append(h("option", "", {}, option.render().textContent ?? ""));
    effect(() => void (select.selectedIndex = this.selectedIndex()));
    select.addEventListener("change", () => this.select(select.selectedIndex));
    bindDisabled(select);

    const menu = h("div", "sui-menu", {}, select, createSymbol(Symbol.ChevronUpDown));
    if (environment(InListKey)) return field(this.label, menu);
    return menu;
  }

  private segmented(): HTMLElement {
    const el = h("div", "sui-segmented", { role: "radiogroup", "aria-label": this.label });
    const name = uniqueId();
    const inputs = this.options.map((option, index) => {
      const input = h("input", "", { type: "radio", name });
      input.addEventListener("change", () => this.select(index));
      el.append(h("label", "", {}, input, option.render()));
      return input;
    });
    el.style.setProperty("--sui-count", String(inputs.length));
    effect(() => {
      const selected = this.selectedIndex();
      inputs.forEach((input, index) => (input.checked = index === selected));
      el.style.setProperty("--sui-index", String(selected));
      el.classList.toggle("sui-no-selection", selected < 0);
    });
    bindDisabled(...inputs);
    makeScrubbable(el, [...el.querySelectorAll("label")], (index) => this.select(index));
    setFill(el, { x: true, y: false });
    return el;
  }
}

/** Give each option a value: `Text("Light").tag(Theme.Light)`. */
export function Picker<T>(
  label: string,
  { selection }: { selection: Binding<T> },
  ...options: (TextView | TextView[])[]
): View {
  return new PickerView(label, selection, options.flat());
}

class DatePickerView extends View {
  readonly label: LabelContent;
  readonly selection: Binding<Date>;
  readonly components: readonly DatePickerComponents[];

  constructor(label: LabelContent, selection: Binding<Date>, components: readonly DatePickerComponents[]) {
    super();
    this.label = label;
    this.selection = selection;
    this.components = components;
  }

  protected build(): HTMLElement {
    const hasDate = this.components.includes(DatePickerComponents.Date);
    const hasTime = this.components.includes(DatePickerComponents.HourAndMinute);
    const type = hasDate && hasTime ? "datetime-local" : hasTime ? "time" : "date";
    const input = h("input", "sui-date", { type });
    effect(() => {
      const { value } = this.selection;
      // the inputs use local time without a time zone
      const local = new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString();
      input.value = local.slice(type === "time" ? 11 : 0, type === "date" ? 10 : 16);
    });
    input.addEventListener("change", () => {
      if (!input.value) return;
      const next = new Date(untracked(() => this.selection.value));
      const [date, time] = type === "time" ? [undefined, input.value] : input.value.split("T");
      if (date) {
        const [year, month, day] = date.split("-").map(Number);
        next.setFullYear(year!, month! - 1, day);
      }
      if (time) {
        const [hours, minutes] = time.split(":").map(Number);
        next.setHours(hours!, minutes, 0, 0);
      }
      this.selection.value = next;
    });
    bindDisabled(input);
    return field(this.label, input);
  }
}

interface DatePickerOptions {
  selection: Binding<Date>;
  /** Both the date and the time by default. */
  displayedComponents?: DatePickerComponents | readonly DatePickerComponents[];
}

export function DatePicker(
  label: LabelContent,
  { selection, displayedComponents = [DatePickerComponents.HourAndMinute, DatePickerComponents.Date] }: DatePickerOptions,
): View {
  return new DatePickerView(label, selection, [displayedComponents].flat());
}

/** A color input only takes `#rrggbb`. */
function toHex(color: Color): string {
  const probe = h("i");
  // the browser works out variables and dark mode, and returns "color(srgb 1 0.5 0)"
  probe.style.color = `color-mix(in srgb, ${color.css} 100%, #000)`;
  (document.querySelector(".sui-app") ?? document.body).append(probe);
  const channels = getComputedStyle(probe).color.match(/[\d.]+(e-\d+)?/g) ?? [];
  probe.remove();
  const bytes = channels.slice(0, 3).map((channel) => Math.round(Math.min(1, Number(channel)) * 255));
  return `#${bytes.map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

class ColorPickerView extends View {
  readonly label: LabelContent;
  readonly selection: Binding<Color>;

  constructor(label: LabelContent, selection: Binding<Color>) {
    super();
    this.label = label;
    this.selection = selection;
  }

  protected build(): HTMLElement {
    const input = h("input", "sui-color", { type: "color" });
    effect(() => void (input.value = toHex(this.selection.value)));
    input.addEventListener("input", () => (this.selection.value = new Color(input.value)));
    bindDisabled(input);
    return field(this.label, input);
  }
}

/** Opens the color picker of the device. The color has no opacity. */
export function ColorPicker(label: LabelContent, { selection }: { selection: Binding<Color> }): View {
  return new ColorPickerView(label, selection);
}

class TextInputView extends View {
  readonly placeholder: string;
  readonly text: Binding<string>;
  readonly kind: "line" | "secure" | "editor";
  readonly axis: Axis;

  constructor(placeholder: string, text: Binding<string>, kind: "line" | "secure" | "editor", axis = Axis.Horizontal) {
    super();
    this.placeholder = placeholder;
    this.text = text;
    this.kind = kind;
    this.axis = axis;
  }

  protected build(): HTMLElement {
    const isMultiline = this.kind === "editor" || this.axis === Axis.Vertical;
    const attributes = { placeholder: this.placeholder, "aria-label": this.placeholder || undefined };
    const el = isMultiline
      ? h("textarea", "sui-input", { ...attributes, rows: 1 })
      : h("input", "sui-input", { ...attributes, type: this.inputType() });

    const keyboard = environment(KeyboardTypeKey);
    if (keyboard !== KeyboardType.Default) el.inputMode = keyboard;
    const autocomplete = environment(AutocompleteKey);
    if (autocomplete) el.setAttribute("autocomplete", autocomplete);
    const submitLabel = environment(SubmitLabelKey);
    if (submitLabel) el.enterKeyHint = submitLabel;
    el.dataset.style = environment(TextFieldStyleKey);
    if (this.kind === "editor") el.classList.add("sui-editor");

    effect(() => {
      const { value } = this.text;
      // an assignment moves the caret to the end
      if (el.value !== value) el.value = value;
    });
    el.addEventListener("input", () => (this.text.value = el.value));

    const submit = environment(SubmitActionKey);
    if (!isMultiline) {
      el.addEventListener("keydown", (event) => {
        const { key, isComposing } = event as KeyboardEvent;
        if (key !== "Enter" || isComposing) return;
        // On mobile Return closes the keyboard. On desktop keep focus and avoid double submission in a sheet.
        submit?.();
        if (isDesktop(el)) {
          if (submit) event.preventDefault();
        } else el.blur();
      });
    }

    bindDisabled(el);
    setFill(el, { x: true, y: this.kind === "editor" });
    return el;
  }

  private inputType(): string {
    if (this.kind === "secure") return "password";
    const keyboard = environment(KeyboardTypeKey);
    const hasInputType = [KeyboardType.EmailAddress, KeyboardType.URL, KeyboardType.PhonePad].includes(keyboard);
    return hasInputType ? keyboard : "text";
  }
}

/** A vertical axis lets the field grow with its text. */
export function TextField(placeholder: string, { text, axis }: { text: Binding<string>; axis?: Axis }): View {
  return new TextInputView(placeholder, text, "line", axis);
}

export function SecureField(placeholder: string, { text }: { text: Binding<string> }): View {
  return new TextInputView(placeholder, text, "secure");
}

export function TextEditor({ text }: { text: Binding<string> }): View {
  return new TextInputView("", text, "editor");
}

export function createSpinner(): HTMLElement {
  const spokes = Array.from({ length: 8 }, (_, index) => {
    const spoke = h("i");
    spoke.style.rotate = `${index * 45}deg`;
    spoke.style.animationDelay = `${index * 0.1 - 0.8}s`;
    return spoke;
  });
  return h("div", "sui-spinner", { role: "progressbar", "aria-label": "Loading" }, ...spokes);
}

class ProgressViewView extends View {
  readonly value: Value<number> | null;
  readonly total: number;

  constructor(value: Value<number> | null, total: number) {
    super();
    this.value = value;
    this.total = total;
  }

  protected build(): HTMLElement {
    if (this.value === null) return createSpinner();

    const bar = h("div");
    const el = h("div", "sui-progress", { role: "progressbar", "aria-valuemin": 0, "aria-valuemax": this.total }, bar);
    bind(this.value, (value) => {
      const fraction = Math.min(1, Math.max(0, value / this.total));
      bar.style.width = `${fraction * 100}%`;
      el.setAttribute("aria-valuenow", String(value));
    });
    setFill(el, { x: true, y: false });
    return el;
  }
}

/** A spinner, or a bar when there is a value. */
export function ProgressView({ value = null, total = 1 }: { value?: Value<number> | null; total?: number } = {}): View {
  return new ProgressViewView(value, total);
}
