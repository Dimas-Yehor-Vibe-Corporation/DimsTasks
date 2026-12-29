const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

// A repeat phrase added to an existing task starts the schedule from its deadline.
(async () => {
  const { browser, page, errors } = await openTestApp({ executablePath: null, fixedTime: "2026-12-26T12:00:00" });
  const active = title => page.evaluate(async title =>
    (await taskDb.all()).find(task => task.title === title && task.status === "active"), title);
  const open = async title => {
    await page.locator(".task-card:visible").filter({ hasText: title }).locator(".task-open").click();
    await page.locator("#task-editor").waitFor();
  };
  const leave = async () => {
    await page.click("#task-editor-back");
    await page.locator("#task-editor").waitFor({ state: "hidden" });
  };
  try {
    await page.click("#nav-inbox");
    await page.evaluate(async () => {
      for (const title of ["Оренда", "Спорт", "Полив"]) await taskDb.put(createTask({ title, dueDate: "2027-01-15" }));
      await refresh();
    });

    await open("Оренда");
    await page.fill("#task-title", "Оренда щомісяця");
    await page.click("#task-repeat summary");
    assert.equal(await page.inputValue("#repeat-anchor"), "2027-01-15");
    assert.match(await page.textContent("#repeat-preview"), /15\.02\.2027/);
    await leave();
    const saved = await active("Оренда");
    assert.deepEqual([saved.dueDate, saved.recurrence.anchor], ["2027-01-15", "2027-01-15"]);
    await page.locator(".task-card:visible").filter({ hasText: "Оренда" }).locator(".toggle").click();
    await waitInPage(page, async () => (await taskDb.all()).some(task => task.title === "Оренда" && task.status === "completed"));
    assert.equal((await active("Оренда")).dueDate, "2027-02-15");

    await open("Спорт");
    await page.fill("#task-title", "Спорт щопонеділка");
    await leave();
    const weekly = await active("Спорт");
    assert.deepEqual([weekly.dueDate, weekly.recurrence.anchor], ["2026-12-28", "2026-12-28"]);

    // A start chosen by hand stays.
    await open("Полив");
    await page.fill("#task-title", "Полив щомісяця");
    await page.click("#task-repeat summary");
    await page.fill("#repeat-anchor", "2027-01-20");
    await page.locator("#repeat-anchor").blur();
    await leave();
    const manual = await page.evaluate(async () => (await taskDb.all()).find(task => task.title.startsWith("Полив")));
    assert.deepEqual([manual.dueDate, manual.recurrence.anchor], ["2027-01-15", "2027-01-20"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
