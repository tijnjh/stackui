import { Animation, SheetSpring, glide } from "./animation.ts";
import { h } from "./dom.ts";
import { type Binding, bind } from "./reactive.ts";
import { Symbol, createSymbol } from "./symbols.ts";

export interface SearchModel {
  text: Binding<string>;
  prompt: string;
  /** What `.onSubmit()` around the view does. */
  submit: (() => void) | null;
}

export interface SearchOptions {
  text: Binding<string>;
  prompt?: string;
}

/**
 * The search field of a screen. Above a tab bar it is below the title and scrolls away with it.
 * Without a tab bar it floats at the bottom. While someone searches, it replaces the navigation bar.
 */
export function renderSearch(
  { text, prompt, submit }: SearchModel,
  screen: HTMLElement,
  bar: HTMLElement,
  largeTitle: HTMLElement,
  isAtBottom: boolean,
): void {
  const input = h("input", "sui-input", { type: "search", placeholder: prompt, "aria-label": prompt, enterkeyhint: "search" });
  const clear = h("button", "sui-search-clear", { type: "button", "aria-label": "Clear text" }, createSymbol(Symbol.XMark));
  const field = h("div", "sui-search-field", {}, createSymbol(Symbol.Search), input, clear);
  const cancel = h("button", "sui-glass sui-search-cancel", { type: "button", "aria-label": "Cancel" }, createSymbol(Symbol.XMark));
  const el = h("div", "sui-search", { role: "search" }, field, cancel);
  screen.classList.add(isAtBottom ? "sui-search-bottom" : "sui-search-top");
  bar.classList.add("sui-has-search");
  if (isAtBottom) {
    field.classList.add("sui-glass");
    screen.append(el);
  } else {
    largeTitle.after(el);
  }

  bind(
    () => text.value,
    (value) => {
      if (input.value !== value) input.value = value;
      clear.hidden = value === "";
    },
  );
  input.addEventListener("input", () => (text.value = input.value));

  const setSearching = (isSearching: boolean) => {
    if (screen.classList.contains("sui-searching") === isSearching) return;
    const scroller = largeTitle.closest<HTMLElement>(".sui-scroll");
    const moving = [...(scroller?.children ?? [])].filter((child) => child !== largeTitle) as HTMLElement[];
    const tops = moving.map((child) => child.getBoundingClientRect().top);

    for (const target of [screen, bar]) target.classList.toggle("sui-searching", isSearching);
    if (scroller) scroller.scrollTop = 0;

    for (const [index, child] of moving.entries()) {
      const distance = tops[index]! - child.getBoundingClientRect().top;
      if (distance) glide(child, "translate", `0 ${distance}px`, "0 0", Animation.spring(SheetSpring));
    }
  };

  const stop = () => {
    text.value = "";
    input.blur();
    setSearching(false);
  };

  input.addEventListener("focus", () => setSearching(true));
  cancel.addEventListener("click", stop);
  clear.addEventListener("click", () => {
    text.value = "";
    input.focus();
  });
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") stop();
    if (event.key !== "Enter") return;
    // the results stay, only the keyboard closes
    submit?.();
    input.blur();
  });
}
