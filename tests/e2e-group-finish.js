const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({ fixedTime: new Date(2026, 4, 1, 12, 38) });
  page.setDefaultTimeout(5000);
  try {
    await page.evaluate(async () => {
      for (const date of [localDateValue(), nextLocalDate()]) {
        const members = [30, null, null].map((durationMinutes, position) =>
          createTask({ title: "Task " + position, position, durationMinutes, dueDate: date }));
        await taskDb.putMany(members);
        await settingsDb.saveTodayLayout({ date, groups: [{ id: "blue", color: "#3A7BD5",
          taskIds: members.map(item => item.id), collapsed: true }], items: [{ type: "group", id: "blue" }] }, date);
      }
      await refresh();
    });
    const select = () => page.evaluate(() => selectTodayGroup("blue"));
    const clock = page.locator("#estimate-group");
    const total = page.locator("#task-list .today-group-duration");
    const expectTime = text => total.filter({ hasText: text }).waitFor();
    await page.click("#nav-today");
    await expectTime("30 хв");
    await select();
    await clock.click();
    await page.click(".group-estimate .primary");
    await page.locator(".group-estimate input").first().fill("21");
    await page.click(".group-estimate header button");
    await clock.click();
    await page.click(".group-estimate form > button:last-child");
    await expectTime("13:15");
    await select();
    await clock.click();
    await page.click(".group-estimate .primary");
    assert.equal(await page.locator(".group-estimate input").count(), 2);
    await page.locator(".group-estimate input").first().fill("12");
    await page.locator(".group-estimate section").last().locator("button").last().click();
    await page.click(".group-estimate .primary");
    await expectTime("13:32");
    await page.clock.setFixedTime(new Date(2026, 4, 1, 13, 0));
    await page.reload();
    await page.click("#nav-today");
    await expectTime("13:32");
    assert.equal(await total.locator("small").isVisible(), false);
    await page.click(".today-group-toggle");
    await total.locator("small").waitFor();
    assert.equal(await total.locator("small").textContent(), "(47 хв)");
    await page.locator(".swipe-row").filter({ hasText: "Task 0" }).locator(".toggle").first().click();
    await expectTime("13:22");
    await page.click("#toast-action");
    await expectTime("13:32");
    await select();
    await clock.click({ delay: 700 });
    await total.locator("svg").waitFor({ state: "detached" });
    await expectTime("47 хв");
    await page.click("#day-switch");
    await expectTime("30 хв");
    await select();
    assert.equal(await clock.isVisible(), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})();
