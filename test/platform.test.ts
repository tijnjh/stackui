import { afterEach, describe, expect, it, vi } from "vitest";
import {
  App, Button, ButtonRole, Component, Form, NavigationStack, State, Stepper, Symbol, Tab, TabView, Text, TextField,
  type View,
} from "../src/index.ts";
import { detectPlatform, type Platform } from "../src/platform.ts";
import { Cell } from "../src/reactive.ts";

let unmount: (() => void) | undefined;
afterEach(() => {
  unmount?.();
  vi.unstubAllGlobals();
});

function mount(view: View, platform?: Platform) {
  unmount = App(view, { platform }).mount(document.body);
  return document.querySelector<HTMLElement>(".sui-app")!;
}

function resize(width: number) {
  vi.stubGlobal("innerWidth", width);
  window.dispatchEvent(new Event("resize"));
}

function press(target: Element, key: string, modifiers: KeyboardEventInit = {}) {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...modifiers }));
}

describe("platform", () => {
  const touch = { height: 834, coarse: true, fine: false, hover: false, anyFine: false, anyHover: false };
  const mouse = { height: 834, coarse: false, fine: true, hover: true, anyFine: true, anyHover: true };

  it("uses iPad tabs on a large touch tablet, including with a pen", () => {
    expect(detectPlatform({ ...touch, width: 1366 })).toBe("ipad");
    expect(detectPlatform({ ...touch, fine: true, anyFine: true, width: 1366 })).toBe("ipad");
    expect(detectPlatform({ ...mouse, ipad: true, width: 1194 })).toBe("ipad");
    expect(detectPlatform({ ...mouse, ipad: true, width: 560 })).toBe("mobile");
    expect(detectPlatform({ ...touch, width: 844, height: 390 })).toBe("mobile");
  });

  it("recognizes both Duo displays, Safari chrome and partial folds without changing other phones", () => {
    for (const [width, height] of [[466, 678], [678, 466], [951, 669], [669, 951],
      [382, 580], [382, 618], [594, 406], [951, 585], [669, 900]] as const) {
      expect(detectPlatform({ ...touch, width, height })).toBe("duo");
    }
    expect(detectPlatform({ ...touch, width: 820, folded: true })).toBe("duo");
    expect(detectPlatform({ ...touch, width: 430, screen: { width: 951, height: 669 } })).toBe("duo");
    expect(detectPlatform({ ...mouse, width: 951, height: 669 })).toBe("ipad");
    expect(detectPlatform({ ...touch, width: 390 })).toBe("mobile");
    expect(detectPlatform({ ...touch, width: 375, height: 667 })).toBe("mobile");
  });

  it("converts a local iPad tab bar to a sidebar without rebuilding the field or losing selection", () => {
    resize(800);
    const selection = new Cell(1);
    const root = mount(TabView({ selection }, Tab("A", { systemImage: Symbol.House, value: 0 }, () => Text("A")),
      Tab("B", { systemImage: Symbol.Gear, value: 1 }, () => NavigationStack(Form(TextField("Editor", { text: new Cell("Draft") })).navigationTitle("Edit")))), "ipad");
    const input = root.querySelector("input");
    const nav = root.querySelector("nav")!;
    const toggle = nav.querySelector("button")!;
    expect(nav.ariaLabel).toBe("Tabs");
    toggle.click();
    expect(nav.ariaLabel).toBe("Sidebar");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(root.querySelector(".sui-splitter")).toBeNull();
    expect(root.querySelector("input")).toBe(input);
    expect(root.querySelector(".sui-tab[aria-current]")?.textContent).toBe("B");
    press(toggle, "s", { ctrlKey: true, altKey: true, code: "KeyS" });
    expect(nav.ariaLabel).toBe("Tabs");
    expect(root.querySelector("input")?.value).toBe("Draft");
  });

  it("adapts a touch mount when a fold signal appears and goes away", () => {
    const queries = new Map<string, EventTarget & { matches: boolean }>();
    vi.stubGlobal("matchMedia", (query: string) => {
      const match = Object.assign(new EventTarget(), { matches: query === "(pointer: coarse)" });
      queries.set(query, match);
      return match;
    });
    resize(1100);
    const root = mount(TabView(Tab("A", { systemImage: Symbol.House }, () => Text("A"))));
    const tab = root.querySelector(".sui-tab");
    const folded = [...queries].find(([query]) => query.includes("device-posture"))![1];
    expect(root.dataset.platform).toBe("ipad");
    // a wide landscape iPad starts with its sidebar
    expect(root.querySelector("nav")?.ariaLabel).toBe("Sidebar");
    folded.matches = true;
    folded.dispatchEvent(new Event("change"));
    expect(root.dataset.platform).toBe("duo");
    expect(root.querySelector(".sui-sidebar-toggle")).toBeNull();
    folded.matches = false;
    folded.dispatchEvent(new Event("change"));
    expect(root.querySelector("nav")?.ariaLabel).toBe("Sidebar");
    expect(root.querySelector(".sui-tab")).toBe(tab);
  });

  it("steps through every layout by width in a pointer window", () => {
    for (const [width, platform] of [[465, "mobile"], [466, "duo"], [743, "duo"], [744, "ipad"],
      [1023, "ipad"], [1024, "desktop"]] as const) {
      expect(detectPlatform({ ...mouse, width })).toBe(platform);
      expect(detectPlatform({ ...mouse, width, height: 400 })).toBe(platform);
    }
  });

  it("uses the same widths on touch, but keeps phones in landscape mobile", () => {
    expect(detectPlatform({ ...touch, width: 465 })).toBe("mobile");
    expect(detectPlatform({ ...touch, width: 600 })).toBe("duo");
    expect(detectPlatform({ ...touch, width: 744 })).toBe("ipad");
    expect(detectPlatform({ ...touch, width: 667, height: 375 })).toBe("mobile");
    expect(detectPlatform({ ...touch, width: 956, height: 440 })).toBe("mobile");
  });

  it("requires both a pointer and hover on a wide hybrid device", () => {
    const hybrid = { ...touch, anyFine: true, anyHover: true };
    expect(detectPlatform({ ...hybrid, width: 1023 })).toBe("ipad");
    expect(detectPlatform({ ...hybrid, width: 1024 })).toBe("desktop");
    expect(detectPlatform({ ...hybrid, width: 1024, anyFine: false })).toBe("ipad");
  });

  it("reacts to device changes and removes media and resize listeners when unmounted", () => {
    const queries = new Map<string, EventTarget & { matches: boolean }>();
    vi.stubGlobal("matchMedia", (query: string) => {
      const match = Object.assign(new EventTarget(), { matches: false });
      queries.set(query, match);
      return match;
    });
    resize(1100);
    const root = mount(Text("Hello"));
    expect(root.dataset.platform).toBe("ipad");
    const fine = queries.get("(pointer: fine)")!;
    const hover = queries.get("(hover: hover)")!;
    fine.matches = hover.matches = true;
    hover.dispatchEvent(new Event("change"));
    expect(root.dataset.platform).toBe("desktop");
    hover.matches = false;
    hover.dispatchEvent(new Event("change"));
    expect(root.dataset.platform).toBe("ipad");
    const remove = vi.spyOn(hover, "removeEventListener");
    const stop = vi.spyOn(window, "removeEventListener");
    unmount!();
    expect(remove).toHaveBeenCalledWith("change", expect.any(Function));
    expect(stop).toHaveBeenCalledWith("resize", expect.any(Function));
    stop.mockRestore();
  });

  it("supports a fixed preview even as the viewport changes", () => {
    const root = mount(Text("Preview"), "mobile");
    resize(1280);
    expect(root.dataset.platform).toBe("mobile");
  });

  it("retains a non-routed tab, component, field and toolbar while crossing the boundary", () => {
    class Editor extends Component {
      @State accessor name = "";
      builds = 0;
      get body() {
        this.builds++;
        return NavigationStack(Form(TextField("Name", { text: this.$.name })).navigationTitle("Edit").toolbar(Button("Save", () => {})));
      }
    }
    const editor = new Editor();
    const selection = new Cell(1);
    resize(1024);
    const root = mount(TabView({ selection }, Tab("A", { systemImage: Symbol.House, value: 0 }, () => Text("A")), Tab("B", { systemImage: Symbol.Gear, value: 1 }, () => editor)));
    const input = root.querySelector("input")!;
    const button = root.querySelector(".sui-bar button");
    editor.name = "Draft";
    input.focus();
    expect(root.querySelector("nav")?.ariaLabel).toBe("Sidebar");
    resize(390);
    expect(root.querySelector(".sui-splitter")).toBeNull();
    expect(root.querySelector('[role="toolbar"]')).toBeNull();
    expect(root.querySelector(".sui-tab[aria-current]")?.textContent).toBe("B");
    resize(1200);
    expect(root.querySelector('[role="toolbar"]')?.ariaLabel).toBe("Edit");
    expect(root.querySelector(".sui-bar button")).toBe(button);
    expect(input.value).toBe("Draft");
    expect(document.activeElement).toBe(input);
    expect(editor.builds).toBe(1);
    expect(selection.value).toBe(1);
  });
});

describe("desktop keyboard", () => {
  it("keeps editing on Return and runs onSubmit once", () => {
    const submit = vi.fn();
    const input = mount(TextField("Name", { text: new Cell("") }).onSubmit(submit), "desktop").querySelector("input")!;
    input.focus();
    press(input, "Enter");
    expect(submit).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(input);
  });

  it("steps from either arrow and respects the range and disabled state", () => {
    const value = new Cell(2);
    const disabled = new Cell(false);
    const root = mount(Stepper("Value", { value, in: [1, 3] }).disabled(() => disabled.value), "desktop");
    const first = root.querySelector("button")!;
    press(first, "ArrowUp");
    press(first, "ArrowUp");
    expect(value.value).toBe(3);
    press(first, "ArrowDown");
    expect(value.value).toBe(2);
    disabled.value = true;
    press(first, "ArrowDown");
    expect(value.value).toBe(2);
  });

  it("moves focus, switches tabs, resizes the separator and leaves editing shortcuts alone", () => {
    const selection = new Cell(0);
    const root = mount(TabView({ selection }, Tab("First", { systemImage: Symbol.House, value: 0 }, () => TextField("Edit", { text: new Cell("") })),
      Tab("Second", { systemImage: Symbol.Gear, value: 1 }, () => Text("Settings"))), "desktop");
    const tabs = root.querySelectorAll("nav button");
    press(tabs[0]!, "ArrowDown");
    expect(document.activeElement).toBe(tabs[1]);
    press(root.querySelector("input")!, "2", { ctrlKey: true });
    expect(selection.value).toBe(0);
    press(tabs[1]!, "2", { metaKey: true });
    expect(selection.value).toBe(1);
    press(tabs[1]!, "1", { ctrlKey: true });
    expect(selection.value).toBe(0);
    const divider = root.querySelector(".sui-splitter")!;
    press(divider, "Home");
    expect(divider.getAttribute("aria-valuenow")).toBe("144");
    press(divider, "ArrowRight");
    expect(divider.getAttribute("aria-valuenow")).toBe("154");
    press(divider, "End");
    expect(divider.getAttribute("aria-valuenow")).toBe(divider.getAttribute("aria-valuemax"));
  });

  it("reuses explicit confirmation actions and calls Cancel exactly once", async ({ onTestFinished }) => {
    // jsdom has dialog elements but no modal top layer. The Playwright check exercises the native one.
    const prototype = HTMLDialogElement.prototype;
    const original = Object.getOwnPropertyDescriptors(prototype);
    prototype.showModal = function () { this.open = true; };
    prototype.close = function () { this.open = false; };
    onTestFinished(() => {
      for (const method of ["showModal", "close"] as const) {
        Reflect.deleteProperty(prototype, method);
        if (original[method]) Object.defineProperty(prototype, method, original[method]);
      }
    });
    const cancel = vi.fn();
    const remove = vi.fn();
    const shown = new Cell(true);
    const root = mount(Text("Origin").confirmationDialog("Delete?", { isPresented: shown }, () => [
      Button("Delete", { role: ButtonRole.Destructive }, remove),
      Button("Cancel", { role: ButtonRole.Cancel }, cancel),
    ]), "desktop");
    await Promise.resolve();
    const dialog = root.querySelector("dialog")!;
    expect(dialog.getAttribute("role")).toBe("alertdialog");
    expect(dialog.querySelectorAll("button")).toHaveLength(2);
    expect(document.activeElement).toBe(dialog.querySelector('[data-role="cancel"]'));
    press(document.activeElement!, ".", { metaKey: true });
    expect(shown.value).toBe(false);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });
});
