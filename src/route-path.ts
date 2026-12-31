// Shared by the router and the Vite plugin, so this file must not use the DOM.

export type Segment =
  | { kind: "static"; text: string }
  | { kind: "param"; name: string }
  | { kind: "rest"; name: string };

export type RouteFile =
  | { kind: "page"; segments: Segment[] }
  | { kind: "layout"; directory: string }
  | { kind: "not-found" }
  /** Files that start with an underscore can sit next to pages without being one. */
  | { kind: "ignored" };

/** `file` is relative to the routes directory, for example `todos/[id].ts`. */
export function parseRouteFile(file: string): RouteFile {
  const parts = file.replace(/\.ts$/, "").split("/");
  const name = parts.at(-1)!;

  if (name === "_layout") return { kind: "layout", directory: parts.slice(0, -1).join("/") };
  if (file === "_404.ts") return { kind: "not-found" };
  if (parts.some((part) => part.startsWith("_"))) return { kind: "ignored" };

  const segments = parts
    .filter((part, index) => !(index === parts.length - 1 && part === "index") && !/^\(.+\)$/.test(part))
    .map((part): Segment => {
      const rest = /^\[\.\.\.(.+)\]$/.exec(part);
      if (rest) return { kind: "rest", name: rest[1]! };
      const param = /^\[(.+)\]$/.exec(part);
      if (param) return { kind: "param", name: param[1]! };
      return { kind: "static", text: part };
    });
  return { kind: "page", segments };
}

/** Returns the parameters, or `null` when the path does not match. */
export function matchSegments(segments: Segment[], path: string): Record<string, string> | null {
  const parts = path.split("/").filter(Boolean);
  const params: Record<string, string> = {};

  for (const [index, segment] of segments.entries()) {
    if (segment.kind === "rest") {
      if (index >= parts.length) return null;
      params[segment.name] = parts.slice(index).map(decode).join("/");
      return params;
    }
    const part = parts[index];
    if (part === undefined) return null;
    if (segment.kind === "param") params[segment.name] = decode(part);
    else if (segment.text !== decode(part)) return null;
  }
  return parts.length === segments.length ? params : null;
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** Sorts static segments before parameters, and parameters before rest segments. */
export function compareSegments(a: Segment[], b: Segment[]): number {
  const rank = { static: 0, param: 1, rest: 2 };
  for (let index = 0; index < Math.min(a.length, b.length); index++) {
    const difference = rank[a[index]!.kind] - rank[b[index]!.kind];
    if (difference) return difference;
  }
  return b.length - a.length;
}
