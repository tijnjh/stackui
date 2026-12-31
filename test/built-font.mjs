// Exercise tsc's output directly. Vitest transforms the source with a different compiler.
import assert from "node:assert/strict";
import { Font } from "../dist/style.js";

assert.ok(Font.Body instanceof Font);
assert.ok(Font.Title.bold() instanceof Font);
