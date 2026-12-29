const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  const panel = page.locator("#task-duration");
  const open = async () => {
    await page.locator(".task-open").filter({ hasText: "Дзвінок" }).first().click();
    await panel.locator("summary").click();
  };
  const save = async (button = "#task-editor-back") => {
    await page.click(button);
    await page.locator("#task-editor").waitFor({ state: "hidden" });
  };
  const stored = () => page.evaluate(async () => (await taskDb.all()).find(task => task.title === "Дзвінок"));
  try {
    await page.click("#nav-inbox");
    await page.click("#add-task-btn");
    await page.fill("#quick-task-title", "Дзвінок завтра о 14:00. Тривалість 30");
    await page.click("#quick-task-form button[type=submit]");
    await waitInPage(page, async () => (await taskDb.all()).some(task => task.durationMinutes === 30));
    await open();
    assert.equal(await page.inputValue("#duration-end"), "14:30");
    assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth));
    await page.fill("#duration-end", "15:30");
    await save();
    assert.equal((await stored()).durationMinutes, 90);
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-inbox");
    await page.locator(".task-date").filter({ hasText: "14:00–15:30 · 1 год 30 хв" }).first().waitFor();
    await open();
    await panel.getByText("45 хв", { exact: true }).click();
    assert.equal(await page.inputValue("#duration-end"), "14:45");
    await page.fill("#duration-start", "16:00");
    assert.equal(await page.inputValue("#duration-end"), "16:45");
    await page.click("#date-picker-open");
    await page.click("#time-picker-open");
    await page.fill("#time-display-hour", "17");
    await page.fill("#time-display-minute", "10");
    await page.press("#time-display-minute", "Enter");
    await page.locator("#date-picker-backdrop").waitFor({ state: "hidden" });
    assert.equal(await page.inputValue("#duration-end"), "17:55");
    await page.fill("#duration-end", "00:15");
    assert.match(await page.textContent("#duration-offset"), /\+1/);
    await page.click("#task-actions-trigger");
    await page.click("#task-discard-edits");
    await page.locator("#task-editor").waitFor({ state: "hidden" });
    assert.equal((await stored()).durationMinutes, 90);
    await open();
    await page.click("#duration-clear");
    await save();
    assert.equal((await stored()).durationMinutes, null);
    assert.equal((await stored()).dueTime, "14:00");
    await open();
    await page.fill("#task-title", "Дзвінок. триває 1 год 20 хв");
    await save();
    assert.equal((await stored()).durationMinutes, 80);
    // Start each keyboard edit with empty fields and exercise both save controls.
    const hours = panel.locator("#duration-hours");
    const minutes = panel.locator("#duration-minutes");
    for (const blurBeforeSave of [true, false]) {
      if (!blurBeforeSave) await page.setViewportSize({ width: 1280, height: 844 });
      await open();
      await page.click("#duration-clear");
      assert.equal(await hours.inputValue(), "");
      await minutes.press("7");
      await minutes.press("5");
      if (blurBeforeSave) {
        await minutes.press("Tab");
        assert.equal(await hours.inputValue(), "1");
        assert.equal(await minutes.inputValue(), "15");
      }
      await save(blurBeforeSave ? "#task-editor-back" : "#desktop-save-task");
      assert.equal((await stored()).durationMinutes, 75);
      await open();
      assert.equal(await hours.inputValue(), "1");
      assert.equal(await minutes.inputValue(), "15");
      await page.click("#duration-clear");
      await save();
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await open();
    await page.fill("#duration-start", "09:00");
    await hours.fill("25");
    await save();
    assert.equal((await stored()).durationMinutes, 1500);
    await open();
    assert.equal(await page.inputValue("#duration-end"), "10:00");
    assert.match(await page.textContent("#duration-offset"), /\+1/);
    await page.fill("#duration-end", "10:15");
    await save();
    assert.equal((await stored()).durationMinutes, 1515);
    await open();
    assert.equal(await hours.inputValue(), "25");
    assert.equal(await minutes.inputValue(), "15");
    assert.equal(await page.inputValue("#duration-end"), "10:15");
    assert.match(await page.textContent("#duration-offset"), /\+1/);
    await page.click("#duration-clear");
    await page.fill("#duration-start", "23:50");
    await page.fill("#duration-end", "00:10");
    await save();
    assert.equal((await stored()).durationMinutes, 20);
    await open();
    assert.equal(await minutes.inputValue(), "20");
    assert.equal(await page.inputValue("#duration-end"), "00:10");
    assert.match(await page.textContent("#duration-offset"), /\+1/);
    await save();
    await page.openFullTaskEditor();
    await page.fill("#task-title", "Читання триває 1,5 год");
    await save();
    await waitInPage(page, async () => (await taskDb.all()).some(task =>
      task.title === "Читання" && task.durationMinutes === 90 && !task.dueDate));
    await page.click("#nav-projects");
    await page.click("#project-add");
    await page.fill("#project-create-title", "Ремонт");
    await page.click('#project-create-form button[type="submit"]');
    await page.locator("#project-screen").waitFor();
    await page.click(".project-root-heading .list-section-add");
    await page.fill("#quick-task-title", "Виміряти. Тривалість 30\nФарбувати. триває 1 год 20 хв");
    await page.click("#quick-task-form button[type=submit]");
    await page.click("#task-batch-dialog [value=confirm]");
    for (const [title, duration] of [["Виміряти", "30 хв"], ["Фарбувати", "1 год 20 хв"]]) {
      const step = page.locator("#project-task-list .swipe-row", { hasText: title });
      await step.locator(".task-date").filter({ hasText: duration }).waitFor();
    }
    assert.deepEqual(errors, []);
    console.log("Task duration: quick add, interval, keyboard overflow, multi-day edits, reload, rollover, cancel, clear and undated creation");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
