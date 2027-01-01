import { expect, it } from "vitest";
import { App, Font, State, Component, Text, TextField, VStack } from "../src/index.ts";

class Fields extends Component {
  @State accessor name = "";
  submitted = 0;

  get body() {
    return VStack(
      Text("Body").font(Font.Body),
      Text("Fixed").font(Font.system({ size: 20 })),
      TextField("Name", { text: this.$.name }).onSubmit(() => this.submitted++),
    );
  }
}

it("lets a text style follow the text size of the device, but not a size in points", () => {
  const unmount = App(new Fields()).mount(document.body);
  const [style, fixed] = [...document.querySelectorAll<HTMLElement>(".sui-text")].map((el) => el.getAttribute("style"));
  expect(style).toContain("--sui-larger-text");
  expect(fixed).not.toContain("--sui-larger-text");
  unmount();
});

it("submits and closes the keyboard with return", () => {
  const fields = new Fields();
  const unmount = App(fields, { platform: "mobile" }).mount(document.body);
  const input = document.querySelector("input")!;
  input.focus();
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  expect(fields.submitted).toBe(1);
  expect(document.activeElement).not.toBe(input);
  unmount();
});
