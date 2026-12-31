type Props = Record<string, string | number | boolean | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  attributes: Props = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== undefined && value !== false) el.setAttribute(name, value === true ? "" : String(value));
  }
  el.append(...children);
  return el;
}

/** Lengths are in points, and one point is one CSS pixel. */
export function px(length: number): string {
  return length === Infinity ? "none" : `${length}px`;
}

let ids = 0;

export function uniqueId(): string {
  return `sui-${++ids}`;
}
