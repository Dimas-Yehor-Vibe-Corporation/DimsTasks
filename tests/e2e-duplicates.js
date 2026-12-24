const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  page.setDefaultTimeout(10000);
  try {
    await page.evaluate(async () => {
      const list = createList({ id: "list", title: "Магазин" });
      const project = createProject({ id: "project", title: "Ремонт" });
      await listDb.put(list);
      await projectDb.put(project);
      const step = { title: "Крок", description: "Деталі", status: "active", listId: "list", sectionId: null };
      await taskDb.putMany([
        createTask({ id: "keep", title: "Купити фарбу", description: "Біла\n- [x] Обрати колір", listId: "list",
          dueDate: "2030-01-02", dueTime: "10:00", isFavorite: true }),
        createTask({ id: "typo", title: "Купити фарбу!", description: "- [ ] Валик\n- [x] Стрічка", projectId: "project", projectPosition: 0 }),
        createTask({ id: "order", title: "фарбу купити", description: "Для кухні", savedSteps: [step], position: 1 }),
        createTask({ id: "call", title: "Подзвонити майстру", position: 2 }),
        createTask({ id: "call-typo", title: "Подзвонити майстур", position: 3 }),
        createTask({ id: "done", title: "Купити фарбу", status: "completed", completedAt: new Date().toISOString() }),
        createTask({ id: "broad-a", title: "Полити квіти вранці", position: 4 }),
        createTask({ id: "broad-b", title: "Полити квіти ввечері", position: 5 }),
        createTask({ id: "other", title: "Прочитати книгу", position: 6 })
      ]);
    });
    await page.reload({ waitUntil: "networkidle" });

    const dialog = page.locator("#global-search");
    const status = page.locator("#global-search-status");
    const merge = page.locator("#duplicate-merge-dialog");
    const confirm = page.locator("#duplicate-merge-confirm");
    const groups = page.locator(".duplicate-group");
    const row = id => page.locator(`[data-search-key="task:${id}"]`);
    const groupOf = id => groups.filter({ has: row(id) });
    const select = id => page.locator(`[data-duplicate-select="${id}"]`);
    const level = name => dialog.getByRole("button", { name, exact: true });
    const snapshot = () => page.evaluate(() => appDb.exportAll());
    const openDuplicates = async () => {
      await page.click("#main-menu-open");
      await page.click("#main-menu [data-open-search]");
      await page.click("#find-duplicates");
      await dialog.getByRole("heading", { name: "Дублікати" }).waitFor();
    };

    // Levels: the button works without a query, completed tasks stay out.
    await openDuplicates();
    assert.equal(await page.locator("#global-search-input").isVisible(), false);
    assert.equal(await level("Звичайний").getAttribute("aria-pressed"), "true");
    await status.getByText("Знайдено груп: 2").waitFor();
    assert.equal(await groupOf("keep").locator("[data-search-key]").count(), 3);
    assert.equal(await row("done").count(), 0);
    await row("keep").getByText(/Магазин/).waitFor();
    await row("typo").getByText(/Ремонт/).waitFor();
    if (process.env.DIMSTASKS_SHOTS) await page.screenshot({ path: `${process.env.DIMSTASKS_SHOTS}/groups.png` });
    await level("Точний").click();
    await status.getByText("Знайдено груп: 1").waitFor();
    await level("Широкий").click();
    await status.getByText("Знайдено груп: 3").waitFor();
    await level("Звичайний").click();
    await status.getByText("Знайдено груп: 2").waitFor();

    // Back returns to search, and search still works.
    await page.goBack();
    await dialog.getByRole("heading", { name: "Пошук" }).waitFor();
    await page.fill("#global-search-input", "книгу");
    await row("other").waitFor();
    await page.click("#find-duplicates");
    await status.getByText("Знайдено груп: 2").waitFor();
    await page.click("#global-search-close");
    await dialog.getByRole("heading", { name: "Пошук" }).waitFor();
    assert.equal(await page.locator("#global-search-input").inputValue(), "книгу");
    await page.click("#global-search-close");
    await dialog.waitFor({ state: "hidden" });
    await page.click("#main-menu-open");

    // Editing a task returns to the refreshed groups.
    await openDuplicates();
    await row("call-typo").locator(".global-search-open").click();
    await page.locator("#task-editor").waitFor();
    await page.fill("#task-title", "Подзвонити майстру двічі");
    await page.click("#task-editor-back");
    await dialog.getByRole("heading", { name: "Дублікати" }).waitFor();
    await row("call-typo").getByText("Подзвонити майстру двічі").waitFor();

    // A skip without remembering lasts until the next search.
    await groupOf("call").getByRole("button", { name: "Пропустити групу" }).click();
    await status.getByText("Знайдено груп: 1").waitFor();
    await page.click("#toast-action");
    await status.getByText("Знайдено груп: 2").waitFor();
    await groupOf("call").getByRole("button", { name: "Пропустити групу" }).click();
    await status.getByText("Знайдено груп: 1").waitFor();
    await page.click("#global-search-close");
    await page.click("#find-duplicates");
    await status.getByText("Знайдено груп: 2").waitFor();

    // A remembered skip survives a reload and can be brought back.
    await page.locator("#duplicate-remember").check();
    await groupOf("call").getByRole("button", { name: "Пропустити групу" }).click();
    await status.getByText("Знайдено груп: 1").waitFor();
    await page.reload({ waitUntil: "networkidle" });
    await openDuplicates();
    await status.getByText("Знайдено груп: 1").waitFor();
    assert.equal(await page.evaluate(async () => {
      const { blob } = await prepareBackup();
      const { data } = await readBackup(new File([blob], "copy.json"));
      return data.settings.find(record => record.id === "duplicate-skips").pairs.length;
    }), 1);
    await page.click("#duplicate-restore-skipped");
    await status.getByText("Знайдено груп: 2").waitFor();
    assert.equal((await snapshot()).settings.some(record => record.id === "duplicate-skips"), false);

    // A malformed record from a backup neither blocks the search nor later skips.
    for (const pairs of [[null], 5]) {
      await page.evaluate(async pairs => {
        const { blob } = await prepareBackup();
        const copy = JSON.parse(await blob.text());
        const now = new Date().toISOString();
        copy.data.settings.push({ id: "duplicate-skips", entityVersion: 1, pairs, createdAt: now, updatedAt: now });
        await appDb.replaceAll((await readBackup(new File([JSON.stringify(copy)], "copy.json"))).data);
      }, pairs);
      await page.reload({ waitUntil: "networkidle" });
      await openDuplicates();
      await status.getByText("Знайдено груп: 2").waitFor();
      await page.locator("#duplicate-remember").check();
      await groupOf("call").getByRole("button", { name: "Пропустити групу" }).click();
      await status.getByText("Знайдено груп: 1").waitFor();
      assert.equal((await snapshot()).settings.find(record => record.id === "duplicate-skips").pairs.length, 1);
      await page.click("#duplicate-restore-skipped");
      await status.getByText("Знайдено груп: 2").waitFor();
    }

    // One task can be excluded from a larger group.
    await row("order").getByRole("button", { name: "Дії із завданням" }).click();
    await row("order").getByRole("button", { name: "Не дублікат" }).click();
    await row("order").waitFor({ state: "detached" });
    assert.equal(await groupOf("keep").locator("[data-search-key]").count(), 2);
    await page.click("#toast-action");
    await row("order").waitFor();

    // Deleting uses the usual trash and undo.
    await row("call").getByRole("button", { name: "Дії із завданням" }).click();
    await row("call").getByRole("button", { name: "Видалити" }).click();
    await status.getByText("Знайдено груп: 1").waitFor();

    // Cancelling, by button and by Back, changes nothing.
    const mergeButton = groupOf("keep").getByRole("button", { name: "Об’єднати вибрані" });
    const before = await snapshot();
    await select("keep").check();
    assert.equal(await mergeButton.isDisabled(), true);
    await select("typo").check();
    await select("order").check();
    await mergeButton.click();
    await merge.waitFor();
    assert.equal(await merge.locator("input[type=radio]").count(), 3);
    assert.equal(await confirm.isDisabled(), true);
    await page.click("#duplicate-merge-cancel");
    await merge.waitFor({ state: "hidden" });
    await mergeButton.click();
    await merge.waitFor();
    await page.goBack();
    await merge.waitFor({ state: "hidden" });
    assert.equal(await dialog.getByRole("heading", { name: "Дублікати" }).isVisible(), true);
    assert.deepEqual(await snapshot(), before);

    // A project step cannot take over saved project steps.
    await mergeButton.click();
    await merge.locator('input[value="typo"]').check();
    await page.locator("#duplicate-merge-error").getByText(/збереженими кроками/).waitFor();
    assert.equal(await confirm.isDisabled(), true);

    // A failed write leaves everything as it was.
    await merge.locator('input[value="keep"]').check();
    if (process.env.DIMSTASKS_SHOTS) await page.screenshot({ path: `${process.env.DIMSTASKS_SHOTS}/merge.png` });
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (...args) {
        IDBObjectStore.prototype.add = add;
        throw new DOMException("test", "QuotaExceededError");
      };
    });
    await confirm.click();
    await page.locator("#duplicate-merge-error").getByText(/Не вдалося/).waitFor();
    assert.deepEqual(await snapshot(), before);

    // Merging three tasks keeps the chosen one and moves the rest to the trash.
    await confirm.click();
    await merge.waitFor({ state: "hidden" });
    await status.getByText(/Дублікатів немає/).waitFor();
    if (process.env.DIMSTASKS_SHOTS) await page.screenshot({ path: `${process.env.DIMSTASKS_SHOTS}/empty.png` });
    await page.reload({ waitUntil: "networkidle" });
    const after = await snapshot();
    const original = before.tasks.find(task => task.id === "keep");
    const kept = after.tasks.find(task => task.id === "keep");
    assert.equal(kept.description, "Біла\n- [x] Обрати колір\n\n- [ ] Валик\n- [x] Стрічка\n\nДля кухні");
    assert.deepEqual(kept.savedSteps, before.tasks.find(task => task.id === "order").savedSteps);
    for (const key of ["title", "listId", "sectionId", "projectId", "dueDate", "dueTime", "isFavorite", "position", "createdAt"]) {
      assert.deepEqual(kept[key], original[key], key);
    }
    assert.equal(after.tasks.some(task => ["typo", "order"].includes(task.id)), false);
    assert.deepEqual(after.trash.map(entry => entry.entity.id).sort(), ["call", "order", "typo"]);
    await page.evaluate(async () => { await prepareBackup(); });
    await openDuplicates();
    await status.getByText(/Дублікатів немає/).waitFor();
    await waitInPage(page, async () => (await taskDb.all()).length === 6);

    // Desktop: the same flow without mobile history.
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("[data-open-search]").filter({ visible: true }).first().click();
    await page.click("#find-duplicates");
    await dialog.getByRole("heading", { name: "Дублікати" }).waitFor();
    await level("Широкий").click();
    await row("broad-a").locator(".global-search-open").click();
    await page.locator("#task-editor").waitFor();
    await page.click("#task-editor-back");
    await dialog.getByRole("heading", { name: "Дублікати" }).waitFor();
    await page.keyboard.press("Escape");
    await dialog.getByRole("heading", { name: "Пошук" }).waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    console.log("Duplicate search and merge: ok");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
