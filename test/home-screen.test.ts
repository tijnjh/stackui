// @vitest-environment node
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createFiles, createServiceWorker, createTags, launchImages, routePattern, solidPng } from "../src/home-screen.ts";
import { parseRouteFile } from "../src/route-path.ts";

function createApp(title = "Tom &amp; Jerry") {
  const root = mkdtempSync(join(tmpdir(), "stackui-"));
  writeFileSync(join(root, "index.html"), `<title>${title}</title>`);
  const background = { light: "#f2f2f7", dark: "#000000" };
  return { root, base: "/app/", icon: "src/icon.png", background, manifest: {} };
}

describe("home screen", () => {
  it("makes a manifest from the title of the page", () => {
    const source = createFiles(createApp()).get("manifest.webmanifest")!.read();
    expect(JSON.parse(String(source))).toMatchObject({
      name: "Tom & Jerry",
      start_url: "/app/",
      display: "standalone",
      icons: [{ sizes: "1024x1024", purpose: "any" }, { purpose: "maskable" }],
    });
  });

  it("lets the app change the manifest", () => {
    const app = { ...createApp(), manifest: { short_name: "Tom" } };
    const source = createFiles(app).get("manifest.webmanifest")!.read();
    expect(JSON.parse(String(source))).toMatchObject({ name: "Tom & Jerry", short_name: "Tom" });
  });

  it("refuses an icon that iOS cannot use", () => {
    const app = createApp();
    writeFileSync(join(app.root, "icon.svg"), "<svg/>");
    expect(() => createFiles({ ...app, icon: "icon.svg" }).get("app-icon.png")!.read()).toThrow("square PNG");
  });

  it("makes a launch image for each link", () => {
    const app = createApp();
    const files = createFiles(app);
    const links = createTags(app, true).filter((tag) => tag.attrs?.rel === "apple-touch-startup-image");
    expect(links).toHaveLength(launchImages(app.background).length);
    for (const { attrs } of links) expect(files.has(String(attrs!.href).slice(app.base.length))).toBe(true);
    expect(new Set(links.map(({ attrs }) => attrs!.media)).size).toBe(links.length);
  });

  it("leaves out attributes without a value", () => {
    for (const { attrs } of createTags(createApp(), true)) expect(Object.values(attrs ?? {})).not.toContain(undefined);
  });

  it("writes a valid image with one color", () => {
    const png = Buffer.from(solidPng(1206, 2622, "#f2f2f7"));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1206, 2622]);
    const data = png.indexOf("IDAT");
    expect(inflateSync(png.subarray(data + 4, data + 4 + png.readUInt32BE(data - 4)))).toHaveLength(152 * 2622);
    expect(png.length).toBeLessThan(1000);
  });

  it.each([
    ["index.ts", "", true],
    ["index.ts", "api/login", false],
    ["todos/[id].ts", "todos/a%20b", true],
    ["todos/[id].ts", "todos/1/2", false],
    ["docs/[...path].ts", "docs/a/b", true],
    ["(auth)/über.ts", "%C3%BCber/", true],
  ])("opens %s from the cache for /%s: %s", (file, path, expected) => {
    const route = parseRouteFile(file);
    if (route.kind !== "page") throw new Error("not a page");
    expect(new RegExp(routePattern(route.segments)).test(path)).toBe(expected);
  });

  it("makes a new cache when only the page changes", () => {
    const versionOf = (html: string) => /cacheName = prefix \+ (.+);/.exec(createServiceWorker(["a.js"], ["^$"], html))![1];
    expect(versionOf("a")).not.toBe(versionOf("b"));
    expect(versionOf("a")).toBe(versionOf("a"));
  });
});
