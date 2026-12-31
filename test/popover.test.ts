import { describe, expect, it } from "vitest";
import { placePopover, popoverPath } from "../src/popover.ts";

const window = { width: 375, height: 667, top: 0, bottom: 0 };
const panel = { width: 241, height: 294 };

// the places come from screenshots of iOS 27
describe("placePopover", () => {
  it("goes above its source", () => {
    const place = placePopover({ x: 151, y: 321.25, width: 73, height: 24.5 }, panel, window);
    expect(place).toEqual({ left: 67, top: 14.25, arrow: { side: "bottom", x: 120.5 } });
  });

  it("goes below without room above, and stays inside the window", () => {
    const place = placePopover({ x: 302, y: 0, width: 73, height: 24.5 }, panel, window);
    expect(place).toEqual({ left: 124.5, top: 37.5, arrow: { side: "top", x: 214 } });
  });

  it("covers a source that leaves no room", () => {
    const place = placePopover({ x: 0, y: 0, width: 375, height: 667 }, panel, window);
    expect(place).toEqual({ left: 67, top: 186.5, arrow: null });
  });
});

describe("popoverPath", () => {
  it("draws the arrow on one side", () => {
    const arrows = (path: string) => path.match(/Q/g)?.length ?? 0;
    expect(arrows(popoverPath(241, 294, null))).toBe(0);
    expect(arrows(popoverPath(241, 294, { side: "top", x: 120 }))).toBe(3);
  });

  it("makes the corner next to the arrow smaller", () => {
    expect(popoverPath(241, 294, { side: "bottom", x: 27 })).toContain("A11.5 11.5");
  });
});
