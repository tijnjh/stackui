import { expect, it } from "vitest";
import { App, Component, PhotosPicker, State } from "../src/index.ts";

class Photos extends Component {
  @State accessor photos: File[] = [];

  get body() {
    return PhotosPicker("Choose photos", { selection: this.$.photos, maxSelectionCount: 2 });
  }
}

it("leaves out photos above the maximum", () => {
  const view = new Photos();
  const unmount = App(view).mount(document.body);
  const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
  expect(input.multiple).toBe(true);
  const files = ["a", "b", "c"].map((name) => new File([], name));
  Object.defineProperty(input, "files", { value: files });
  input.dispatchEvent(new Event("change"));
  expect(view.photos.map((file) => file.name)).toEqual(["a", "b"]);
  unmount();
});
