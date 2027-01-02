import { beforeEach, describe, expect, it } from "vitest";
import {
  App,
  AppStorage,
  type Binding,
  Button,
  type Child,
  Color,
  Component,
  Edge,
  Environment,
  Font,
  ForEach,
  HStack,
  If,
  Observable,
  Spacer,
  State,
  Text,
  TextField,
  Toggle,
  VStack,
  type View,
  ViewModifier,
  environmentKey,
} from "../src/index.ts";

let unmount = () => {};

/** Shows the views in a stack, and returns the element of the stack. */
function show(...children: Child[]): HTMLElement {
  unmount = App(VStack(...children)).mount(document.body);
  return document.querySelector<HTMLElement>(".sui-screen-body > .sui-vstack")!;
}

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event("input"));
}

class Item {
  constructor(
    readonly id: number,
    readonly text = String(id),
  ) {}
}

class Model extends Observable {
  @State accessor count = 0;
  @State accessor isOn = false;
  @State accessor items: Item[] = [];
}

beforeEach(() => {
  unmount();
  document.body.replaceChildren();
  localStorage.clear();
});

describe("modifiers", () => {
  it("wrap the view in the order of the chain", () => {
    const outside = show(Text("a").padding(10).background(Color.Red)).firstElementChild as HTMLElement;
    expect(outside.style.padding).toBe("10px");
    expect(outside.style.background).toContain("--sui-red");
    unmount();

    const inside = show(Text("a").background(Color.Red).padding(10)).firstElementChild as HTMLElement;
    expect(inside.style.padding).toBe("10px");
    expect(inside.style.background).toBe("");
    expect((inside.firstElementChild as HTMLElement).style.background).toContain("--sui-red");
  });

  it("return a copy and leave the original view unchanged", () => {
    const text = Text("a");
    const [bold, plain] = [...show(text.bold(), text).children] as HTMLElement[];
    expect(bold!.style.getPropertyValue("--sui-weight")).toBe("var(--sui-bold, 600)");
    expect(plain!.style.getPropertyValue("--sui-weight")).toBe("");
  });

  it("let the innermost value win", () => {
    const el = show(Text("a").foregroundStyle(Color.Red).foregroundStyle(Color.Blue)).firstElementChild;
    expect((el as HTMLElement).style.color).toContain("--sui-red");
  });

  it("keep bold with a font in any order", () => {
    const root = show(Text("a").bold().font(Font.Title), Text("a").font(Font.Title).bold());
    for (const el of root.children) expect((el as HTMLElement).style.getPropertyValue("--sui-weight")).toBe("var(--sui-bold, 600)");
  });

  it("accept edges and lists of edges", () => {
    const el = show(Text("a").padding([Edge.Top, Edge.Leading], 4)).firstElementChild as HTMLElement;
    expect(el.style.paddingTop).toBe("4px");
    expect(el.style.paddingBottom).toBe("");
  });

  it("can be combined in a ViewModifier", () => {
    class Card extends ViewModifier {
      body(content: View) {
        return content.padding(12).background(Color.Red);
      }
    }
    const el = show(Text("a").modifier(new Card())).firstElementChild as HTMLElement;
    expect(el.style.padding).toBe("12px");
  });
});

describe("repeated modifiers", () => {
  const all = (root: HTMLElement, selector: string) => [...root.querySelectorAll(selector)];

  it("keep every layer", () => {
    const root = show(
      Text("a").overlay(Text("b")).overlay(Text("c")).background(Text("d")).background(Text("e")),
    );
    expect(all(root, ".sui-overlay").map((el) => el.textContent)).toEqual(["b", "c"]);
    expect(all(root, ".sui-background").map((el) => el.textContent).sort()).toEqual(["d", "e"]);
  });

  it("keep every effect, also when they use the same CSS property", () => {
    const root = show(Text("a").blur({ radius: 1 }).shadow({ radius: 2 }).blur({ radius: 3 }).opacity(0.5).opacity(0.25));
    const styles = all(root, "*").map((el) => (el as HTMLElement).style);
    expect(styles.map(({ filter }) => filter).filter(Boolean).reverse()).toEqual([
      "blur(1px)",
      expect.stringContaining("drop-shadow"),
      "blur(3px)",
    ]);
    expect(styles.map(({ opacity }) => opacity).filter(Boolean).reverse()).toEqual(["0.5", "0.25"]);
  });

  it("run every action", async () => {
    const model = new Model();
    const log: string[] = [];
    const root = show(
      Text("a")
        .onAppear(() => log.push("appear 1"))
        .onAppear(() => log.push("appear 2"))
        .onChange({ of: () => model.count }, () => log.push("change 1"))
        .onChange({ of: () => model.count }, () => log.push("change 2"))
        .onDisappear(() => log.push("disappear 1"))
        .onDisappear(() => log.push("disappear 2"))
        .onTapGesture(() => log.push("tap 1"))
        .onTapGesture(() => log.push("tap 2")),
    );
    await Promise.resolve();
    model.count = 1;
    root.querySelector<HTMLElement>(".sui-tappable")!.click();
    unmount();
    const names = ["appear", "change", "tap", "disappear"];
    expect(log.toSorted()).toEqual(names.flatMap((name) => [`${name} 1`, `${name} 2`]).toSorted());
  });

  it("disable when any of them does", () => {
    const model = new Model();
    const button = show(
      Button("a", () => {})
        .disabled(() => model.isOn)
        .disabled(() => model.count > 0),
    ).querySelector("button")!;
    const states: [boolean, number][] = [[false, 0], [true, 0], [true, 1], [false, 1], [false, 0]];
    for (const [isOn, count] of states) {
      model.isOn = isOn;
      model.count = count;
      expect(button.disabled).toBe(isOn || count > 0);
    }
  });
});

describe("layout", () => {
  it("makes a stack fill when its content does, also after a change", () => {
    const model = new Model();
    const stack = show(
      HStack(
        Text("a"),
        If(
          () => model.isOn,
          () => Spacer(),
        ),
      ).padding(),
    ).firstElementChild!;
    expect(stack.classList).not.toContain("sui-fill-x");
    model.isOn = true;
    expect(stack.classList).toContain("sui-fill-x");
  });

  it("stops at a fixed frame", () => {
    const el = show(HStack(Spacer()).frame({ width: 50 })).firstElementChild!;
    expect(el.classList).not.toContain("sui-fill-x");
  });
});

describe("components", () => {
  class Counter extends Component {
    @State accessor count = 0;
    #step = 1;

    constructor(readonly name: string) {
      super();
    }

    get body() {
      return VStack(
        Text(() => `${this.name}: ${this.count}`),
        Button("Add", () => this.add()),
      );
    }

    private add(): void {
      this.count += this.#step;
    }
  }

  it("update only the text that reads the state", () => {
    const root = show(new Counter("a"));
    const text = root.querySelector(".sui-text")!;
    root.querySelector("button")!.click();
    expect(text.textContent).toBe("a: 1");
    expect(root.querySelector(".sui-text")).toBe(text);
  });

  it("have their own state, and keep working with modifiers", () => {
    const root = show(new Counter("a").padding().background(Color.Red), new Counter("b"));
    root.querySelector("button")!.click();
    expect(root.textContent).toBe("a: 1Addb: 0Add");
  });

  it("let modifiers in the body win from modifiers outside", () => {
    class Red extends Component {
      get body() {
        return Text("a").foregroundStyle(Color.Red);
      }
    }
    const text = show(new Red().foregroundStyle(Color.Blue)).querySelector<HTMLElement>(".sui-text")!;
    expect(text.style.color).toContain("--sui-red");
  });

  it("cannot be in two places at once", () => {
    const counter = new Counter("a");
    expect(() => show(counter, counter)).toThrow("This Counter is already on the screen");
  });

  it("pass bindings to each other", () => {
    class Switch extends Component {
      constructor(readonly isOn: Binding<boolean>) {
        super();
      }

      get body() {
        return Button("Switch", () => (this.isOn.value = !this.isOn.value));
      }
    }
    class Parent extends Component {
      @State accessor isOn = false;

      get body() {
        return VStack(
          Text(() => (this.isOn ? "on" : "off")),
          new Switch(this.$.isOn),
        );
      }
    }
    const root = show(new Parent());
    root.querySelector("button")!.click();
    expect(root.textContent).toBe("onSwitch");
  });

  it("read the environment, also later in an event", () => {
    const Level = environmentKey(0);
    const log: number[] = [];
    class Child extends Component {
      @Environment(Level) accessor level!: number;

      get body() {
        return Button(`${this.level}`, () => log.push(this.level));
      }
    }
    const root = show(VStack(new Child(), new Child().environment(Level, 2)).environment(Level, 1));
    for (const button of root.querySelectorAll("button")) button.click();
    expect(root.textContent).toBe("12");
    expect(log).toEqual([1, 2]);
  });
});

describe("state", () => {
  it("binds inputs in both directions, also to one property", () => {
    class Form extends Observable {
      @State accessor user = { name: "Ann", age: 3 };
    }
    const form = new Form();
    const input = show(TextField("Name", { text: form.$.user.binding("name") })).querySelector("input")!;
    expect(input.value).toBe("Ann");
    type(input, "Bo");
    expect(form.user).toEqual({ name: "Bo", age: 3 });
    form.user = { name: "Cy", age: 4 };
    expect(input.value).toBe("Cy");
  });

  it("is stored and shared with AppStorage", () => {
    localStorage.setItem("test-volume", "7");
    class Player extends Observable {
      @AppStorage("test-volume") accessor volume = 1;
    }
    const [a, b] = [new Player(), new Player()];
    expect(a.volume).toBe(7);
    a.$.volume.value = 8;
    expect(b.volume).toBe(8);
    expect(localStorage.getItem("test-volume")).toBe("8");
  });

  it("disables everything inside a view", () => {
    const model = new Model();
    model.isOn = true;
    const root = show(
      VStack(Toggle("a", { isOn: new Model().$.isOn }), Button("b", () => {}).disabled(false)).disabled(() => model.isOn),
    );
    const controls = [...root.querySelectorAll<HTMLInputElement>("input, button")];
    expect(controls.map((control) => control.disabled)).toEqual([true, true]);
    model.isOn = false;
    expect(controls.map((control) => control.disabled)).toEqual([false, false]);
  });

  it("runs onDisappear and stops updates when a view goes away", async () => {
    const model = new Model();
    model.isOn = true;
    const log: string[] = [];
    show(
      If(
        () => model.isOn,
        () =>
          Text(() => (log.push(`read ${model.count}`), "a"))
            .onAppear(() => log.push("appear"))
            .onDisappear(() => log.push("disappear")),
      ),
    );
    await Promise.resolve();
    model.isOn = false;
    model.count = 1;
    expect(log).toEqual(["read 0", "appear", "disappear"]);
  });
});

describe("If", () => {
  it("keeps its content while the condition stays true", () => {
    const model = new Model();
    model.count = 1;
    const root = show(
      If(
        () => model.count > 0,
        () => Text("yes"),
      ).else(() => Text("no")),
    );
    const el = root.querySelector(".sui-text");
    model.count = 2;
    expect(root.querySelector(".sui-text")).toBe(el);
    model.count = 0;
    expect(root.textContent).toBe("no");
  });

  class Flags extends Observable {
    @State accessor values: readonly boolean[] = [];
  }

  /** Every list of `length` booleans. */
  const combinations = (length: number): boolean[][] =>
    Array.from({ length: 2 ** length }, (_, bits) => Array.from({ length }, (_, index) => Boolean(bits & (1 << index))));

  const chain = (length: number, hasElse: boolean, condition: (index: number) => unknown): Child => {
    let view = If(condition(0), () => Text("0"));
    for (let index = 1; index < length; index++) view = view.elseIf(condition(index), () => Text(`${index}`));
    return hasElse ? view.else(() => Text("else")) : view;
  };

  /** What `if`, `else if` and `else` of the language do. */
  const expected = (values: readonly boolean[], hasElse: boolean) => {
    const first = values.indexOf(true);
    return first >= 0 ? `${first}` : hasElse ? "else" : "";
  };

  describe.each([1, 2, 3, 4])("with %i conditions", (length) => {
    it.each([true, false])("shows the first true branch after each change (else: %s)", (hasElse) => {
      const flags = new Flags();
      flags.values = combinations(length)[0]!;
      const root = show(Text("<"), chain(length, hasElse, (index) => () => flags.values[index]), Text(">"));
      for (const from of combinations(length)) {
        for (const to of combinations(length)) {
          flags.values = from;
          flags.values = to;
          expect(root.textContent, `${from} to ${to}`).toBe(`<${expected(to, hasElse)}>`);
        }
      }
    });

    it.each([true, false])("accepts conditions that are not reactive (else: %s)", (hasElse) => {
      for (const values of combinations(length)) {
        const root = show(chain(length, hasElse, (index) => values[index]));
        expect(root.textContent, `${values}`).toBe(expected(values, hasElse));
        unmount();
      }
    });
  });

  it("keeps the view of a branch while it stays the first true one", () => {
    const flags = new Flags();
    flags.values = [false, true, false];
    const root = show(chain(3, true, (index) => () => flags.values[index]));
    const el = root.querySelector(".sui-text");
    flags.values = [false, true, true];
    expect(root.querySelector(".sui-text")).toBe(el);
    flags.values = [true, true, true];
    flags.values = [false, true, true];
    expect(root.textContent).toBe("1");
    expect(root.querySelector(".sui-text")).not.toBe(el);
  });

  it("does not run a condition after a true one", () => {
    class Page extends Observable {
      @State accessor user: { name: string } | null = null;
    }
    const page = new Page();
    const root = show(
      If(() => !page.user, () => Text("nobody"))
        .elseIf(() => page.user!.name === "Ann", () => Text("hi Ann"))
        .else(() => Text(page.user!.name)),
    );
    expect(root.textContent).toBe("nobody");
    page.user = { name: "Ann" };
    expect(root.textContent).toBe("hi Ann");
    page.user = { name: "Bo" };
    expect(root.textContent).toBe("Bo");
    page.user = null;
    expect(root.textContent).toBe("nobody");
  });

  it("lets go of a branch that is replaced", () => {
    const flags = new Flags();
    const log: string[] = [];
    const branch = (name: string) => () => Text(name).onDisappear(() => log.push(name));
    flags.values = [true, false];
    show(
      If(() => flags.values[0], branch("a"))
        .elseIf(() => flags.values[1], branch("b"))
        .else(branch("c")),
    );
    flags.values = [false, true];
    flags.values = [false, false];
    flags.values = [true, true];
    expect(log).toEqual(["a", "b", "c"]);
  });

  it("does not change when a branch is added to it", () => {
    const start = If(false, () => Text("a"));
    const first = start.elseIf(true, () => Text("b"));
    const second = start.else(() => Text("c"));
    expect(show(Text("<"), start, first, second).textContent).toBe("<bc");
  });

  it("can be inside a branch of another one", () => {
    const flags = new Flags();
    const [a, b, c] = [0, 1, 2].map((index) => () => flags.values[index]);
    flags.values = [false, false, false];
    const root = show(
      If(a, () => Text("a")).else(() => [
        Text("-"),
        If(b, () => Text("b")).elseIf(c, () => Text("c")).else(() => Text("d")),
      ]),
    );
    for (const values of combinations(3)) {
      flags.values = values;
      const inner = values[1] ? "b" : values[2] ? "c" : "d";
      expect(root.textContent, `${values}`).toBe(values[0] ? "a" : `-${inner}`);
    }
  });
});

describe("ForEach", () => {
  const modelWith = (...items: Item[]) => {
    const model = new Model();
    model.items = items;
    return model;
  };

  it("moves, adds and removes views and keeps the others", () => {
    const model = modelWith(new Item(1), new Item(2), new Item(3));
    const root = show(
      Text("<"),
      ForEach(
        () => model.items,
        { id: "id" },
        ({ text }) => Text(text),
      ),
      Text(">"),
    );
    const second = [...root.querySelectorAll(".sui-text")][2];

    const [a, b, c] = model.items;
    model.items = [c!, b!, new Item(4), a!];
    expect(root.textContent).toBe("<3241>");
    expect([...root.querySelectorAll(".sui-text")][2]).toBe(second);
    model.items = [b!];
    expect(root.textContent).toBe("<2>");
    model.items = [];
    expect(root.textContent).toBe("<>");
  });

  it("goes from any list to any other, and keeps the views of items that stay", () => {
    const [a, b, c] = [new Item(1), new Item(2), new Item(3)];
    const lists = [
      [], [a], [b], [c], [a, b], [b, a], [a, c], [c, a], [b, c], [c, b],
      [a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a],
    ];
    const model = modelWith();
    const root = show(Text("<"), ForEach(() => model.items, ({ text }) => Text(text)), Text(">"));
    const views = () => new Map([...root.querySelectorAll(".sui-text")].map((el) => [el.textContent, el]));
    for (const from of lists) {
      for (const to of lists) {
        model.items = from;
        const before = views();
        model.items = to;
        const name = `${from.map(({ id }) => id)} to ${to.map(({ id }) => id)}`;
        expect(root.textContent, name).toBe(`<${to.map(({ text }) => text).join("")}>`);
        const after = views();
        for (const { text } of to) if (before.has(text)) expect(after.get(text), name).toBe(before.get(text));
      }
    }
  });

  it("makes a view again when its item is replaced", () => {
    const model = modelWith(new Item(1), new Item(2));
    const root = show(
      ForEach(
        () => model.items,
        { id: "id" },
        ({ text }) => Text(text),
      ),
    );
    model.items = [new Item(1, "x"), model.items[1]!];
    expect(root.textContent).toBe("x2");
  });

  it("gives bindings that keep the view", () => {
    const model = modelWith(new Item(1), new Item(2));
    const root = show(ForEach(model.$.items, (item) => TextField("", { text: item.binding("text") })));
    const input = root.querySelectorAll("input")[1]!;
    type(input, "new");
    expect(model.items[1]).toEqual({ id: 2, text: "new" });
    expect(root.querySelectorAll("input")[1]).toBe(input);
    model.items = [model.items[1]!];
    expect(root.querySelectorAll("input")).toHaveLength(1);
  });

  it("rejects duplicate ids", () => {
    expect(() => show(ForEach([new Item(1), new Item(1)], { id: "id" }, () => Text("")))).toThrow("more than once");
  });
});
