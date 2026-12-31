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

  /** Any CSS color. */
  constructor(css: string) {
    this.css = css;
  }

  /** Channels from 0 to 255. */
  static rgb(red: number, green: number, blue: number): Color {
    return new Color(`rgb(${red} ${green} ${blue})`);
  }

  static hex(hex: string): Color {
    return new Color(hex.startsWith("#") ? hex : `#${hex}`);
  }

  static adaptive(light: Color, dark: Color): Color {
    return new Color(`light-dark(${light.css}, ${dark.css})`);
  }

  opacity(opacity: number): Color {
    return new Color(`color-mix(in srgb, ${this.css} ${opacity * 100}%, transparent)`);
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

  /** The gradient starts opposite `endPoint`. */
  constructor(colors: Color[], endPoint = UnitPoint.Bottom) {
    this.css = `linear-gradient(to ${endPoint}, ${colors.map((color) => color.css).join(", ")})`;
  }
}

export type ShapeStyle = Color | LinearGradient | Material;

export function applyFill(el: HTMLElement, style: ShapeStyle): void {
  const isMaterial = typeof style === "string";
  el.style.background = isMaterial ? "" : style.css;
  if (isMaterial) el.dataset.material = style;
  else delete el.dataset.material;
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
}

/** Equivalent to SwiftUI's `Font`. Sizes are in points at the default text size and scale with it. */
export class Font {
  // Use the static receiver directly. A downlevel class alias can be assigned after these initializers.
  static readonly LargeTitle = this.#style(34, 41, FontWeight.Regular, FontWeight.Bold);
  static readonly Title = this.#style(28, 34, FontWeight.Regular, FontWeight.Bold);
  static readonly Title2 = this.#style(22, 28, FontWeight.Regular, FontWeight.Bold);
  static readonly Title3 = this.#style(20, 25);
  static readonly Headline = this.#style(17, 22, FontWeight.Semibold);
  static readonly Body = this.#style(17, 22);
  static readonly Callout = this.#style(16, 21);
  static readonly Subheadline = this.#style(15, 20);
  static readonly Footnote = this.#style(13, 18);
  static readonly Caption = this.#style(12, 16);
  static readonly Caption2 = this.#style(11, 13);

  readonly #values: FontValues;

  constructor(values: FontValues) {
    this.#values = values;
  }

  static #style(
    size: number,
    lineHeight: number,
    weight = FontWeight.Regular,
    boldWeight = FontWeight.Semibold,
  ): Font {
    return new this({ size, lineHeight, weight, boldWeight, family: families[FontDesign.Default], italic: false, isFixed: false });
  }

  static system(size: number, options: { weight?: FontWeight; design?: FontDesign } = {}): Font {
    const font = Font.#style(size, size * systemLineHeight, options.weight, FontWeight.Bold).#with({ isFixed: true });
    return options.design ? font.design(options.design) : font;
  }

  static custom(name: string, size: number): Font {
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
    const { size, lineHeight, weight, boldWeight, family, italic, isFixed } = this.#values;
    el.style.fontSize = isFixed ? `${size / 16}rem` : `max(11px, ${size / 16}rem + var(--sui-larger-text))`;
    el.style.lineHeight = String(lineHeight / size);
    el.style.fontFamily = family;
    // the corrected letter spacing is only for the default font and its rounded design, which falls back to it
    const isFitted = family === families[FontDesign.Default] || family === families[FontDesign.Rounded];
    el.style.setProperty("--sui-fit", isFitted ? "1" : "0");
    el.style.setProperty("--sui-bold", String(boldWeight));
    if (italic) el.style.fontStyle = "italic";
    if (!keepWeight) el.style.setProperty("--sui-weight", String(weight));
  }

  #with(changes: Partial<FontValues>): Font {
    return new Font({ ...this.#values, ...changes });
  }
}
