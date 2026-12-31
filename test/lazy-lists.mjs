// Run with node test/lazy-lists.mjs after installing Playwright Chromium.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";

const screen = { width: 390, height: 844 };
const server = await createServer({ configFile: false, server: { host: "127.0.0.1", port: 0, hmr: false } });
let browser;
let checks = 0;

/** Runs `test` on a new page with a view of test/fixtures/feed.ts. */
async function check(name, { view = "list", count = 5000, platform = "mobile", dir = "ltr", ...options }, test) {
  const page = await browser.newPage({ viewport: screen, ...options });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/fixture.html", route =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html dir="${dir}"><meta name="viewport" content="width=device-width"><style>body{margin:0}</style><div id="app"></div>`,
    }),
  );
  await page.goto(new URL("/fixture.html", server.resolvedUrls.local[0]).href);
  await page.evaluate(async ({ view, count, platform }) => {
    // an observer that sees its own changes gives an error on the window, but not an exception
    window.errors = [];
    window.addEventListener("error", ({ message }) => errors.push(message));
    const { makePosts, mount, withAnimation } = await import("/test/fixtures/feed.ts");
    const { feed } = mount(view, makePosts(count), platform);
    const scroller = document.querySelector(".sui-scroll, .sui-scroll-x");
    const isHorizontal = view === "horizontal";
    const frames = async (count = 3) => {
      while (count-- > 0) await new Promise(requestAnimationFrame);
    };
    const texts = () => [...scroller.querySelectorAll(".sui-text")].filter(el => el.textContent.startsWith("Post "));
    const numberOf = el => Number(el.textContent.slice(5));
    Object.assign(window, {
      feed, makePosts, withAnimation, scroller, frames,
      numbers: () => texts().map(numberOf),
      scrollBy: distance => (isHorizontal ? (scroller.scrollLeft += distance) : (scroller.scrollTop += distance)),
      /** Waits for the end of the scroll. */
      scrollTo: async offset => {
        scroller[isHorizontal ? "scrollLeft" : "scrollTop"] = offset;
        await new Promise(resolve => setTimeout(resolve, 250));
      },
      /** The position on the screen of each post that is on the screen. */
      visible: () => {
        const box = scroller.getBoundingClientRect();
        const [start, end] = isHorizontal ? ["left", "right"] : ["top", "bottom"];
        return new Map(
          texts()
            .map(el => [numberOf(el), el.getBoundingClientRect()])
            .filter(([, rect]) => rect[end] > box[start] && rect[start] < box[end])
            .map(([number, rect]) => [number, rect[start] - box[start]]),
        );
      },
      /** How far a post is from where it should be, after a scroll of `distance`. */
      shiftSince: (before, distance = 0) => {
        const after = visible();
        const both = [...before.keys()].filter(number => after.has(number));
        if (!both.length) return Infinity;
        return Math.max(...both.map(number => Math.abs(after.get(number) - before.get(number) + distance)));
      },
      post: id => document.querySelector(`[data-post="${id}"]`),
      press: (id, text, index = 0) => [...post(id).querySelectorAll("button")].filter(el => el.textContent.startsWith(text))[index].click(),
    });
    await frames();
  }, { view, count, platform });
  try {
    await test(page);
    assert.deepEqual([...errors, ...(await page.evaluate(() => window.errors))], []);
  } catch (error) {
    throw new Error(name, { cause: error });
  }
  await page.close();
  checks++;
}

try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });

  // the most posts that can be in the document: four screens, and rows of one line are 39px on a desktop
  const most = { list: 45, form: 45, stack: 45, horizontal: 25, labels: 130, sections: 130 };
  for (const platform of ["mobile", "duo", "ipad", "desktop"]) {
    for (const view of Object.keys(most)) {
      for (const dir of view === "horizontal" ? ["ltr", "rtl"] : ["ltr"]) {
        await check(`${view} of 5000 rows, ${platform} ${dir}`, { view, platform, dir }, async page => {
          const result = await page.evaluate(async () => {
            let count = numbers().length;
            const isBlank = [visible().size === 0];
            const first = numbers()[0];
            const sign = getComputedStyle(scroller).direction === "rtl" && scroller.matches(".sui-scroll-x") ? -1 : 1;
            const see = () => {
              count = Math.max(count, numbers().length);
              isBlank.push(visible().size === 0);
            };
            for (let step = 0; step < 40; step++) {
              scrollBy(700 * sign);
              await frames(1);
              see();
            }
            await scrollTo(1e9 * sign);
            see();
            const last = Math.max(...numbers());
            const horizontal = scroller.matches(".sui-scroll-x");
            const rest = horizontal
              ? scroller.scrollWidth - scroller.clientWidth - Math.abs(scroller.scrollLeft)
              : scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
            await scrollTo(0);
            see();
            return { count, first, last, rest, blanks: isBlank.filter(Boolean).length, top: visible().has(first) };
          });
          assert.ok(result.count <= most[view], `${result.count} posts in the document`);
          assert.equal(result.blanks, 0);
          assert.equal(result.first, 0);
          assert.equal(result.last, 4999);
          assert.ok(Math.abs(result.rest) <= 1, `${result.rest}px left at the end`);
          assert.ok(result.top);
        });
      }
    }
  }

  for (const view of ["list", "form", "stack", "sections", "horizontal"]) {
    await check(`${view} does not jump`, { view }, async page => {
      const { worst, writes } = await page.evaluate(async () => {
        const property = scroller.matches(".sui-scroll-x") ? "scrollLeft" : "scrollTop";
        const { get, set } = Object.getOwnPropertyDescriptor(Element.prototype, property);
        // to the middle, so nothing above it has a known height
        await scrollTo((property === "scrollTop" ? scroller.scrollHeight : scroller.scrollWidth) / 2);

        // each step is a scroll of its own, but for a finger it is one scroll until the last event
        const continueScroll = event => event.stopImmediatePropagation();
        window.addEventListener("scrollend", continueScroll, true);
        // a write during a scroll stops the momentum of a finger in Safari
        let writes = 0;
        Object.defineProperty(scroller, property, {
          configurable: true,
          get() {
            return get.call(this);
          },
          set(value) {
            writes++;
            set.call(this, value);
          },
        });
        let worst = 0;
        for (const distance of [-120, 90, -300]) {
          for (let step = 0; step < 60; step++) {
            const before = visible();
            set.call(scroller, get.call(scroller) + distance);
            await frames(1);
            worst = Math.max(worst, shiftSince(before, distance));
          }
        }
        const during = writes;
        // the end of the scroll corrects the scroll position, and what is on the screen stays
        const before = visible();
        window.removeEventListener("scrollend", continueScroll, true);
        scroller.dispatchEvent(new Event("scrollend"));
        await frames();
        return { worst: Math.max(worst, shiftSince(before)), writes: during };
      });
      assert.ok(worst < 1.5, `moved ${worst}px`);
      assert.equal(writes, 0);
    });
  }

  await check("a row keeps its state", {}, async page => {
    await page.evaluate(async () => {
      press(2, "Likes");
      press(2, "Likes");
      press(2, "Open");
      press(2, "Likes", 1);
      await scrollTo(600);
      feed.appeared.length = feed.disappeared.length = 0;
    });
    await page.locator('[data-post="3"] input').fill("a note");
    const state = await page.evaluate(async () => {
      const read = () => post(2) && [...post(2).querySelectorAll("button")].map(el => el.textContent);
      document.activeElement.blur();
      const before = read();
      const height = post(2).offsetHeight;
      await scrollTo(100_000);
      const away = read();
      const disappeared = feed.disappeared.includes(2);
      await scrollTo(0);
      const after = read();
      press(2, "Likes", 1);
      return { before, away, disappeared, after, last: read(), sameHeight: post(2).offsetHeight === height, note: post(3).querySelector("input").value, appeared: feed.appeared.filter(id => id === 2).length };
    });
    assert.deepEqual(state.before.slice(0, 3), ["Likes 2", "Open", "Likes 1"]);
    assert.equal(state.away, null);
    assert.ok(state.disappeared);
    assert.deepEqual(state.after, state.before);
    assert.equal(state.last[2], "Likes 2");
    assert.ok(state.sameHeight);
    assert.equal(state.note, "a note");
    assert.equal(state.appeared, 1);
  });

  for (const isAnimated of [false, true]) {
    await check(`changes above the screen, ${isAnimated ? "with" : "without"} animation`, {}, async page => {
      const moves = await page.evaluate(async isAnimated => {
        const change = async posts => {
          const before = visible();
          const assign = () => (feed.posts = posts(feed.posts));
          let worst = 0;
          if (isAnimated) withAnimation(assign);
          else assign();
          for (let frame = 0; frame < 45; frame++) {
            worst = Math.max(worst, shiftSince(before));
            await frames(1);
          }
          return worst;
        };
        await scrollTo(20_000);
        // the title of the row before it can be above the screen, and the rest of that row not
        const first = visible().keys().next().value - 1;
        return [
          await change(posts => [...makePosts(30, 10_000), ...posts]),
          await change(posts => posts.filter(({ id }) => id > 40)),
          // right above the screen, where the rows exist
          await change(posts => posts.filter(({ id }) => id !== first - 1 && id !== first - 2)),
          await change(posts => posts.flatMap(post => (post.id === first ? [...makePosts(3, 20_000), post] : [post]))),
        ];
      }, isAnimated);
      for (const move of moves) assert.ok(move < 1, `moved ${moves}`);
    });
  }

  await check("changes at the top and of the order", {}, async page => {
    const result = await page.evaluate(async () => {
      feed.posts = [...makePosts(2, 10_000), ...feed.posts];
      await frames();
      const top = { offset: scroller.scrollTop, numbers: numbers().slice(0, 3) };
      press(0, "Likes");
      feed.posts = feed.posts.toReversed();
      await frames();
      const reversed = { offset: scroller.scrollTop, numbers: numbers().slice(0, 3) };
      feed.posts = feed.posts.toReversed();
      await frames();
      const likes = post(0).querySelector("button").textContent;
      feed.posts = makePosts(3);
      await frames();
      const few = numbers();
      feed.posts = [];
      await frames();
      return { top, reversed, likes, few, none: numbers() };
    });
    assert.deepEqual(result.top, { offset: 0, numbers: [10_000, 10_001, 0] });
    assert.deepEqual(result.reversed, { offset: 0, numbers: [4999, 4998, 4997] });
    assert.equal(result.likes, "Likes 1");
    assert.deepEqual(result.few, [0, 1, 2]);
    assert.deepEqual(result.none, []);
  });

  await check("a field keeps the focus far from the screen", {}, async page => {
    const field = page.locator('[data-post="1"] input');
    await field.click();
    await page.keyboard.type("hello ");
    const before = await page.evaluate(async () => {
      await scrollTo(50_000);
      return [...visible().keys()];
    });
    assert.ok(before[0] > 100);
    assert.ok(await field.evaluate(el => el === document.activeElement));
    await page.keyboard.type("world");
    assert.equal(await field.inputValue(), "hello world");
    const gone = await page.evaluate(async () => {
      document.activeElement.blur();
      await scrollTo(60_000);
      return post(1) === null;
    });
    assert.ok(gone);
  });

  await check("swipe actions of a row that was away", {}, async page => {
    await page.evaluate(async () => {
      await scrollTo(50_000);
      await scrollTo(0);
    });
    const { x, y, width } = await page.locator(".sui-row").nth(1).boundingBox();
    await page.mouse.move(x + width - 20, y + 12);
    await page.mouse.down();
    await page.mouse.move(x + width - 130, y + 12, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(700);
    // a click on a locator can scroll
    const button = await page.locator(".sui-row").nth(1).getByText("Delete").boundingBox();
    await page.mouse.click(button.x + 10, button.y + 5);
    await page.waitForFunction(() => !post(1), null, { timeout: 3000 });
    assert.deepEqual(await page.evaluate(() => [feed.posts.length, ...numbers().slice(0, 3)]), [4999, 0, 2, 3]);
  });

  await check("an endless feed", { view: "endless", count: 20 }, async page => {
    const { counts, last } = await page.evaluate(async () => {
      const counts = [];
      for (let step = 0; step < 4; step++) {
        await scrollTo(scroller.scrollTop + 600);
        counts.push(feed.posts.length);
      }
      await scrollTo(1e9);
      return { counts, last: Math.max(...numbers()) };
    });
    // the next posts load when the last one is near the screen, and not all at once
    assert.deepEqual(counts, [...counts].sort((a, b) => a - b));
    assert.ok(counts[0] < 100 && counts.at(-1) > counts[0], `${counts}`);
    assert.ok(last > counts.at(-1));
  });

  await check("search", { view: "app" }, async page => {
    const field = page.locator('input[type="search"]').first();
    await field.fill("499");
    // 499, 1499, 2499, 3499, 4499 and 4990 to 4999
    await page.waitForFunction(() => numbers().includes(499) && numbers().includes(4499));
    assert.deepEqual(await page.evaluate(() => numbers().slice(0, 6)), [499, 1499, 2499, 3499, 4499, 4990]);
    await field.fill("");
    await page.waitForFunction(() => numbers()[1] === 1);
    assert.ok((await page.evaluate(() => numbers().length)) <= most.list);
  });

  await check("pull to refresh", { view: "app", hasTouch: true, isMobile: true }, async page => {
    await page.evaluate(async () => {
      await scrollTo(30_000);
      await scrollTo(0);
    });
    const client = await page.context().newCDPSession(page);
    const touch = (type, y) => client.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: 200, y }] });
    await touch("touchStart", 300);
    for (let y = 320; y <= 640; y += 20) {
      await touch("touchMove", y);
      await page.waitForTimeout(16);
    }
    await touch("touchEnd");
    await page.waitForFunction(() => feed.refreshed === 1, null, { timeout: 3000 });
    assert.equal(await page.evaluate(() => numbers()[0]), 0);
  });

  console.log(`${checks} checks passed`);
} finally {
  await browser?.close();
  await server.close();
}
