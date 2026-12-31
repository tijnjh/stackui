// Run with node test/list-layout.mjs after installing Playwright Chromium.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

const server = await createServer({ configFile: false, server: { host: "127.0.0.1", port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/fixture.html", route => route.fulfill({ contentType: "text/html", body: '<div id="app"></div>' }));
  await page.goto(new URL("/fixture.html", server.resolvedUrls.local[0]).href);
  for (const platform of ["mobile", "duo", "ipad", "desktop"]) {
    const metrics = await page.evaluate(async platform => {
      const { App, Button, ButtonStyle, ControlSize, Font, HStack, List, Spacer, Text, VStack } = await import("/src/index.ts");
      const button = () => Button(HStack(Text("Author"), Text("Now"), Spacer()), () => {}).buttonStyle(ButtonStyle.Plain);
      const unmount = App(List(
        VStack(button(), Text("Body"), Text("Body").font(Font.Body))
          .element(el => { el.style.marginInlineStart = "48px"; }),
        VStack(button().controlSize(ControlSize.Small)),
        VStack(button()),
        Button("Row", () => {}),
      ), { platform }).mount("#app");
      const app = document.querySelector(".sui-app");
      if (platform !== "desktop") app.style.setProperty("--sui-larger-text", "4px");
      await document.fonts.ready;
      const [row, compact, single, action] = app.querySelectorAll(".sui-row");
      const stack = row.firstElementChild;
      const [header, body, styled] = stack.children;
      const inset = parseFloat(getComputedStyle(row).paddingInlineEnd);
      const endGap = () => row.getBoundingClientRect().right - stack.getBoundingClientRect().right;
      const gap = endGap();
      row.dir = "rtl";
      const rtlGap = stack.getBoundingClientRect().left - row.getBoundingClientRect().left;
      const result = {
        gap, rtlGap, inset,
        height: header.offsetHeight,
        small: compact.querySelector("button").offsetHeight,
        single: single.offsetHeight,
        rowHeight: action.offsetHeight,
        padding: parseFloat(getComputedStyle(row).paddingTop),
        textOffset: getComputedStyle(header.querySelectorAll(".sui-text")[1]).marginTop,
        body: getComputedStyle(body).fontSize,
        styled: getComputedStyle(styled).fontSize,
      };
      unmount();
      return result;
    }, platform);
    assert.equal(metrics.gap, metrics.inset, platform);
    assert.equal(metrics.rtlGap, metrics.inset, platform);
    assert.equal(metrics.textOffset, "0px", platform);
    assert.equal(metrics.body, metrics.styled, platform);
    assert.ok(metrics.small < 44, platform);
    if (platform === "desktop") {
      assert.ok(metrics.height < 44, platform);
    } else {
      assert.ok(metrics.height >= 44, platform);
      assert.equal(metrics.styled, "21px", platform);
      assert.equal(metrics.padding, 4, platform);
      assert.equal(metrics.single, 52, platform);
      assert.ok(metrics.rowHeight >= 52, platform);
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
