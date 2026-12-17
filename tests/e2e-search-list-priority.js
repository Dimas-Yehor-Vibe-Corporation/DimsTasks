const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    const toggle = page.getByRole("switch", { name: "Спочатку завдання з активних списків" });
    const dialog = page.locator("#global-search");
    const input = dialog.locator("input[type=search]").first();
    const rows = dialog.locator("#global-search-results > li");
    const openSettings = async () => {
      await page.click("#main-menu-open");
      await page.click("#settings-open");
      await toggle.waitFor();
    };
    const closeSettings = async () => {
      await page.click("#settings-close");
      await page.locator("#settings-screen").waitFor({ state: "hidden" });
      await page.click('#main-menu-open[aria-expanded="true"]');
    };

    await openSettings();
    assert.equal(await toggle.isChecked(), true);
    await closeSettings();
    const ids = await page.evaluate(async () => {
      const active = createList({ title: "Поточний список" });
      const archived = createList({ title: "Старий список", isListArchived: true });
      await listDb.put(active);
      await listDb.put(archived);
      const activeTasks = ["Альфа", "Бета"].map(title =>
        createTask({ title, description: "Маркер", listId: active.id }));
      const archivedTasks = Array.from({ length: 31 }, (_, index) =>
        createTask({ title: "Маркер " + String(index + 1).padStart(2, "0"), listId: archived.id }));
      const archivedOnly = createTask({ title: "Ліхтар", listId: archived.id });
      await taskDb.putMany([...activeTasks, ...archivedTasks, archivedOnly]);
      await settingsDb.setInboxContinuousAdd(true);
      const keys = tasks => tasks.map(task => "task:" + task.id);
      return { active: keys(activeTasks), archived: keys(archivedTasks), only: keys([archivedOnly]) };
    });

    async function verifySearch(mode, enabled) {
      if (mode === "global") {
        await page.click("#main-menu-open");
        await page.click("#main-menu [data-open-search]");
      } else {
        await page.click("#nav-today");
        await page.locator("#add-task-btn").hover();
        await page.mouse.down();
        const action = page.getByRole("menuitem", { name: "Додати з пошуку" });
        await action.waitFor();
        await page.mouse.up();
        await action.click();
        await dialog.getByRole("heading", { name: "Додати до «Сьогодні»" }).waitFor();
      }
      const expected = enabled ? ids.active.concat(ids.archived) : ids.archived.concat(ids.active);
      const readKeys = () => rows.evaluateAll(items => items.map(item => item.dataset.searchKey));
      await input.fill("маркер");
      await dialog.getByText("Знайдено: 33", { exact: true }).waitFor();
      assert.deepEqual(await readKeys(), expected.slice(0, 30));
      await dialog.getByRole("button", { name: "Показати ще" }).click();
      assert.deepEqual(await readKeys(), expected);
      await input.fill("ліхтар");
      await dialog.getByText("Знайдено: 1", { exact: true }).waitFor();
      assert.deepEqual(await readKeys(), ids.only);
      await page.click("#global-search-close");
      await dialog.waitFor({ state: "hidden" });
      if (mode === "global") await page.click('#main-menu-open[aria-expanded="true"]');
    }

    for (const enabled of [true, false, true]) {
      await page.reload({ waitUntil: "networkidle" });
      await openSettings();
      assert.equal(await toggle.isChecked(), enabled);
      assert.equal(await page.evaluate(() => settingsDb.searchActiveListsFirst()), enabled);
      await closeSettings();
      await verifySearch("global", enabled);
      await verifySearch("today", enabled);
      if (enabled && await page.evaluate(async () =>
        (await appDb.get("settings", WORKFLOW_SETTINGS_ID)).searchActiveListsFirst === true)) break;
      await openSettings();
      await toggle.click();
      await page.waitForFunction(() => !els.searchActiveListsFirstToggle.disabled);
      assert.equal(await page.evaluate(() => settingsDb.searchActiveListsFirst()), !enabled);
      await closeSettings();
    }
    assert.deepEqual(errors, []);
    console.log("Search active list priority: PASS");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
