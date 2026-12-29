const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  page.setDefaultTimeout(8000);
  try {
    const dates = await page.evaluate(async () => {
      await settingsDb.setShowEarliestGroupTime(false);
      showEarliestGroupTime = false;
      const dates = [localDateValue(), nextLocalDate()];
      for (const [index, date] of dates.entries()) {
        const tasks = ["a", "b", "c"].map((id, position) => createTask({ position: index * 3 + position, id: id + index, title: id + index, dueDate: date,
          durationMinutes: { a: 30, b: 80, c: 15 }[id], dueTime: "14:00" }));
        await taskDb.putMany(tasks);
        await settingsDb.saveTodayLayout({ date, groups: [
          { id: "blue", color: "#3A7BD5", title: null, collapsed: false, taskIds: ["a" + index, "b" + index] },
          { id: "orange", color: "#E05A3A", title: null, collapsed: true, taskIds: ["c" + index] }
        ], items: [{ type: "group", id: "blue" }, { type: "group", id: "orange" }] }, date);
      }
      await refresh();
      return dates;
    });
    await page.click("#nav-today");
    const before = await page.evaluate(() => taskDb.all());
    for (const [index, date] of dates.entries()) {
      if (index) await page.click("#day-switch");
      const list = page.locator("#task-list");
      const card = id => list.locator(`.swipe-row[data-id="${id}"] .task-card`);
      const orange = list.locator('.today-group[data-group-id="orange"]');
      const drag = async (id, selected, target, offset) => {
        await page.evaluate(ids => { selectedTaskIds = new Set(ids); renderCurrentTasks(); }, selected);
        const source = await card(id).boundingBox();
        const x = source.x + source.width / 2;
        const y = source.y + source.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 12);
        await page.locator(".drag-preview").waitFor();
        const destination = await target.boundingBox();
        await page.mouse.move(x, destination.y + offset);
        await page.mouse.up();
      };
      await card("a" + index).waitFor();
      const blueTotal = list.locator('[data-group-id="blue"] .today-group-duration');
      const orangeTotal = orange.locator(".today-group-duration");
      assert.equal(await list.locator(".today-group-time").count(), 0);
      assert.equal(await blueTotal.textContent(), "1 год 50 хв");
      assert.equal(await orangeTotal.textContent(), "15 хв");
      await drag("a" + index, ["a" + index], orange.locator(".today-group-heading"), 8);
      await blueTotal.filter({ hasText: "1 год 20 хв" }).waitFor();
      assert.equal(await orangeTotal.textContent(), "45 хв");
      assert.match(await orange.locator(".today-group-toggle").getAttribute("aria-label"), /45 хв/);
      await drag("b" + index, ["b" + index], orange.locator(".today-group-heading"), 8);
      await waitInPage(page, async ({ date, index }) => {
        const plan = await settingsDb.todayLayout(date);
        return plan.groups.length === 1 && plan.groups[0].taskIds.join(",") === `c${index},a${index},b${index}`;
      }, { date, index });
      await list.locator('[data-group-id="blue"]').waitFor({ state: "hidden" });
      assert.equal(await orange.locator(".today-group-toggle").getAttribute("aria-expanded"), "false");
      assert.equal(await orangeTotal.textContent(), "2 год 5 хв");
      if (await page.isVisible("#selection-close")) await page.click("#selection-close");
      await orange.locator(".today-group-toggle").click();
      await orange.locator('[aria-expanded="true"]').waitFor();
      assert.match(await orange.locator(".today-group-toggle").getAttribute("aria-label"), /2 год 5 хв/);
      await card("a" + index).waitFor();
      await drag("a" + index, ["a" + index], list, 2);
      await waitInPage(page, async ({ date, index }) =>
        (await settingsDb.todayLayout(date)).items[0]?.id === "a" + index, { date, index });
      await orangeTotal.filter({ hasText: "1 год 35 хв" }).waitFor();
      if (await page.isVisible("#selection-close")) await page.click("#selection-close");
    }
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-today");
    assert.equal(await page.locator('#task-list > [data-id="a0"]').count(), 1);
    await page.click("#day-switch");
    await page.locator('#task-list > [data-id="a1"]').waitFor();
    assert.deepEqual(await page.evaluate(() => taskDb.all()), before);
    for (const [index, nav] of [[0, "#nav-today"], [1, "#day-switch"]]) {
      await page.click(nav);
      const remaining = page.locator('[data-group-id="orange"] .today-group-duration');
      await remaining.filter({ hasText: "1 год 35 хв" }).waitFor();
      await page.locator(`[data-id="b${index}"] .toggle`).click();
      await remaining.filter({ hasText: "15 хв" }).waitFor();
      await page.click("#toast-action");
      await remaining.filter({ hasText: "1 год 35 хв" }).waitFor();
    }
    assert.deepEqual(errors, []);
    console.log("Duration totals after drag: Today and Tomorrow, collapsed destination, ungroup and reload");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
