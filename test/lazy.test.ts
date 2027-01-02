import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  App, Button, type Child, Component, ForEach, If, LazyVStack, List, Observable, ScrollView, Section, State, Text,
  TextField, VStack,
} from "../src/index.ts";
import { type LazyRow, absorb, averageLength, rowsBetween } from "../src/lazy.ts";

describe("the lengths of rows", () => {
  const row = (length: number, measured: number | null = null, el: HTMLElement | null = null): LazyRow => ({ el, length, measured });

  it("tell which rows are between two positions", () => {
    const rows = [row(10), row(20), row(30), row(40)];
    expect(rowsBetween(rows, 0, 100, 0)).toEqual([0, 4]);
    expect(rowsBetween(rows, 10, 30, 0)).toEqual([1, 2]);
    expect(rowsBetween(rows, 9, 31, 0)).toEqual([0, 3]);
    // the second row is from 15 to 35
    expect(rowsBetween(rows, 11, 16, 5)).toEqual([1, 2]);
    expect(rowsBetween(rows, 11, 15, 5)).toEqual([1, 1]);
    expect(rowsBetween(rows, -50, 0, 0)).toEqual([0, 0]);
    expect(rowsBetween(rows, 100, 200, 0)).toEqual([4, 4]);
    expect(rowsBetween([], 0, 100, 0)).toEqual([0, 0]);
  });

  it("give an average of what was on the screen", () => {
    expect(averageLength([row(44), row(44)])).toBeNull();
    expect(averageLength([row(44), row(10, 10), row(30, 30), row(0, 0)])).toBe(20);
  });

  it("take a change out of the rows that are away", () => {
    const rows = [row(30), row(100, 100, document.body), row(10), row(50)];
    expect(absorb(rows, 3, 20)).toBe(0);
    expect(rows.map(({ length }) => length)).toEqual([15, 100, 5, 50]);
    expect(absorb(rows, 3, -20)).toBe(0);
    expect(rows.map(({ length }) => length)).toEqual([30, 100, 10, 50]);
    expect(absorb(rows, 3, 65)).toBe(25);
    expect(rows.map(({ length }) => length)).toEqual([0, 100, 0, 50]);
    expect(absorb(rows, 0, 7)).toBe(7);
  });
});

/** jsdom has no layout. This one puts each view with a `data-height` and each gap below the previous one. */
const screenHeight = 500;
let resize: () => void;
let writes = 0;

function installLayout(): void {
  const observers = new Set<() => void>();
  resize = () => [...observers].forEach((notify) => notify());
  vi.stubGlobal(
    "ResizeObserver",
    class {
      readonly notify: () => void;
      constructor(callback: () => void) {
        this.notify = callback;
      }
      observe() {
        observers.add(this.notify);
      }
      disconnect() {
        observers.delete(this.notify);
      }
    },
  );

  const scrollerOf = (el: Element) => el.closest(".sui-scroll");
  const heightOf = (el: Element): number => {
    const own = el instanceof HTMLElement ? (el.dataset.height ?? (el.matches(".sui-lazy-gap") ? parseFloat(el.style.height) : null)) : 0;
    return own === null ? [...el.children].reduce((sum, child) => sum + heightOf(child), 0) : Number(own);
  };
  const topOf = (el: Element): number => {
    if (el === scrollerOf(el)) return 0;
    let top = el.parentElement === scrollerOf(el) ? -el.parentElement!.scrollTop : topOf(el.parentElement!);
    for (let other = el.previousElementSibling; other; other = other.previousElementSibling) top += heightOf(other);
    return top;
  };
  const isLaidOut = (el: Element) => el.isConnected && scrollerOf(el) !== null;
  const { prototype } = HTMLElement;
  vi.spyOn(prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (!isLaidOut(this)) return new DOMRect(0, 0, 0, 0);
    return new DOMRect(0, topOf(this), 300, this === scrollerOf(this) ? screenHeight : heightOf(this));
  });
  vi.spyOn(prototype, "getClientRects").mockImplementation(function (this: HTMLElement) {
    return (isLaidOut(this) ? [this.getBoundingClientRect()] : []) as unknown as DOMRectList;
  });
  const isScroller = (el: Element) => isLaidOut(el) && el === scrollerOf(el);
  vi.spyOn(prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
    return isScroller(this) ? screenHeight : 0;
  });
  vi.spyOn(prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
    return this.getBoundingClientRect().height;
  });
  vi.spyOn(prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
    return heightOf(this);
  });
  const offsets = new WeakMap<Element, number>();
  vi.spyOn(prototype, "scrollTop", "get").mockImplementation(function (this: HTMLElement) {
    // shorter content moves its end into view
    return Math.max(0, Math.min(offsets.get(this) ?? 0, heightOf(this) - screenHeight));
  });
  vi.spyOn(prototype, "scrollTop", "set").mockImplementation(function (this: HTMLElement, offset: number) {
    writes++;
    offsets.set(this, offset);
  });
}

interface Item {
  id: number;
  height: number;
}

const items = (count: number, height = 50, from = 0): Item[] =>
  Array.from({ length: count }, (_, index) => ({ id: from + index, height }));

class Model extends Observable {
  @State accessor items: Item[] = [];
  readonly log: string[] = [];
}

class Counter extends Component {
  @State accessor count = 0;

  constructor(readonly name: string) {
    super();
  }

  get body() {
    return Button(() => `${this.name}${this.count}`, () => this.count++);
  }
}

class Row extends Component {
  @State accessor isOpen = false;
  @State accessor note = "";

  constructor(readonly model: Model, readonly item: Item) {
    super();
  }

  get body() {
    return VStack(
      Text(`#${this.item.id}`),
      Button("open", () => (this.isOpen = !this.isOpen)),
      new Counter("a"),
      If(() => this.isOpen, () => new Counter("b")),
      ForEach([1, 2], { id: (id) => id }, (id) => new Counter(`c${id}-`)),
      TextField("note", { text: this.$.note }),
    )
      .onAppear(() => this.model.log.push(`+${this.item.id}`))
      .onDisappear(() => this.model.log.push(`-${this.item.id}`));
  }
}

let unmount = () => {};
let model: Model;
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const scroller = () => document.querySelector<HTMLElement>(".sui-scroll")!;
const ids = () => all("[data-id]").map((el) => Number(el.dataset.id));
const find = (id: number) => document.querySelector<HTMLElement>(`[data-id="${id}"]`);
const top = (id: number) => find(id)!.getBoundingClientRect().top;
const button = (id: number, text: string) => [...find(id)!.querySelectorAll("button")].find((el) => el.textContent!.startsWith(text))!;

const sized = (el: HTMLElement, { id, height }: Item) => Object.assign(el.dataset, { id, height });
const rows = () =>
  ForEach(
    () => model.items,
    (item) => VStack(new Row(model, item)).element((el) => sized(el, item)),
  );

async function show(view: Child): Promise<void> {
  unmount = App(VStack(view)).mount(document.body);
  // like a browser, after the views are in the document
  await Promise.resolve();
}

/** Like a finger that moves the content. `rest` is the end of the scroll. */
function scrollTo(offset: number): void {
  scroller().scrollTop = offset;
  scroller().dispatchEvent(new Event("scroll"));
}

const rest = () => scroller().dispatchEvent(new Event("scrollend"));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame"] });
  model = new Model();
  model.items = items(1000);
});

afterEach(() => {
  unmount();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a lazy container", () => {
  it("keeps the state of every branch of an If while a row is away", async () => {
    class Step extends Observable {
      @State accessor now = 0;
    }
    const step = new Step();
    model.items = items(1000);
    installLayout();
    await show(
      List(
        ForEach(
          () => model.items,
          (item) =>
            VStack(
              If(() => step.now === 0, () => new Counter("a"))
                .elseIf(() => step.now === 1, () => new Counter("b"))
                .elseIf(() => step.now === 2, () => new Counter("c"))
                .else(() => new Counter("d")),
            ).element((el) => sized(el, item)),
        ),
      ),
    );

    for (const [now, name] of ["a", "b", "c", "d"].entries()) {
      step.now = now;
      button(0, name).click();
      expect(find(0)!.textContent).toBe(`${name}1`);
      scrollTo(20_000);
      rest();
      expect(find(0)).toBeNull();
      scrollTo(0);
      rest();
      expect(find(0)!.textContent).toBe(`${name}1`);
    }

    // a branch that changed while the row was away is made again
    scrollTo(20_000);
    rest();
    step.now = 1;
    scrollTo(0);
    rest();
    expect(find(0)!.textContent).toBe("b0");
  });

  it("makes all rows when there is no layout", async () => {
    await show(List(rows()));
    expect(ids()).toHaveLength(1000);
  });

  it("only makes the rows near the screen", async () => {
    installLayout();
    await show(List(rows()));
    // one screen, and one more below it
    expect(ids()).toEqual(items(20).map(({ id }) => id));
    expect(scroller().scrollHeight).toBe(50_000);

    scrollTo(20_000);
    expect(ids()).toEqual(items(30, 50, 390).map(({ id }) => id));
    expect(top(400)).toBe(0);
    expect(scroller().scrollHeight).toBe(50_000);
    expect(all(".sui-lazy-gap")).toHaveLength(2);
  });

  it("can be a stack in a scroll view, but a VStack makes everything", async () => {
    installLayout();
    await show(ScrollView(VStack(Text("Header"), LazyVStack(rows()))));
    expect(ids()).toHaveLength(20);
    unmount();
    await show(ScrollView(VStack(rows())));
    expect(ids()).toHaveLength(1000);
  });

  it("makes everything outside a scroll view", async () => {
    installLayout();
    await show(LazyVStack(rows()));
    expect(ids()).toHaveLength(1000);
  });

  it("keeps all sections, but not their rows", async () => {
    installLayout();
    await show(
      List(
        ForEach([0, 1, 2], { id: (id) => id }, (id) =>
          Section(`Section ${id}`, ForEach(() => model.items, (item) => Text("").element((el) => sized(el, { ...item, id: id * 1000 + item.id })))),
        ),
      ),
    );
    expect(all(".sui-section")).toHaveLength(3);
    expect(ids()).toHaveLength(20);
    scrollTo(60_000);
    expect(all(".sui-section")).toHaveLength(3);
    expect(ids()).toContain(1200);
    expect(ids().length).toBeLessThanOrEqual(30);
  });
});

describe("a lazy row", () => {
  beforeEach(installLayout);

  it("keeps the state of all views in it while it is away", async () => {
    await show(List(rows()));
    button(3, "open").click();
    for (const name of ["a", "b", "c2-"]) button(3, name).click();
    button(3, "c2-").click();
    const input = find(3)!.querySelector("input")!;
    input.value = "hello";
    input.dispatchEvent(new Event("input"));
    const before = find(3)!.textContent;
    expect(before).toBe("#3opena1b1c1-0c2-2");

    scrollTo(20_000);
    expect(find(3)).toBeNull();
    scrollTo(0);
    expect(find(3)!.textContent).toBe(before);
    expect(find(3)!.querySelector("input")!.value).toBe("hello");
    // and it still works
    button(3, "b").click();
    expect(find(3)!.textContent).toBe("#3opena1b2c1-0c2-2");
    expect(find(4)!.textContent).toBe("#4opena0c1-0c2-0");
  });

  it("forgets the content of an If that closes, like any other row", async () => {
    await show(List(rows()));
    button(3, "open").click();
    button(3, "b").click();
    scrollTo(20_000);
    scrollTo(0);
    button(3, "open").click();
    button(3, "open").click();
    expect(button(3, "b").textContent).toBe("b0");
  });

  it("appears and disappears", async () => {
    await show(List(rows()));
    await Promise.resolve();
    expect(model.log).toEqual(items(20).map(({ id }) => `+${id}`));
    model.log.length = 0;
    scrollTo(50 * 20);
    await Promise.resolve();
    // rows go when they are more than one and a half screen away
    expect(model.log).toEqual([...items(4).map(({ id }) => `-${id}`), ...items(20, 50, 20).map(({ id }) => `+${id}`)]);
  });

  it("starts again when its item was gone", async () => {
    await show(List(rows()));
    const all = model.items;
    button(3, "a").click();
    scrollTo(20_000);
    model.items = all.filter(({ id }) => id !== 3);
    model.items = all;
    scrollTo(0);
    expect(button(3, "a").textContent).toBe("a0");
  });

  it("stays while it has the focus", async () => {
    await show(List(rows()));
    const input = find(3)!.querySelector("input")!;
    input.focus();
    scrollTo(20_000);
    expect(ids()).toHaveLength(31);
    expect(ids()[0]).toBe(3);
    expect(document.activeElement).toBe(input);
    expect(top(400)).toBe(0);
    input.blur();
    scrollTo(20_010);
    expect(find(3)).toBeNull();
  });

  it("can change the list when it disappears", async () => {
    model.items = items(200);
    await show(
      List(
        ForEach(() => model.items, (item) =>
          Text("")
            .element((el) => sized(el, item))
            .onDisappear(() => (model.items = model.items.filter((other) => other !== item))),
        ),
      ),
    );
    scrollTo(1000);
    expect(model.items[0]!.id).toBe(4);
    expect(top(20)).toBe(0);
    expect(ids()).toEqual(items(36, 50, 4).map(({ id }) => id));
  });
});

describe("the scroll position", () => {
  beforeEach(installLayout);

  it("follows the visible rows when others are added or removed above", async () => {
    await show(List(rows()));
    scrollTo(20_000);
    rest();
    model.items = [...items(10, 80, 5000), ...model.items];
    expect(top(400)).toBe(0);
    // the new rows are not on the screen, so they have the length of the others
    expect(scroller().scrollTop).toBe(20_000 + 500);
    model.items = model.items.filter(({ id }) => id >= 395);
    expect(top(400)).toBe(0);
    // half of the new rows are now less than a screen away
    expect(ids().slice(0, 7)).toEqual([5005, 5006, 5007, 5008, 5009, 395, 396]);
  });

  it("stays at the top when rows are added there", async () => {
    await show(List(rows()));
    model.items = [...items(2, 80, 5000), ...model.items];
    expect(scroller().scrollTop).toBe(0);
    expect(ids().slice(0, 3)).toEqual([5000, 5001, 0]);
    expect(top(0)).toBe(160);
  });

  it("does not follow a row to another place", async () => {
    await show(List(rows()));
    scrollTo(20_000);
    rest();
    model.items = [...model.items].reverse();
    expect(scroller().scrollTop).toBe(20_000);
    expect(top(999 - 400)).toBe(0);
    expect(ids()).toEqual(items(30, 50, 580).map(({ id }) => id).reverse());
  });

  it("does not change during a scroll when rows turn out to have another height", async () => {
    // the first rows are not like the others
    model.items = [...items(40, 50), ...items(960, 90, 40)];
    await show(List(rows()));
    scrollTo(25_000);
    rest();
    const [first] = ids();
    expect(first).toBeGreaterThan(200);

    writes = 0;
    for (let step = 0; step < 40; step++) {
      const visible = ids().find((id) => top(id) >= 0)!;
      const before = top(visible);
      scrollTo(scroller().scrollTop - 100);
      expect(Math.abs(top(visible) - before - 100)).toBeLessThan(0.5);
      expect(ids().length).toBeLessThan(30);
    }
    // only the steps of the test
    expect(writes).toBe(40);

    const visible = ids().find((id) => top(id) >= 0)!;
    const before = top(visible);
    rest();
    expect(Math.abs(top(visible) - before)).toBeLessThan(0.5);
  });

  it("reaches both ends", async () => {
    model.items = Array.from({ length: 300 }, (_, id) => ({ id, height: 30 + (id * 37) % 90 }));
    await show(List(rows()));
    scrollTo(1e9);
    rest();
    expect(ids().at(-1)).toBe(299);
    expect(find(299)!.getBoundingClientRect().bottom).toBe(screenHeight);
    for (let step = 0; scroller().scrollTop > 0 && step < 1000; step++) scrollTo(scroller().scrollTop - 400);
    rest();
    expect(top(0)).toBeCloseTo(0);
    expect(scroller().scrollHeight).toBe(model.items.reduce((sum, { height }) => sum + height, 0));
  });

  it("stays when a visible row above gets longer", async () => {
    await show(List(rows()));
    scrollTo(20_010);
    rest();
    find(395)!.dataset.height = "170";
    resize();
    expect(top(401)).toBeCloseTo(40);
    expect(scroller().scrollTop).toBeGreaterThan(20_100);
  });
});

it("makes new rows for new items, and reports an id that is there twice", async () => {
  installLayout();
  await show(List(rows()));
  scrollTo(20_000);
  model.items = [];
  expect(ids()).toEqual([]);
  model.items = items(3);
  expect(ids()).toEqual([0, 1, 2]);
  expect(() => (model.items = [...items(2), ...items(1)])).toThrow("more than once");
});
