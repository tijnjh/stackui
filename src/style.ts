import { FontDesign, FontWeight, Material } from "./enums.ts";

/** Equivalent to SwiftUI's `Color`. The named colors adapt to light and dark mode. */
export class Color {
  static readonly Red = Color.#system("red");
  static readonly Orange = Color.#system("orange");
  static readonly Yellow = Color.#system("yellow");
  static readonly Green = Color.#system("green");
  static readonly Mint = Color.#system("mint");
  static readonly Teal = Color.#system("teal");
  static readonly Cyan = Color.#system("cyan");
  static readonly Blue = Color.#system("blue");
  static readonly Indigo = Color.#system("indigo");
  static readonly Purple = Color.#system("purple");
  static readonly Pink = Color.#system("pink");
  static readonly Brown = Color.#system("brown");
  static readonly Gray = Color.#system("gray");
  static readonly White = new Color("#fff");
  static readonly Black = new Color("#000");
  static readonly Clear = new Color("transparent");

  static readonly Primary = Color.#system("label");
  static readonly Secondary = Color.#system("label-2");
  static readonly Tertiary = Color.#system("label-3");
  static readonly Background = Color.#system("bg");
  static readonly SecondaryBackground = Color.#system("bg-2");
  static readonly GroupedBackground = Color.#system("grouped");
  static readonly Separator = Color.#system("separator");
  static readonly Fill = Color.#system("fill");
  static readonly Accent = Color.#system("tint");

  static #system(name: string): Color {
    return new Color(`var(--sui-${name})`);
  }

  readonly css: string;

  /** Any CSS color, or channels from 0 to 1. */
  constructor(color: string | { red: number; green: number; blue: number; opacity?: number }) {
    if (typeof color === "string") {
      this.css = color;
    } else {
      const { red, green, blue, opacity = 1 } = color;
      this.css = `rgb(${red * 100}% ${green * 100}% ${blue * 100}% / ${opacity})`;
    }
  }

  static hex(hex: string): Color {
    return new Color(hex.startsWith("#") ? hex : `#${hex}`);
  }

  static adaptive({ light, dark }: { light: Color; dark: Color }): Color {
    return new Color(`light-dark(${light.css}, ${dark.css})`);
  }

  opacity(opacity: number): Color {
    return new Color(`color-mix(in srgb, ${this.css} ${opacity * 100}%, transparent)`);
  }
}

/** Equivalent to SwiftUI's `Angle`. */
export class Angle {
  readonly degrees: number;

  constructor({ degrees }: { degrees: number }) {
    this.degrees = degrees;
  }

  static degrees(degrees: number): Angle {
    return new Angle({ degrees });
  }

  static radians(radians: number): Angle {
    return new Angle({ degrees: (radians * 180) / Math.PI });
  }
}

export enum UnitPoint {
  Top = "top",
  Bottom = "bottom",
  Leading = "left",
  Trailing = "right",
  TopLeading = "top left",
  TopTrailing = "top right",
  BottomLeading = "bottom left",
  BottomTrailing = "bottom right",
}

export class LinearGradient {
  readonly css: string;

  /** From one corner to the other. The direction of the line depends on the size of the view. */
  readonly corner: UnitPoint | null;

  /** The gradient starts opposite `endPoint`. */
  constructor({ colors, endPoint = UnitPoint.Bottom }: { colors: Color[]; endPoint?: UnitPoint }) {
    this.corner = endPoint.includes(" ") ? endPoint : null;
    // "to bottom right" in CSS gives the other two corners the same color, which SwiftUI does not do
    const direction = this.corner ? `var(--sui-diagonal, to ${endPoint})` : `to ${endPoint}`;
    this.css = `linear-gradient(${direction}, ${colors.map((color) => color.css).join(", ")})`;
  }
}

export type ShapeStyle = Color | LinearGradient | Material;

export function applyFill(el: HTMLElement, style: ShapeStyle): void {
  const isMaterial = typeof style === "string";
  el.style.background = isMaterial ? "" : style.css;
  if (isMaterial) el.dataset.material = style;
  else delete el.dataset.material;
  diagonals.get(el)?.disconnect();
  if (style instanceof LinearGradient && style.corner) followDiagonal(el, style.corner);
}

const diagonals = new WeakMap<HTMLElement, ResizeObserver>();

function followDiagonal(el: HTMLElement, corner: UnitPoint): void {
  if (typeof ResizeObserver === "undefined") return;
  const x = corner.includes("right") ? 1 : -1;
  const y = corner.includes("top") ? 1 : -1;
  const observer = new ResizeObserver(() => {
    const angle = Math.atan2(x * el.offsetWidth, y * el.offsetHeight);
    el.style.setProperty("--sui-diagonal", `${angle.toFixed(4)}rad`);
  });
  observer.observe(el);
  diagonals.set(el, observer);
}

const families: Record<FontDesign, string> = {
  [FontDesign.Default]: "var(--sui-font)",
  [FontDesign.Rounded]: 'ui-rounded, "SF Pro Rounded", var(--sui-font)',
  [FontDesign.Serif]: 'ui-serif, "New York", Georgia, serif',
  [FontDesign.Monospaced]: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
};

/** The line height of San Francisco without a text style. */
const systemLineHeight = 1.193;

interface FontValues {
  size: number;
  lineHeight: number;
  weight: number;
  family: string;
  /** what `.bold()` means in this style */
  boldWeight: number;
  italic: boolean;
  /** Does not follow the text size of the device, like a size in points in SwiftUI. */
  isFixed: boolean;
  /** The text style. macOS has its own sizes for these, in desktop.css. */
  style: string | null;
}

/** Equivalent to SwiftUI's `Font`. Sizes are in points at the default text size and scale with it. */
export class Font {
  // Use the static receiver directly. A downlevel class alias can be assigned after these initializers.
  static readonly LargeTitle = this.#named("large-title", 34, 41, FontWeight.Regular, FontWeight.Bold);
  static readonly Title = this.#named("title", 28, 34, FontWeight.Regular, FontWeight.Bold);
  static readonly Title2 = this.#named("title2", 22, 28, FontWeight.Regular, FontWeight.Bold);
  static readonly Title3 = this.#named("title3", 20, 25);
  static readonly Headline = this.#named("headline", 17, 22, FontWeight.Semibold);
  static readonly Body = this.#named("body", 17, 22);
  static readonly Callout = this.#named("callout", 16, 21);
  static readonly Subheadline = this.#named("subheadline", 15, 20);
  static readonly Footnote = this.#named("footnote", 13, 18);
  static readonly Caption = this.#named("caption", 12, 16);
  static readonly Caption2 = this.#named("caption2", 11, 13);

  readonly #values: FontValues;

  constructor(values: FontValues) {
    this.#values = values;
  }

  static #named(style: string, size: number, lineHeight: number, weight?: FontWeight, boldWeight?: FontWeight): Font {
    return this.#style(size, lineHeight, weight, boldWeight, style);
  }

  static #style(
    size: number,
    lineHeight: number,
    weight = FontWeight.Regular,
    boldWeight = FontWeight.Semibold,
    style: string | null = null,
  ): Font {
    return new this({ size, lineHeight, weight, boldWeight, family: families[FontDesign.Default], italic: false, isFixed: false, style });
  }

  static system({ size, weight, design }: { size: number; weight?: FontWeight; design?: FontDesign }): Font {
    const font = Font.#style(size, size * systemLineHeight, weight, FontWeight.Bold).#with({ isFixed: true });
    return design ? font.design(design) : font;
  }

  static custom(name: string, { size }: { size: number }): Font {
    return Font.#style(size, size * systemLineHeight).#with({ boldWeight: FontWeight.Bold, family: `"${name}", var(--sui-font)` });
  }

  weight(weight: FontWeight): Font {
    return this.#with({ weight });
  }

  bold(): Font {
    return this.#with({ weight: this.#values.boldWeight });
  }

  italic(): Font {
    return this.#with({ italic: true });
  }

  design(design: FontDesign): Font {
    return this.#with({ family: families[design] });
  }

  monospaced(): Font {
    return this.design(FontDesign.Monospaced);
  }

  /** `keepWeight` is for elements that have their own `.bold()` or `.fontWeight()`. */
  apply(el: HTMLElement, keepWeight: boolean): void {
    const { size, lineHeight, weight, boldWeight, family, italic, isFixed, style } = this.#values;
    const larger = style ? "--sui-larger-text" : "--sui-larger-custom-text, var(--sui-larger-text)";
    const fontSize = isFixed ? `${size / 16}rem` : `max(11px, ${size / 16}rem + var(${larger}))`;
    el.style.fontSize = style ? `var(--sui-${style}-size, ${fontSize})` : fontSize;
    el.style.lineHeight = style ? `var(--sui-${style}-leading, ${lineHeight / size})` : String(lineHeight / size);
    el.style.fontFamily = family;
    // the corrected letter spacing is only for the default font and its rounded design, which falls back to it
    const isFitted = family === families[FontDesign.Default] || family === families[FontDesign.Rounded];
    el.style.setProperty("--sui-fit", isFitted ? "1" : "0");
    // a semibold style of iOS is bold in macOS
    const weightOf = (value: number) => (style && value === FontWeight.Semibold ? `var(--sui-emphasis, ${value})` : String(value));
    el.style.setProperty("--sui-bold", weightOf(boldWeight));
    if (italic) el.style.fontStyle = "italic";
    if (!keepWeight) el.style.setProperty("--sui-weight", weightOf(weight));
  }

  #with(changes: Partial<FontValues>): Font {
    return new Font({ ...this.#values, ...changes });
  }
}
