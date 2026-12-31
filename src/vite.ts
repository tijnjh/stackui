import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import type { Plugin } from "vite";
import {
  type HomeScreenApp,
  type LaunchBackground,
  createFiles,
  createServiceWorker,
  createTags,
  routePattern,
  serviceWorkerFile,
} from "./home-screen.ts";
import { parseRouteFile } from "./route-path.ts";

export interface StackUIOptions {
  /** The routes directory, relative to the Vite root. */
  routes?: string;
  /** The generated file with the types of the routes, relative to the Vite root. */
  types?: string;
  /**
   * The icon of the app, relative to the Vite root: a square PNG without transparency, of 1024 by 1024 pixels.
   * iOS rounds the corners. Without this file, the app gets a default icon.
   */
  icon?: string;
  /** The color of the screen while the app starts, as hex colors. By default it is the background of a list. */
  launchBackground?: LaunchBackground;
  /** Changes to the web app manifest, for example a `short_name`. The name is the title of `index.html`. */
  manifest?: Record<string, unknown>;
}

const publicId = "virtual:stackui/routes";
const resolvedId = `\0${publicId}`;

/** File-based routes with types for their paths, and what an app needs on the home screen. */
export function stackui(options: StackUIOptions = {}): Plugin {
  const {
    routes = "src/routes",
    types = "src/stackui-env.d.ts",
    icon = "src/icon.png",
    launchBackground = { light: "#f2f2f7", dark: "#000000" },
    manifest = {},
  } = options;
  let root = "";
  let isBuild = false;
  let app: HomeScreenApp;

  const routeFiles = () => {
    const directory = join(root, routes);
    const files = existsSync(directory) ? readdirSync(directory, { recursive: true, encoding: "utf8" }) : [];
    return files.filter(isRouteFile).map((file) => file.split(sep).join("/"));
  };

  const writeTypes = () => {
    const content = generateTypes(routeFiles());

    const target = join(root, types);
    if (existsSync(target) && readFileSync(target, "utf8") === content) return;
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  };

  return {
    name: "stackui",
    config: () => ({ optimizeDeps: { exclude: ["@tijnjh/stackui"] } }),
    configResolved(config) {
      root = config.root;
      isBuild = config.command === "build";
      app = { root, base: config.base, icon, background: launchBackground, manifest };
      writeTypes();
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split("?")[0] ?? "";
        const file = path.startsWith(app.base) ? createFiles(app).get(path.slice(app.base.length)) : undefined;
        if (!file) return next();
        response.setHeader("Content-Type", file.type);
        response.end(file.read());
      });
      const onChange = (file: string) => {
        if (!relative(join(root, routes), file).startsWith("..")) writeTypes();
      };
      server.watcher.on("add", onChange);
      server.watcher.on("unlink", onChange);
    },
    transformIndexHtml: {
      order: "post",
      handler: () => createTags(app, isBuild),
    },
    generateBundle: {
      // after Vite, which adds index.html here
      order: "post",
      handler(_, bundle) {
        const html = bundle["index.html"];
        if (html?.type !== "asset") return;
        const pages = routeFiles().flatMap((file) => {
          const route = parseRouteFile(file);
          return route.kind === "page" ? [routePattern(route.segments)] : [];
        });
        // an app without routes only has its first page
        const patterns = pages.length ? pages : [routePattern([])];
        const source = createServiceWorker(Object.keys(bundle).sort(), patterns, String(html.source));

        for (const [fileName, file] of createFiles(app)) this.emitFile({ type: "asset", fileName, source: file.read() });
        this.emitFile({ type: "asset", fileName: serviceWorkerFile, source });
      },
    },
    resolveId: (id) => (id === publicId ? resolvedId : undefined),
    load(id) {
      if (id !== resolvedId) return undefined;
      const patterns = [`/${routes}/**/*.ts`, `!/${routes}/**/*.{test,spec,d}.ts`];
      return `export default {
  files: import.meta.glob(${JSON.stringify(patterns)}),
  root: ${JSON.stringify(`/${routes}`)},
  base: import.meta.env.BASE_URL,
};`;
    },
  };
}

function isRouteFile(file: string): boolean {
  return file.endsWith(".ts") && !/\.(test|spec|d)\.ts$/.test(file);
}

export function generateTypes(files: string[]): string {
  const paths = files.flatMap((file) => {
    const route = parseRouteFile(file);
    if (route.kind !== "page") return [];
    const parts = route.segments.map((segment) => (segment.kind === "static" ? segment.text : "${string}"));
    return `\`/${parts.join("/")}\``;
  });
  const union = [...new Set(paths)].sort().join(" | ") || "never";

  return `// Generated by the StackUI Vite plugin. Do not edit.

declare namespace StackUI {
  interface Register {
    path: ${union};
  }
}

declare module "virtual:stackui/routes" {
  const routes: import("@tijnjh/stackui").RouteManifest;
  export default routes;
}
`;
}
