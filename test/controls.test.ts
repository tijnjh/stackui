import { expect, it, vi } from "vitest";
import { App, Color, ColorPicker, Component, State, Stepper } from "../src/index.ts";

class Colors extends Component {
  @State accessor color = Color.hex("#ff8000");

  get body() {
    return ColorPicker("Color", { selection: this.$.color });
  }
}

it("stores the color that you pick", () => {
  const colors = new Colors();
  const unmount = App(colors).mount(document.body);
  const input = document.querySelector<HTMLInputElement>("input[type=color]")!;
  input.value = "#00ff80";
  input.dispatchEvent(new Event("input", { bubbles: true }));
  expect(colors.color.css).toBe("#00ff80");
  unmount();
});

class Counter extends Component {
  @State accessor count = 0;

  get body() {
    return Stepper("Count", { value: this.$.count, in: [0, 3] });
  }
}

it("repeats a step while the button is held, up to the maximum", () => {
  vi.useFakeTimers();
  const counter = new Counter();
  const unmount = App(counter).mount(document.body);
  const plus = document.querySelector<HTMLButtonElement>("button[aria-label=Increase]")!;
  plus.dispatchEvent(new MouseEvent("pointerdown"));
  vi.advanceTimersByTime(499);
  expect(counter.count).toBe(0);
  vi.advanceTimersByTime(1);
  expect(counter.count).toBe(1);
  vi.advanceTimersByTime(5000);
  expect(counter.count).toBe(3);
  plus.dispatchEvent(new MouseEvent("pointerup"));
  unmount();
  vi.useRealTimers();
});
