import { h } from "./dom.ts";
import { ContentMode, SymbolVariant } from "./enums.ts";
import { LineLimitKey, SymbolVariantKey } from "./keys.ts";
import { type Value, bind, effect, environment, isReactive, resolve } from "./reactive.ts";
import { Symbol, createSymbol } from "./symbols.ts";
import { View, setFill } from "./view.ts";

type TextPart = Value<string | number> | TextView;

export class TextView extends View {
  protected override paintsOnBase = true;
  readonly parts: TextPart[];
  readonly tagValue: unknown;

  constructor(parts: TextPart[]) {
    super();
    this.parts = parts;
    this.tagValue = undefined;
  }

  /** The value that a `Picker` selects with this text. */
  tag(value: unknown): this {
    return this.with({ tagValue: value });
  }

  protected build(): HTMLElement {
    const el = h("span", "sui-text");
    bind(environment(LineLimitKey), (lines) => {
      el.classList.toggle("sui-line-limit", lines !== null);
      el.style.webkitLineClamp = lines === null ? "" : String(lines);
    });
    for (const part of this.parts) {
      if (part instanceof TextView) {
        const child = part.render();
        child.classList.add("sui-inline");
        el.append(child);
        continue;
      }
      const node = document.createTextNode("");
      el.append(node);
      bind(part, (value) => (node.data = String(value)));
    }
    return el;
  }
}

/** Pass more parts to mix styles: `Text("Hello ", Text("world").bold())`. */
export function Text(...parts: TextPart[]): TextView {
  return new TextView(parts);
}

class ImageView extends View {
  readonly source: Value<string | Blob>;
  readonly alt: string;
  readonly isResizable: boolean;
  readonly contentMode: ContentMode | null;

  constructor(source: Value<string | Blob>, alt: string) {
    super();
    this.source = source;
    this.alt = alt;
    this.isResizable = false;
    this.contentMode = null;
  }

  /** Let the image take the size of its frame. */
  resizable(): this {
    return this.with({ isResizable: true });
  }

  scaledToFit(): this {
    return this.with({ contentMode: ContentMode.Fit });
  }

  scaledToFill(): this {
    return this.with({ contentMode: ContentMode.Fill });
  }

  protected build(): HTMLElement {
    const el = h("img", "sui-image", { alt: this.alt, draggable: "false" });
    effect(() => {
      const source = resolve(this.source);
      if (typeof source === "string") {
        el.src = source;
        return;
      }
      const url = URL.createObjectURL(source);
      el.src = url;
      return () => URL.revokeObjectURL(url);
    });
    if (this.isResizable) {
      el.classList.add("sui-resizable");
      el.style.objectFit = this.contentMode ?? "fill";
      setFill(el, { x: true, y: true });
    }
    return el;
  }
}

class SymbolView extends View {
  readonly symbol: Value<Symbol>;

  constructor(symbol: Value<Symbol>) {
    super();
    this.symbol = symbol;
  }

  protected build(): HTMLElement {
    const el = h("span", "sui-symbol", { "aria-hidden": "true" });
    bind(this.symbol, (symbol) => el.replaceChildren(createSymbol(symbol)));
    bind(environment(SymbolVariantKey), (variant) =>
      el.classList.toggle("sui-symbol-fill", variant === SymbolVariant.Fill),
    );
    return el;
  }
}

/** An image from a URL or a file. Screen readers read the `label`, so leave it out for decoration. */
export function Image(source: Value<string | Blob>, options?: { label?: string }): ImageView;
/** An icon. It follows the font size and text color. */
export function Image(options: { systemName: Value<Symbol> }): View;
export function Image(
  first: Value<string | Blob> | { systemName: Value<Symbol> },
  { label = "" }: { label?: string } = {},
): View {
  if (typeof first === "object" && "systemName" in first) return new SymbolView(first.systemName);
  return new ImageView(first, label);
}

class LabelView extends View {
  protected override paintsOnBase = true;
  readonly title: Value<string>;
  readonly symbol: Value<Symbol>;

  constructor(title: Value<string>, symbol: Value<Symbol>) {
    super();
    this.title = title;
    this.symbol = symbol;
  }

  protected build(): HTMLElement {
    return h("span", "sui-label", {}, new SymbolView(this.symbol).render(), Text(this.title).render());
  }
}

/** A title with an icon. */
export function Label(title: Value<string>, { systemImage }: { systemImage: Value<Symbol> }): View {
  return new LabelView(title, systemImage);
}

/** Many views take either a text or a view as their label. */
export type LabelContent = Value<string> | View;

export function renderLabel(label: LabelContent): HTMLElement {
  if (label instanceof View) return label.render();
  if (typeof label === "string" || isReactive(label)) return Text(label).render();
  throw new TypeError("A label must be a text or a view");
}
