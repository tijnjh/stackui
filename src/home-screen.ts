import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import type { HtmlTagDescriptor } from "vite";
import type { Segment } from "./route-path.ts";

// What the Vite plugin adds to an app, so that it looks like an iOS app on the home screen.
// It only runs in Node, so the rest of the framework must not import it.

export interface LaunchBackground {
  light: string;
  dark: string;
}

export interface HomeScreenOptions {
  /** A square PNG without transparency. */
  icon: string;
  /** Hex colors. */
  background: LaunchBackground;
  /** Added to the default manifest. */
  manifest: Record<string, unknown>;
}

export interface HomeScreenApp extends HomeScreenOptions {
  root: string;
  /** The base path of the app, with a slash at the end. */
  base: string;
}

export interface GeneratedFile {
  type: string;
  /** Makes the content only when it is needed, because the dev server looks here for each request. */
  read(): string | Uint8Array;
}

const manifestFile = "manifest.webmanifest";
const iconFile = "app-icon.png";
export const serviceWorkerFile = "service-worker.js";

/**
 * The screens of the devices that can have a recent iOS, as width, height and pixel ratio.
 * iOS only uses a launch image with exactly the size of the screen.
 */
const phones = [
  [375, 667, 2],
  [414, 896, 2],
  [360, 780, 3],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [414, 896, 3],
  [420, 912, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
  [466, 678, 3],
] as const;

/** These also open in landscape. The first one is the inner screen of the iPhone Duo. */
const tablets = [
  [626, 890, 3],
  [744, 1133, 2],
  [768, 1024, 2],
  [810, 1080, 2],
  [820, 1180, 2],
  [834, 1112, 2],
  [834, 1194, 2],
  [834, 1210, 2],
  [1024, 1366, 2],
  [1032, 1376, 2],
] as const;

interface LaunchImage {
  file: string;
  media: string;
  width: number;
  height: number;
  color: string;
}

/** Like the launch screen of most iOS apps, these are only the background of the first screen. */
export function launchImages(background: LaunchBackground): LaunchImage[] {
  const screens = [
    ...phones.map((screen) => ({ screen, isLandscape: false })),
    ...tablets.flatMap((screen) => [false, true].map((isLandscape) => ({ screen, isLandscape }))),
  ];
  return (["light", "dark"] as const).flatMap((scheme) =>
    screens.map(({ screen: [shortSide, longSide, ratio], isLandscape }) => {
      const [width, height] = isLandscape ? [longSide * ratio, shortSide * ratio] : [shortSide * ratio, longSide * ratio];
      return {
        // the color is in the name, because iOS keeps an image that it already has
        file: `launch/${width}x${height}-${background[scheme].slice(1)}.png`,
        // iOS gives the size of a device in portrait, also when it is in landscape
        media:
          `(device-width: ${shortSide}px) and (device-height: ${longSide}px) and (-webkit-device-pixel-ratio: ${ratio})` +
          ` and (orientation: ${isLandscape ? "landscape" : "portrait"}) and (prefers-color-scheme: ${scheme})`,
        width,
        height,
        color: background[scheme],
      };
    }),
  );
}

/** A PNG with one color. With one bit for each pixel, a full screen is less than a kilobyte. */
export function solidPng(width: number, height: number, color: string): Uint8Array {
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
  };

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // one bit for each pixel, which is an index in the palette
  header.set([1, 3], 8);
  const rows = Buffer.alloc((1 + Math.ceil(width / 8)) * height);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("PLTE", Buffer.from(color.slice(1), "hex")),
    chunk("IDAT", deflateSync(rows, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function readIcon(app: HomeScreenApp): { source: Uint8Array; size: number } {
  const own = join(app.root, app.icon);
  const file = existsSync(own) ? own : fileURLToPath(new URL("./icon.png", import.meta.url));
  const source = readFileSync(file);
  const isPng = source.toString("latin1", 1, 4) === "PNG";
  const [width, height] = isPng ? [source.readUInt32BE(16), source.readUInt32BE(20)] : [0, 0];
  if (!isPng || width !== height || width < 512) {
    throw new Error(`The app icon must be a square PNG of at least 512 by 512 pixels: ${file}`);
  }
  return { source, size: width };
}

/** The name of the app is the title of `index.html`. */
function readName(root: string): string {
  const file = join(root, "index.html");
  const html = existsSync(file) ? readFileSync(file, "utf8") : "";
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1]?.replaceAll("&amp;", "&").trim();
  return title || "App";
}

function createManifest(app: HomeScreenApp): object {
  const name = readName(app.root);
  const { size } = readIcon(app);
  const icon = { src: iconFile, sizes: `${size}x${size}`, type: "image/png" };
  const { light, dark } = app.background;
  return {
    id: app.base,
    name,
    short_name: name,
    start_url: app.base,
    scope: app.base,
    display: "standalone",
    background_color: light,
    theme_color: light,
    color_scheme_dark: { background_color: dark, theme_color: dark },
    icons: [
      { ...icon, purpose: "any" },
      { ...icon, purpose: "maskable" },
    ],
    ...app.manifest,
  };
}

/** The manifest, the icon and the launch images, by their path in the app. */
export function createFiles(app: HomeScreenApp): Map<string, GeneratedFile> {
  const { light, dark } = app.background;
  for (const color of [light, dark]) {
    if (!/^#[\da-f]{6}$/i.test(color)) throw new Error(`The launch background must be a color like #f2f2f7, not ${color}`);
  }

  const files = new Map<string, GeneratedFile>([
    [manifestFile, { type: "application/manifest+json", read: () => JSON.stringify(createManifest(app), null, 2) }],
    [iconFile, { type: "image/png", read: () => readIcon(app).source }],
  ]);
  for (const { file, width, height, color } of launchImages(app.background)) {
    files.set(file, { type: "image/png", read: () => solidPng(width, height, color) });
  }
  return files;
}

export function createTags({ base, background }: HomeScreenApp, isBuild: boolean): HtmlTagDescriptor[] {
  const { light, dark } = background;
  const meta = (name: string, content: string, media?: string): HtmlTagDescriptor => ({
    tag: "meta",
    attrs: { name, content, ...(media && { media }) },
    injectTo: "head",
  });
  const link = (rel: string, file: string, media?: string): HtmlTagDescriptor => ({
    tag: "link",
    attrs: { rel, href: base + file, ...(media && { media }) },
    injectTo: "head",
  });

  const tags = [
    meta("viewport", "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"),
    meta("color-scheme", "light dark"),
    meta("theme-color", light, "(prefers-color-scheme: light)"),
    meta("theme-color", dark, "(prefers-color-scheme: dark)"),
    // the app adds apple-mobile-web-app-status-bar-style itself, because it depends on the version of iOS
    meta("mobile-web-app-capable", "yes"),
    // without the old name too, iOS does not show the launch images
    meta("apple-mobile-web-app-capable", "yes"),
    // iOS makes links of numbers that look like a phone number
    meta("format-detection", "telephone=no"),
    link("manifest", manifestFile),
    link("icon", iconFile),
    link("apple-touch-icon", iconFile),
    ...launchImages(background).map(({ file, media }) => link("apple-touch-startup-image", file, media)),
    // the page has the color of the launch image until the styles are there
    { tag: "style", children: `html{background:light-dark(${light},${dark})}`, injectTo: "head" as const },
  ];
  if (isBuild) tags.push({ tag: "script", children: startScript(base), injectTo: "head" });
  return tags;
}

/** Only for an installed app, so that a website in a browser always comes from the network. */
function startScript(base: string): string {
  return `if (matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches) {
  navigator.serviceWorker?.register(${JSON.stringify(base + serviceWorkerFile)}, { updateViaCache: "none" }).catch(console.error);
  navigator.storage?.persist?.();
}`;
}

/** A regular expression for the paths of a route, relative to the base path. */
export function routePattern(segments: Segment[]): string {
  const parts = segments.map((segment) => {
    if (segment.kind === "rest") return ".+";
    if (segment.kind === "param") return "[^/]+";
    return encodeURIComponent(segment.text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  });
  return `^${parts.join("/")}/?$`;
}

/**
 * Opens an installed app from the cache, so that it starts at once and without a connection.
 * An update downloads while the app is open, and shows the next time that the app starts.
 */
export function createServiceWorker(files: string[], routes: string[], html: string): string {
  const code = files.filter((file) => /\.(js|css)$/.test(file));
  // other files can be large, or not used on this device, such as the font
  const others = files.filter((file) => !code.includes(file) && !/\.(html|map)$/.test(file));
  const version = createHash("sha256").update(JSON.stringify([files, routes, html])).digest("hex").slice(0, 12);

  return `// Generated by the StackUI Vite plugin. Do not edit.
const scope = self.registration.scope;
const prefix = "stackui " + scope + " ";
const cacheName = prefix + ${JSON.stringify(version)};
const toUrl = (file) => new URL(file, scope).href;
const code = ${JSON.stringify(code)}.map(toUrl);
const others = ${JSON.stringify(others)}.map(toUrl);
const routes = ${JSON.stringify(routes)}.map((route) => new RegExp(route));

self.addEventListener("install", (event) => {
  const save = async () => {
    const cache = await caches.open(cacheName);
    await Promise.all(
      [scope, ...code].map(async (url) => {
        const response = await fetch(url, { cache: "reload" });
        // a redirect is most likely a login page
        if (!response.ok || response.redirected) throw new Error("Could not save " + url);
        await cache.put(url, response);
      }),
    );
  };
  event.waitUntil(save());
});

self.addEventListener("activate", (event) => {
  const clean = async () => {
    const old = (await caches.keys()).filter((name) => name.startsWith(prefix) && name !== cacheName);
    await Promise.all(old.map((name) => caches.delete(name)));
  };
  event.waitUntil(clean());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = request.url.split(/[?#]/)[0];

  if (request.mode === "navigate") {
    // other pages of the website still come from the network
    if (!url.startsWith(scope) || !routes.some((route) => route.test(url.slice(scope.length)))) return;
    event.respondWith(fromCache(scope, request));
  } else if (code.includes(url) || others.includes(url)) {
    event.respondWith(fromCache(url, request));
  }
});

async function fromCache(url, request) {
  const cache = await caches.open(cacheName);
  const saved = await cache.match(url, { ignoreVary: true });
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok && others.includes(url)) await cache.put(url, response.clone());
  return response;
}
`;
}
