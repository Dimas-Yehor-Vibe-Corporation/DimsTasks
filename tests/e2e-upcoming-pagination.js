const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({
    initScript: () => {
      const RealDate = Date;
      const now = new RealDate(2026, 0, 31, 12).getTime();
      window.Date = class extends RealDate {
        constructor(...args) { super(...(args.length ? args : [now])); }
        static now() { return now; }
      };
    }
  });
  try {
    const nav = page.locator("#nav-upcoming");
    const feed = page.locator("#upcoming-feed");
    const day = date => feed.locator('.upcoming-feed-day[data-date="' + date + '"]');
    const dates = () => feed.locator(".upcoming-feed-day").evaluateAll(days => days.map(day => day.dataset.date));
    const past = feed.getByRole("button", { name: "Завантажити попередній тиждень" });
    const future = feed.getByRole("button", { name: "Завантажити наступний місяць" });
    const offset = async date => (await day(date).boundingBox()).y - (await feed.boundingBox()).y;
    const assertRange = async (start, end, count) => {
      const actual = await dates();
      assert.equal(actual[0], start);
      assert.equal(actual.at(-1), end);
      assert.equal(actual.length, count);
      assert.equal(new Set(actual).size, count);
    };
    await page.evaluate(async () => {
      for (const [title, dueDate] of [["Учорашнє", "2026-01-30"], ["Далеке", "2026-04-30"]])
        await taskDb.put(createTask({ title, dueDate, listId: INBOX_LIST_ID }));
      await refresh();
    });
    await nav.click();
    await day("2026-01-31").waitFor();
    await assertRange("2026-01-31", "2026-02-28", 29);
    assert.equal(await past.evaluate(button => getComputedStyle(button).opacity), "0");

    await feed.hover();
    await page.mouse.wheel(0, -240);
    await page.waitForFunction(() => document.querySelector("#upcoming-past-page").classList.contains("revealed"));
    assert.equal(await dates().then(dates => dates.length), 29);
    const initialOffset = await offset("2026-01-31");
    await past.click();
    await assertRange("2026-01-24", "2026-02-28", 36);
    assert.ok(Math.abs(await offset("2026-01-31") - initialOffset) <= 1);
    await day("2026-01-30").getByText("Учорашнє").waitFor();

    await past.scrollIntoViewIfNeeded();
    const pastOffset = await offset("2026-01-24");
    await past.click();
    await assertRange("2026-01-17", "2026-02-28", 43);
    assert.ok(Math.abs(await offset("2026-01-24") - pastOffset) <= 1);
    assert.equal(await feed.locator('.upcoming-feed-day[data-date="2026-01-17"] .task-card').count(), 0);

    for (const [anchor, end, count] of [["2026-02-28", "2026-03-31", 74], ["2026-03-31", "2026-04-30", 104]]) {
      await future.scrollIntoViewIfNeeded();
      const before = await offset(anchor);
      await future.click();
      await assertRange("2026-01-17", end, count);
      assert.ok(Math.abs(await offset(anchor) - before) <= 1);
    }
    await day("2026-04-30").getByText("Далеке").waitFor();

    await page.locator("#upcoming-month").click();
    await page.locator("#upcoming-calendar-backdrop").waitFor();
    await page.locator("#upcoming-calendar-cancel").click();
    await page.locator("#upcoming-calendar-backdrop").waitFor({ state: "hidden" });
    await assertRange("2026-01-17", "2026-04-30", 104);

    await page.reload({ waitUntil: "networkidle" });
    await nav.click();
    await day("2026-01-31").waitFor();
    await assertRange("2026-01-31", "2026-02-28", 29);
    assert.equal(await page.evaluate(async () => (await taskDb.all()).filter(task => ["Учорашнє", "Далеке"].includes(task.title)).length), 2);

    // Compress the days to exercise both controls without a scrollable feed.
    await page.addStyleTag({ content: ".upcoming-feed-day h2[role=button] { min-height:0; padding:0; font-size:8px; }" });
    assert.equal(await feed.evaluate(element => element.scrollHeight <= element.clientHeight), true);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.locator("#upcoming-expand").focus();
    await page.keyboard.press("Tab");
    // Chrome can focus the scroll container before its first control.
    if (await feed.evaluate(element => element === document.activeElement)) await page.keyboard.press("Tab");
    assert.equal(await past.evaluate(button => button === document.activeElement && getComputedStyle(button).animationName === "none"), true);
    await page.keyboard.press("Enter");
    await assertRange("2026-01-24", "2026-02-28", 36);
    await future.click();
    await assertRange("2026-01-24", "2026-03-31", 67);
    assert.deepEqual(errors, []);
    console.log("Upcoming pagination scenario passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
