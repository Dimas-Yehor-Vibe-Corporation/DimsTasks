const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({ fixedTime: new Date(2026, 11, 17, 7) });
  const time = page.locator('[data-group-id="timed"] .today-group-time');
  const untimedGroup = page.locator('[data-group-id="untimed"]');
  const toggle = page.getByRole("switch", { name: "Показувати найраніший час у групах" });
  const checkTime = value => time.filter({ hasText: new RegExp(`^${value}$`) }).waitFor();
  const openSettings = async () => {
    await page.click("#main-menu-open");
    await page.click("#settings-open");
    await toggle.waitFor();
  };
  const checkBothDays = async visible => {
    await page.click("#nav-today");
    for (const value of ["08:30", "09:45"]) {
      await untimedGroup.waitFor();
      if (visible) await checkTime(value);
      else assert.equal(await time.count(), 0);
      assert.equal(await untimedGroup.locator(".today-group-time").count(), 0);
      if (value === "08:30") await page.click("#day-switch");
    }
  };
  try {
    await page.evaluate(async () => {
      await settingsDb.setReturnOverdueToInbox(false);
      for (const [date, earliest] of [[localDateValue(), "08:30"], [nextLocalDate(), "09:45"]]) {
        const records = ["16:00", earliest, null, null].map((dueTime, position) => createTask({
          id: `${date}-${position}`, title: `Завдання ${position}`, dueDate: date, dueTime, position
        }));
        await taskDb.putMany(records);
        const [late, early, spare, untimed] = records;
        await settingsDb.saveTodayLayout({
          date,
          groups: [
            { id: "timed", color: "#3A7BD5", collapsed: earliest === "09:45", taskIds: [late.id, early.id, spare.id] },
            { id: "untimed", color: "#2D9E6B", collapsed: true, taskIds: [untimed.id] }
          ],
          items: [{ type: "group", id: "timed" }, { type: "group", id: "untimed" }]
        }, date);
      }
    });
    await page.reload({ waitUntil: "networkidle" });
    await checkBothDays(true);
    const tomorrowGroup = page.locator('[data-group-id="timed"]');
    assert.equal(await tomorrowGroup.locator(".today-group-toggle").getAttribute("aria-expanded"), "false");
    await tomorrowGroup.locator(".today-group-toggle").click();
    await tomorrowGroup.locator(".today-group-tasks").waitFor();
    await checkTime("09:45");
    await page.click("#nav-today");
    const group = page.locator('[data-group-id="timed"]');
    const collapse = group.locator(".today-group-toggle");
    const members = group.locator(".today-group-tasks");
    const ids = await members.locator("[data-id]").evaluateAll(rows => rows.map(row => row.dataset.id));
    assert.deepEqual(ids.map(id => id.slice(-1)), ["0", "1", "2"]);
    await collapse.click();
    await members.waitFor({ state: "hidden" });
    await checkTime("08:30");
    await collapse.click();
    await members.waitFor();

    await page.evaluate(async id => {
      const original = tasks.find(task => task.id === id);
      await taskDb.edit({ ...original, dueTime: "07:15" }, original);
      await refresh();
    }, ids[1]);
    await checkTime("07:15");
    await page.evaluate(id => deleteTask(id), ids[1]);
    await checkTime("16:00");
    await page.click("#toast-action");
    await page.locator("#task-restore-group-backdrop").waitFor();
    await page.click("#task-restore-to-group");
    await checkTime("07:15");
    await page.evaluate(async id => {
      await changeTodayLayout((layout, visible, date) => assignTodayGroupTasks(layout, visible, date, "untimed", [id]));
      await refresh();
    }, ids[0]);
    await page.evaluate(id => completeTask(tasks.find(task => task.id === id)), ids[1]);
    await time.waitFor({ state: "detached" });
    await untimedGroup.locator(".today-group-time").filter({ hasText: "16:00" }).waitFor();
    await page.evaluate(async ([late, early]) => {
      const original = tasks.find(task => task.id === early);
      await taskDb.edit({ ...original, status: "active", completedAt: null, dueTime: "08:30" }, original);
      await refresh();
      await changeTodayLayout((layout, visible, date) => assignTodayGroupTasks(layout, visible, date, "timed", [late, early]));
      await refresh();
    }, ids);
    await checkTime("08:30");

    await openSettings();
    assert.equal(await toggle.isChecked(), true);
    await toggle.uncheck();
    await waitInPage(page, async () => (await appDb.get("settings", WORKFLOW_SETTINGS_ID))?.showEarliestGroupTime === false);
    await time.waitFor({ state: "detached" });
    await page.click("#settings-close");
    await page.click('#main-menu-open[aria-expanded="true"]');
    await checkBothDays(false);
    await page.reload({ waitUntil: "networkidle" });
    await checkBothDays(false);
    await openSettings();
    assert.equal(await toggle.isChecked(), false);
    await toggle.check();
    await waitInPage(page, async () => (await appDb.get("settings", WORKFLOW_SETTINGS_ID))?.showEarliestGroupTime === true);
    await time.filter({ hasText: "09:45" }).waitFor({ state: "attached" });
    await page.click("#settings-close");
    await page.click('#main-menu-open[aria-expanded="true"]');
    await checkBothDays(true);
    assert.deepEqual(errors, []);
    console.log("Earliest group time scenario passed");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
