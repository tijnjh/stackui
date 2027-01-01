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
