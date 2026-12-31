// Run with the demo on its own port: node test/desktop.mjs http://127.0.0.1:54179
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";

const [url, directory = "evidence", mode] = process.argv.slice(2);
assert(url, "Pass the demo URL as the first argument");
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const errors = [];
const mobile = { width: 390, height: 844 };
const desktop = { width: 1280, height: 820 };

const sizes = {
  desktop, mobile,
  ipad: { width: 1194, height: 834 },
  duo: { width: 951, height: 669 },
  outer: { width: 466, height: 678 },
  portrait: { width: 669, height: 951 },
};

async function capture(format, colorScheme) {
  const platform = ["outer", "portrait"].includes(format) ? "duo" : format;
  const touch = platform !== "desktop";
  const page = await browser.newPage({ viewport: sizes[format], hasTouch: touch, isMobile: touch, colorScheme });
  page.on("pageerror", error => errors.push(error));
  page.setDefaultTimeout(5000);
  const shot = async name => {
    await page.mouse.move(0, 0);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);
    await page.screenshot({ path: directory + "/" + format + "-" + colorScheme + "-" + name + ".png" });
  };
  await page.goto(url);
  const add = page.getByRole("button", { name: "Add todo" });
  await add.waitFor();
  assert.equal(await page.locator(".sui-app").getAttribute("data-platform"), platform);
  await shot("main");
  if (platform === "ipad") {
    await shot("sidebar");
    await page.getByRole("button", { name: "Show tab bar" }).tap();
    await page.getByRole("button", { name: "Show sidebar" }).waitFor();
    await shot("tabs");
  }
  await add.click();
  await page.getByPlaceholder("Title").fill("Review desktop layout");
  await shot("sheet");
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "detached" });
  await page.locator('a[href="/todos/2"]').click();
  await page.getByPlaceholder("Notes").waitFor();
  await shot("detail");
  await page.getByRole("button", { name: "Delete todo" }).click();
  await shot("confirmation");
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "detached" });
  await page.locator('.sui-tab[href="/components"]').click();
  await page.locator('a[href="/components/controls"]').click();
  const prominent = page.getByRole("button", { name: "Prominent" });
  await prominent.waitFor();
  await shot("controls");
  await prominent.click();
  await shot("alert");
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "detached" });
  await page.locator('.sui-tab[href="/settings"]').click();
  await shot("settings");
  await page.close();
  console.log(format, colorScheme, "captured");
}

async function exerciseDesktop() {
  const page = await browser.newPage({ viewport: desktop, reducedMotion: "reduce" });
  page.on("pageerror", error => errors.push(error));
  page.setDefaultTimeout(4000);
  const onPlatform = async platform => page.locator('.sui-app[data-platform="' + platform + '"]').waitFor();
  const button = name => page.getByRole("button", { name, exact: true });
  const tabs = page.locator(".sui-tab");
  const divider = page.getByRole("separator", { name: "Sidebar width" });
  const key = shortcut => page.keyboard.press(shortcut);
  const resize = async (width, platform) => {
    await page.setViewportSize({ width, height: 620 });
    await onPlatform(platform);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  await page.goto(url);
  await onPlatform("desktop");
  await divider.waitFor();
  assert.equal(await button("Back").count(), 0);
  assert.equal(await button("Forward").count(), 0);

  // Golden Gate sidebars meet all three window edges and use a bold selected label.
  const sidebar = page.getByRole("navigation", { name: "Sidebar" });
  assert.deepEqual(await sidebar.boundingBox(), { x: 0, y: 0, width: 144, height: desktop.height });
  assert.equal(await tabs.first().evaluate(el => getComputedStyle(el).fontWeight), "700");
  assert.equal(await sidebar.evaluate(el => getComputedStyle(el).borderRadius), "0px");
  const accent = await tabs.first().evaluate(el => getComputedStyle(el.querySelector("svg")).color);
  assert.notEqual(accent, await tabs.first().evaluate(el => getComputedStyle(el).color));
  await button("Collapse sidebar").click();
  await button("Expand sidebar").waitFor();
  assert.equal((await sidebar.boundingBox()).width, 60);
  await button("Expand sidebar").click();
  await page.setViewportSize(desktop);
  await divider.waitFor();
  const box = await divider.boundingBox();
  await page.mouse.move(box.x + 5, box.y + 32);
  await page.mouse.down();
  await page.mouse.move(box.x + 85, box.y + 32, { steps: 5 });
  await page.mouse.up();
  assert.equal(await divider.getAttribute("aria-valuenow"), "224");
  await divider.press("ArrowLeft");
  assert.equal(await divider.getAttribute("aria-valuenow"), "214");
  await key("Control+Alt+s");
  await button("Expand sidebar").waitFor();
  await button("Expand sidebar").click();
  assert.equal(await divider.getAttribute("aria-valuenow"), "214");

  await tabs.nth(1).click({ button: "right" });
  const menu = page.getByRole("menu");
  await menu.waitFor();
  await page.screenshot({ path: directory + "/desktop-light-menu.png" });
  await key("ArrowDown");
  assert.equal(await page.locator(":focus").textContent(), "Open in New Tab");
  await key("Escape");
  assert.equal(await page.locator(":focus").getAttribute("href"), "/components");
  await key("Shift+F10");
  await menu.waitFor();
  await key("Enter");
  await page.waitForURL("**/components");
  await page.locator('a[href="/components/controls"]').waitFor();
  assert(await tabs.nth(1).evaluate(el => el === document.activeElement));
  await page.locator('a[href="/components/controls"]').click();
  await page.waitForURL("**/components/controls");
  await page.getByPlaceholder("Name").waitFor();
  await button("Back").click();
  await page.waitForURL("**/components");
  await page.locator('a[href="/components/controls"]').waitFor();
  await button("Forward").click();
  await page.waitForURL("**/components/controls");
  await page.getByPlaceholder("Name").waitFor();
  await key("Control+[");
  await page.waitForURL("**/components");
  await page.locator('a[href="/components/controls"]').waitFor();
  await key("Control+]");
  await page.waitForURL("**/components/controls");
  await page.getByPlaceholder("Name").waitFor();
  console.log("Sidebar drag, keyboard resize, collapse, context menu and toolbar history passed");

  const name = page.getByPlaceholder("Name");
  await name.fill("Desktop draft");
  await key("Enter");
  assert(await name.evaluate(el => document.activeElement === el));
  await key("Control+3");
  assert.equal(new URL(page.url()).pathname, "/components/controls");
  await page.getByRole("switch").press("Space");
  await page.getByRole("slider").press("ArrowRight");
  await button("Increase").press("ArrowUp");
  await page.getByText("Guests: 3").waitFor();
  const select = page.getByRole("combobox");
  await select.selectOption({ label: "L" });
  assert(await page.getByRole("radio", { name: "L", exact: true }).isChecked());
  await page.getByRole("radio", { name: "L", exact: true }).press("ArrowLeft");
  assert.equal(await select.evaluate(el => el.selectedOptions[0].textContent), "M");
  await select.click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: directory + "/desktop-light-picker.png" });
  await key("Escape");
  await resize(1120, "desktop");
  const scroller = page.locator(".sui-page:not(.sui-page-hidden) .sui-list");
  await name.focus();
  await scroller.evaluate(el => { el.scrollTop = 137; });
  const edge = page.locator(".sui-page:not(.sui-page-hidden) .sui-bar-edge-visible");
  await edge.waitFor();
  assert.equal(await edge.evaluate(el => getComputedStyle(el).borderBottomWidth), "1px");
  await page.waitForTimeout(250);
  await page.screenshot({ path: directory + "/desktop-scrolled.png" });
  const field = await name.elementHandle();
  const results = [];
  for (const [width, platform] of [[390, "mobile"], [600, "duo"], [900, "ipad"], [1120, "desktop"]]) {
    await resize(width, platform);
    assert.equal(new URL(page.url()).pathname, "/components/controls");
    assert.equal(await name.inputValue(), "Desktop draft");
    assert(await field.evaluate(el => el.isConnected && document.activeElement === el));
    assert.equal(await page.getByRole("switch").isChecked(), false);
    assert.equal(await page.getByRole("slider").inputValue(), "0.41");
    assert(await page.getByText("Guests: 3").isVisible());
    const top = await scroller.evaluate(el => el.scrollTop);
    results.push({ width, platform, top });
    assert.equal(top, 137);
  }
  console.log("Unchanged route, field identity, focus, draft, switch, slider and stepper. Scroll from 137px:", results);
  assert.equal(await divider.getAttribute("aria-valuenow"), "214");
  await button("Collapse sidebar").click();
  await page.screenshot({ path: directory + "/desktop-compact.png" });
  await button("Expand sidebar").click();
  await resize(1120, "desktop");
  await tabs.nth(0).click();
  await button("Add todo").click();
  const dialog = page.getByRole("dialog", { name: "New todo" });
  await dialog.waitFor();
  await page.getByPlaceholder("Title").fill("Resize test");
  await resize(390, "mobile");
  await resize(1120, "desktop");
  assert.equal(await page.getByPlaceholder("Title").inputValue(), "Resize test");
  await key("Enter");
  await dialog.waitFor({ state: "detached" });
  await page.getByText("Resize test").click();
  await page.getByPlaceholder("Notes").waitFor();
  await button("Delete todo").click();
  const confirmation = page.getByRole("alertdialog", { name: "Delete this todo?" });
  await confirmation.waitFor();
  assert.equal(await page.locator(":focus").textContent(), "Cancel");
  await resize(390, "mobile");
  assert.equal(await button("Cancel").count(), 0);
  await resize(1120, "desktop");
  await key("Control+.");
  await confirmation.waitFor({ state: "detached" });
  assert(await button("Delete todo").evaluate(el => el === document.activeElement));
  await button("Delete todo").click();
  await confirmation.getByRole("button", { name: "Delete todo" }).click();
  await page.waitForURL(new URL("/", url).href);
  await page.getByText("Resize test").waitFor({ state: "detached" });
  await key("Control+3");
  await page.waitForURL("**/settings");
  await page.getByRole("switch", { name: "Show completed todos" }).waitFor();
  assert.equal(await button("Forward").count(), 0);
  await page.getByRole("radio", { name: "Dark" }).press("Space");
  await page.getByRole("combobox").selectOption({ label: "Purple" });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(250);
  assert.notEqual(accent, await tabs.first().evaluate(el => getComputedStyle(el.querySelector("svg")).color));
  await page.screenshot({ path: directory + "/desktop-custom-accent.png" });
  console.log("Sheet and confirmation survived resize. Keyboard dismissal, focus return, save/delete and forward reset passed");
  await page.close();
}

async function exerciseTouch() {
  const page = await browser.newPage({ viewport: sizes.ipad, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  page.on("pageerror", error => errors.push(error));
  page.setDefaultTimeout(4500);
  const tabs = page.locator(".sui-tab");
  const bar = page.locator(".sui-tab-bar");
  const button = name => page.getByRole("button", { name, exact: true });
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const resize = async (viewport, platform, vertical) => {
    await page.setViewportSize(viewport);
    await page.locator('.sui-app[data-platform="' + platform + '"]').waitFor();
    await settle();
    const box = await bar.boundingBox();
    assert.equal(box.height > box.width, vertical);
    if (vertical && platform === "duo") {
      assert(box.x > viewport.width - 90);
      assert(box.y + box.height <= viewport.height);
      const tools = page.locator(".sui-bar:not(.sui-page-hidden, dialog *) button");
      for (const tool of await tools.all()) {
        const rect = await tool.boundingBox();
        assert(rect.y + rect.height <= box.y && rect.x > viewport.width - 90);
      }
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
  };
  await page.goto(url);
  // A landscape iPad starts with the sidebar.
  await button("Show tab bar").tap();
  await button("Show sidebar").waitFor();
  assert.equal(await page.locator(".sui-splitter").count(), 0);
  assert((await bar.boundingBox()).y < 40);
  assert(await page.getByRole("heading", { name: "Todos" }).isVisible());
  await button("Show sidebar").tap();
  await page.getByRole("navigation", { name: "Sidebar" }).waitFor();
  assert.equal((await bar.boundingBox()).height, sizes.ipad.height);
  await tabs.nth(0).press("ArrowDown");
  assert(await tabs.nth(1).evaluate(el => el === document.activeElement));
  await tabs.nth(1).tap();
  await page.locator('a[href="/components/controls"]').tap();
  const field = page.getByPlaceholder("Name");
  await field.fill("Fold draft");
  const original = await field.elementHandle();
  const list = page.locator(".sui-page:not(.sui-page-hidden) .sui-list");
  await list.evaluate(el => { el.scrollTop = 90; });
  const offsets = [];
  for (const [size, platform, vertical] of [
    [{ width: 440, height: 834 }, "mobile", false],
    [sizes.ipad, "ipad", true],
    [sizes.outer, "duo", true], [sizes.duo, "duo", true], [sizes.portrait, "duo", false],
    [{ width: 382, height: 580 }, "duo", true], [{ width: 594, height: 368 }, "duo", true],
    [{ width: 669, height: 867 }, "duo", false], [{ width: 951, height: 585 }, "duo", true],
    [sizes.outer, "duo", true],
  ]) {
    await resize(size, platform, vertical);
    assert.equal(await field.inputValue(), "Fold draft");
    assert(await original.evaluate(el => el.isConnected && document.activeElement === el));
    assert.equal(new URL(page.url()).pathname, "/components/controls");
    assert.equal(await tabs.nth(1).getAttribute("aria-current"), "page");
    offsets.push(await list.evaluate(el => el.scrollTop));
  }
  console.log("iPad sidebar, compact window, Duo outer/inner, rotation and Safari sizes kept the focused field, draft, route and tab. Scroll offsets:", offsets);
  // The browser anchors the content once, because the phone has a large title above it.
  assert(offsets[0] >= 90 && offsets.every(offset => offset === offsets[0]));
  await tabs.nth(1).press("ArrowUp");
  assert(await tabs.first().evaluate(el => el === document.activeElement));
  const first = await tabs.first().boundingBox();
  const last = await tabs.last().boundingBox();
  await page.mouse.move(first.x + 12, first.y + 24);
  await page.mouse.down();
  await page.mouse.move(last.x + 12, last.y + 24, { steps: 6 });
  await page.mouse.up();
  await page.waitForURL("**/settings");
  await tabs.first().tap();
  await button("Add todo").tap();
  const title = page.getByPlaceholder("Title");
  await title.fill("Sheet draft");
  const dialog = page.locator("dialog");
  await resize(sizes.duo, "duo", true);
  const session = await page.context().newCDPSession(page);
  const pose = async (folded, portrait = false) => {
    const { width, height } = portrait ? sizes.portrait : sizes.duo;
    await session.send("Emulation.setDeviceMetricsOverride", {
      width, height, screenWidth: width, screenHeight: height, deviceScaleFactor: 1, mobile: true,
      displayFeature: folded ? { orientation: portrait ? "horizontal" : "vertical", offset: 461, maskLength: 29 } : undefined,
      devicePosture: { type: folded ? "folded" : "continuous" },
    });
    await settle();
  };
  const panel = dialog.locator(".sui-panel");
  // Playwright's viewport override during page.screenshot clears CDP display features.
  const foldedShot = async name => {
    await page.waitForTimeout(450);
    assert(await page.evaluate(() => matchMedia("(horizontal-viewport-segments: 2)").matches));
    const { data } = await session.send("Page.captureScreenshot", { format: "png" });
    await writeFile(directory + "/duo-folded-" + name + ".png", Buffer.from(data, "base64"));
  };
  await pose(true);
  assert(await page.evaluate(() => matchMedia("(horizontal-viewport-segments: 2)").matches));
  const sheet = await panel.boundingBox();
  assert(sheet.x + sheet.width <= 461);
  await foldedShot("sheet");
  await pose(true, true);
  assert((await panel.boundingBox()).y >= 490);
  await pose(false);
  assert((await panel.boundingBox()).width > 461);
  assert.equal(await title.inputValue(), "Sheet draft");
  await button("Cancel").tap();
  await dialog.waitFor({ state: "detached" });
  await pose(true);
  const sections = page.locator(".sui-page:not(.sui-page-hidden) .sui-section");
  const left = await sections.first().boundingBox();
  const right = await sections.nth(1).boundingBox();
  assert(left.x + left.width <= 461 && right.x >= 490);
  await foldedShot("main");
  await page.locator('a[href="/todos/2"]').tap();
  await button("Delete todo").tap();
  await page.waitForTimeout(300);
  const confirm = await panel.boundingBox();
  assert(confirm.x + confirm.width <= 461);
  await foldedShot("confirmation");
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await pose(false);
  await page.keyboard.press("Control+[");
  await page.waitForURL(new URL("/", url).href);
  console.log("Duo vertical scrubbing, keyboard back, live sheet across both fold axes, separated sections and confirmation passed");
  await page.close();
}

try {
  if (!mode || mode === "flow") {
    await exerciseDesktop();
    await exerciseTouch();
  }
  const platforms = mode === "flow" ? [] : mode ? [mode] : Object.keys(sizes);
  await Promise.all(platforms.flatMap(platform => ["light", "dark"].map(theme => capture(platform, theme))));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
