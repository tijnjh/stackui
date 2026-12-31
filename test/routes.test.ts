import { describe, expect, it } from "vitest";
import { compareSegments, matchSegments, parseRouteFile } from "../src/route-path.ts";
import { generateTypes } from "../src/vite.ts";

function segmentsOf(file: string) {
  const route = parseRouteFile(file);
  if (route.kind !== "page") throw new Error(`${file} is not a page`);
  return route.segments;
}

function find(files: string[], path: string) {
  const routes = files.map((file) => ({ file, segments: segmentsOf(file) }));
  routes.sort((a, b) => compareSegments(a.segments, b.segments));
  for (const { file, segments } of routes) {
    const params = matchSegments(segments, path);
    if (params) return { file, params };
  }
  return null;
}

describe("file routes", () => {
  const files = [
    "index.ts",
    "todos/[id].ts",
    "todos/new.ts",
    "todos/index.ts",
    "docs/[...path].ts",
    "(auth)/login.ts",
  ];

  it.each([
    ["/", "index.ts", {}],
    ["/todos", "todos/index.ts", {}],
    ["/todos/", "todos/index.ts", {}],
    ["/todos/new", "todos/new.ts", {}],
    ["/todos/a%20b", "todos/[id].ts", { id: "a b" }],
    ["/docs/a/b", "docs/[...path].ts", { path: "a/b" }],
    ["/login", "(auth)/login.ts", {}],
  ])("%s opens %s", (path, file, params) => {
    expect(find(files, path)).toEqual({ file, params });
  });

  it.each(["/nope", "/todos/1/2", "/docs"])("%s is not found", (path) => {
    expect(find(files, path)).toBeNull();
  });

  it("recognizes special files", () => {
    expect(parseRouteFile("_layout.ts")).toEqual({ kind: "layout", directory: "" });
    expect(parseRouteFile("a/b/_layout.ts")).toEqual({ kind: "layout", directory: "a/b" });
    expect(parseRouteFile("_404.ts")).toEqual({ kind: "not-found" });
    expect(parseRouteFile("todos/_row.ts")).toEqual({ kind: "ignored" });
  });

  it("generates a type for each path", () => {
    expect(generateTypes(["_layout.ts", ...files])).toContain(
      "path: `/` | `/docs/${string}` | `/login` | `/todos/${string}` | `/todos/new` | `/todos`;",
    );
  });
});
