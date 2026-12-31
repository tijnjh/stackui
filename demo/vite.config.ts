import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { stackui } from "../src/vite.ts";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [stackui()],
  // an app outside this repository imports the package instead
  resolve: { alias: { stackui: fileURLToPath(new URL("../src/index.ts", import.meta.url)) } },
});
