import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Alignment,
  Angle,
  Animation,
  App,
  Axis,
  type Binding,
  Button,
  ButtonRole,
  Capsule,
  Color,
  DatePicker,
  DatePickerComponents,
  ForEach,
  Image,
  List,
  PresentationDetent,
  ScrollView,
  Section,
  Symbol,
  Tab,
  TabView,
  Text,
  TextSelectability,
  Transition,
  VStack,
  type View,
} from "../src/index.ts";
import { Cell } from "../src/reactive.ts";

let unmount = () => {};
afterEach(() => unmount());

function show(view: View): HTMLElement {
  unmount = App(view).mount(document.body);
  return document.querySelector<HTMLElement>(".sui-screen-body")!;
}

// these take their arguments in more than one form, like the overloads of SwiftUI
describe("arguments", () => {
  it("gives a background a style, a shape or a view", () => {
    const layer = (view: View) => show(view).querySelector<HTMLElement>(".sui-background");
    expect(layer(Text("a").background(Color.Red))).toBeNull();
    unmount();

    const shaped = layer(Text("a").background(Color.Red, { in: Capsule() }))!;
    expect(shaped.style.clipPath).toContain("round 9999px");
    expect(shaped.style.background).toContain("--sui-red");
    unmount();

    const centered = layer(Text("a").background(Text("b")))!;
    expect([centered.textContent, centered.style.justifyContent]).toEqual(["b", "center"]);
    unmount();

    const aligned = layer(Text("a").background({ alignment: Alignment.TopLeading }, Text("b")))!;
    expect([aligned.textContent, aligned.style.justifyContent]).toEqual(["b", "flex-start"]);
  });

  it("aligns an overlay", () => {
    const layer = (view: View) => show(view).querySelector<HTMLElement>(".sui-overlay")!;
    expect(layer(Text("a").overlay(Text("b"))).style.alignItems).toBe("center");
    unmount();
    const aligned = layer(Text("a").overlay({ alignment: Alignment.TopTrailing }, [Text("b"), Text("c")]));
    expect([aligned.textContent, aligned.style.alignItems]).toEqual(["bc", "flex-end"]);
  });

  it("scrolls along the axis that comes first, with or without options", () => {
    const classes = (view: View) => show(view).querySelector(".sui-scroll, .sui-scroll-x")!.className;
    expect(classes(ScrollView(Text("a")))).toBe("sui-scroll sui-fill-x sui-fill-y");
    unmount();
    expect(classes(ScrollView({ showsIndicators: false }, Text("a")))).toContain("sui-scroll sui-no-indicators");
    unmount();
    expect(classes(ScrollView(Axis.Horizontal, Text("a")))).toBe("sui-scroll-x sui-fill-x");
    unmount();
    expect(classes(ScrollView(Axis.Horizontal, { showsIndicators: false }, Text("a")))).toContain("sui-scroll-x sui-no-indicators");
  });

  it("gives a section a header and a footer", () => {
    const root = show(
      List(Section(Text("a")), Section("B", Text("b")), Section({ header: () => "C", footer: "c" }, Text("c"))),
    );
    const texts = (selector: string) =>
      [...root.querySelectorAll(".sui-section")].map((section) => section.querySelector(selector)?.textContent);
    expect(texts(".sui-section-header")).toEqual([undefined, "B", "C"]);
    expect(texts(".sui-section-footer")).toEqual([undefined, undefined, "c"]);
    expect(texts(".sui-row")).toEqual(["a", "b", "c"]);
  });

  it("makes an image from a source or a symbol", () => {
    const image = show(Image("/a.png", { label: "A" })).querySelector("img")!;
    expect([image.getAttribute("src"), image.alt]).toEqual(["/a.png", "A"]);
    unmount();
    const root = show(Image({ systemName: () => Symbol.Star }));
    expect(root.querySelector(".sui-symbol svg")).not.toBeNull();
    expect(root.querySelector("img")).toBeNull();
  });

  it("gives a button a role", () => {
    const button = (view: View) => show(view).querySelector("button")!;
    let taps = 0;
    const destructive = button(Button("a", { role: ButtonRole.Destructive }, () => taps++));
    destructive.click();
    expect([destructive.dataset.role, taps]).toEqual(["destructive", 1]);
    unmount();
    const plain = button(Button("a", () => taps++));
    plain.click();
    expect([plain.dataset.role, taps]).toEqual([undefined, 2]);
  });

  it("combines transitions", () => {
    const transition = Transition.asymmetric({ insertion: Transition.Slide, removal: Transition.scale(0.5) });
    expect(transition.combined({ with: Transition.Opacity })).toEqual(
      new Transition({ insertion: { translate: "-100vw 0", opacity: 0 }, removal: { scale: 0.5, opacity: 0 } }),
    );
  });
});

describe("values", () => {
  it("has curves and springs with a duration", () => {
    expect(Animation.easeIn({ duration: 2 }).timing).toEqual({ ...Animation.EaseIn.timing, duration: 2 });
    expect(Animation.linear({ duration: 2 }).speed(4).timing).toEqual({ duration: 0.5, easing: "linear", delay: 0 });
    expect(Animation.Bouncy).toEqual(Animation.spring({ response: 0.5, dampingFraction: 0.7 }));
    expect(Animation.snappy({ duration: 1, extraBounce: 0.1 })).toEqual(Animation.spring({ duration: 1, bounce: 0.25 }));
    // like in Swift, without arguments it does not bounce, and with a response it does
    expect(Animation.spring()).toEqual(Animation.Smooth);
    expect(Animation.spring({ response: 1 })).toEqual(Animation.spring({ response: 1, dampingFraction: 0.825 }));
  });

  it("has colors with channels from 0 to 1, and angles", () => {
    expect(new Color({ red: 1, green: 0.5, blue: 0 }).css).toBe("rgb(100% 50% 0% / 1)");
    expect(new Color({ red: 0, green: 0, blue: 1, opacity: 0.5 }).css).toBe("rgb(0% 0% 100% / 0.5)");
    expect(Angle.radians(Math.PI).degrees).toBe(180);
    const el = show(Text("a").rotationEffect(Angle.degrees(45)).textSelection(TextSelectability.Enabled));
    expect(el.innerHTML).toContain("45deg");
    expect(el.innerHTML).toContain("user-select: text");
  });

  it("calls onChange with the old value first", () => {
    const count = new Cell(1);
    const log: number[][] = [];
    show(Text("a").onChange({ of: () => count.value }, (old, next) => log.push([old, next])));
    count.value = 2;
    expect(log).toEqual([[1, 2]]);
  });
});

describe("controls", () => {
  it("shows the date and the time, or one of them", () => {
    const selection = new Cell(new Date(2027, 0, 2, 3, 4));
    const input = (view: View) => show(view).querySelector("input")!;
    const { Date: date, HourAndMinute: time } = DatePickerComponents;

    const both = input(DatePicker("a", { selection }));
    expect([both.type, both.value]).toEqual(["datetime-local", "2027-01-02T03:04"]);
    unmount();

    const onlyDate = input(DatePicker("a", { selection, displayedComponents: date }));
    expect([onlyDate.type, onlyDate.value]).toEqual(["date", "2027-01-02"]);
    onlyDate.value = "2028-05-06";
    onlyDate.dispatchEvent(new Event("change"));
    expect(selection.value).toEqual(new Date(2028, 4, 6, 3, 4));
    unmount();

    const onlyTime = input(DatePicker("a", { selection, displayedComponents: [time] }));
    expect([onlyTime.type, onlyTime.value]).toEqual(["time", "03:04"]);
    onlyTime.value = "07:08";
    onlyTime.dispatchEvent(new Event("change"));
    expect(selection.value).toEqual(new Date(2028, 4, 6, 7, 8));
  });

  it("selects a tab by its value", () => {
    enum Page {
      Home = "home",
      Settings = "settings",
    }
    const selection = new Cell(Page.Settings);
    unmount = App(
      TabView(
        { selection },
        Tab("Home", { systemImage: Symbol.House, value: Page.Home }, () => Text("a")),
        Tab("Settings", { systemImage: Symbol.Gear, value: Page.Settings }, () => Text("b")),
      ),
    ).mount(document.body);
    const current = () => document.querySelector(".sui-tab[aria-current]")?.textContent;
    expect(current()).toBe("Settings");
    document.querySelector<HTMLElement>(".sui-tab")!.click();
    expect([current(), selection.value]).toEqual(["Home", Page.Home]);
    selection.value = Page.Settings;
    expect(current()).toBe("Settings");
  });

  it("finds the id of an item, or uses the one that you give", () => {
    const items = [{ id: 1, name: "a" }, { id: 2, name: "b" }];
    const binding: Binding<typeof items> = new Cell(items);
    const root = show(
      VStack(
        ForEach(items, (item) => Text(item.name)),
        ForEach(() => ["c", "d"], { id: (name) => name }, (name) => Text(name)),
        ForEach(binding, (item) => Text(() => item.value.name)),
        ForEach(binding, { id: "name" }, (item) => Text(() => item.value.name)),
      ),
    );
    expect(root.textContent).toBe("abcdabab");
  });

  it("gets the heights of a sheet from its content", async ({ onTestFinished }) => {
    const prototype = HTMLDialogElement.prototype;
    // jsdom does not have these
    const original = Object.getOwnPropertyDescriptors(prototype);
    Object.assign(prototype, { showModal: vi.fn(), close: vi.fn() });
    onTestFinished(() => {
      for (const method of ["showModal", "close"] as const) {
        Reflect.deleteProperty(prototype, method);
        if (original[method]) Object.defineProperty(prototype, method, original[method]);
      }
    });

    const handle = async (content: () => View) => {
      unmount = App(Text("a").sheet({ isPresented: new Cell(true) }, content)).mount(document.body);
      await Promise.resolve();
      const isPlain = document.querySelector(".sui-grabber")!.classList.contains("sui-grabber-plain");
      unmount();
      return isPlain;
    };
    expect(await handle(() => Text("b"))).toBe(true);
    expect(await handle(() => Text("b").presentationDetents([PresentationDetent.Medium, PresentationDetent.Large]))).toBe(false);

    expect(PresentationDetent.height(200).resolve(800, 700)).toBe(200);
    expect(PresentationDetent.height(900).resolve(800, 700)).toBe(700);
  });
});
