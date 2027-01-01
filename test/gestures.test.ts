import { afterEach, expect, it } from "vitest";
import {
  App,
  Button,
  ButtonRole,
  Component,
  Edge,
  ForEach,
  List,
  NavigationStack,
  State,
  Tab,
  TabView,
  Symbol,
  Text,
} from "../src/index.ts";

class Fruits extends Component {
  @State accessor names = ["Apple", "Banana", "Cherry"];
  @State accessor query = "";
  submitted = 0;

  get body() {
    return List(
      ForEach(
        () => this.names.filter((name) => name.toLowerCase().includes(this.query.toLowerCase())),
        { id: (name) => name },
        (name) =>
          Text(name)
            .swipeActions(
              Button("Delete", { role: ButtonRole.Destructive }, () => (this.names = this.names.filter((other) => other !== name))),
              Button("Copy", () => {}),
            )
            .swipeActions({ edge: Edge.Leading }, Button("Pin", () => {}))
            // a modifier that wraps the view
            .padding(4),
      ),
    )
      .navigationTitle("Fruits")
      .searchable({ text: this.$.query, prompt: "Search fruits" })
      .refreshable(async () => {})
      .onSubmit(() => this.submitted++);
  }
}

let unmount = () => {};
afterEach(() => unmount());

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
const rows = () => all(".sui-row").map((row) => row.querySelector(".sui-text")!.textContent);

it("puts the swipe actions of both edges in the row", () => {
  unmount = App(NavigationStack(new Fruits())).mount(document.body);
  const slots = [...all(".sui-row")[0]!.querySelectorAll<HTMLElement>(":scope > .sui-swipe-actions")];
  expect(slots.map((slot) => [slot.dataset.edge, slot.textContent])).toEqual([
    ["trailing", "DeleteCopy"],
    ["leading", "Pin"],
  ]);
});

it("deletes only its own row", () => {
  unmount = App(NavigationStack(new Fruits())).mount(document.body);
  all(".sui-row")[1]!.querySelector<HTMLElement>("[data-role=destructive]")!.click();
  expect(rows()).toEqual(["Apple", "Cherry"]);
});

it("searches, submits and cancels", () => {
  const fruits = new Fruits();
  unmount = App(NavigationStack(fruits)).mount(document.body);
  const input = document.querySelector<HTMLInputElement>("input[type=search]")!;
  expect(input.placeholder).toBe("Search fruits");

  input.focus();
  expect(all(".sui-searching")).toHaveLength(2);
  input.value = "an";
  input.dispatchEvent(new Event("input"));
  expect(rows()).toEqual(["Banana"]);

  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(fruits.submitted).toBe(1);
  expect(rows()).toEqual(["Banana"]);

  document.querySelector<HTMLElement>(".sui-search-cancel")!.click();
  expect(rows()).toHaveLength(3);
  expect(input.value).toBe("");
  expect(all(".sui-searching")).toHaveLength(0);
});

it("puts the search field at the bottom, or below the title when there is a tab bar", () => {
  unmount = App(NavigationStack(new Fruits())).mount(document.body);
  expect(all(".sui-screen.sui-search-bottom > .sui-search")).toHaveLength(1);
  unmount();
  unmount = App(TabView(Tab("Fruits", { systemImage: Symbol.List }, () => NavigationStack(new Fruits())))).mount(document.body);
  expect(all(".sui-scroll > .sui-large-title + .sui-search")).toHaveLength(1);
});

it("puts the spinner above the title", () => {
  unmount = App(NavigationStack(new Fruits())).mount(document.body);
  expect(all(".sui-scroll > .sui-refresh:first-child + .sui-large-title")).toHaveLength(1);
});
