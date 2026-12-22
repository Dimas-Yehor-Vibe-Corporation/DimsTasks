const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({ fixedTime: new Date(2026, 8, 3, 9) });
  try {
    const { work, calls, home, inbox } = await page.evaluate(async () => {
      const work = createList({ title: "Робота" });
      const home = createList({ title: "Дім" });
      const calls = createSection({ listId: work.id, title: "Дзвінки" });
      await listDb.putMany([work, home]);
      await sectionDb.put(calls);
      return { work, calls, home, inbox: INBOX_LIST_ID };
    });
    const reload = () => page.reload({ waitUntil: "networkidle" });
    const dialog = page.locator("#list-keywords");
    const form = dialog.locator("form");
    const row = phrase => dialog.locator("article").filter({
      has: page.locator("strong").getByText(phrase, { exact: true })
    });
    const readRules = () => page.evaluate(async () => (await appDb.get("settings", "list-keywords")).rules);
    async function openSettings() {
      await page.click("#main-menu-open");
      await page.click("#settings-open");
      if (!await page.isVisible("#list-keywords-open")) await page.click("#settings-tasks-heading");
      await page.click("#list-keywords-open");
    }
    async function saveRule(input, phrase, sectionId) {
      await form.locator("[name=phrase]").fill(input);
      await page.click("#keyword-trigger");
      await page.locator(`#keyword-picker [data-list-id="${work.id}"]`).click();
      await form.locator("[name=sectionId]").selectOption(sectionId || "");
      await form.locator("[type=submit]").click();
      await row(phrase).waitFor();
    }
    async function expectTask(title, expected) {
      const task = await page.evaluate(async title => (await taskDb.all()).find(task => task.title === title), title);
      assert.ok(task, title);
      for (const [key, value] of Object.entries(expected)) assert.equal(task[key], value, title + " " + key);
    }
    const quick = page.locator("#quick-task-title");
    const marks = page.locator("#quick-task-title-mirror mark");
    const preview = page.locator("#quick-keyword-place");
    const submitQuick = async () => {
      await quick.press("Enter");
      await page.locator("#quick-task-backdrop").waitFor({ state: "hidden" });
    };
    async function openQuick(title) {
      await page.click("#add-task-btn");
      await quick.fill(title);
    }

    await reload();
    await openSettings();
    const root = { phrase: "офіс", listId: work.id, sectionId: null };
    const section = { phrase: "робочі дзвінки", listId: work.id, sectionId: calls.id };
    await saveRule(root.phrase, root.phrase, root.sectionId);
    await saveRule("  робочі   дзвінки  ", section.phrase, section.sectionId);
    assert.deepEqual(await readRules(), [root, section]);

    await reload();
    await page.click("#nav-inbox");
    await openQuick("Надіслати звіт офіс завтра о 10");
    assert.ok((await marks.allTextContents()).includes("офіс"));
    assert.equal(await preview.textContent(), "Робота · Без секції");
    await submitQuick();
    await expectTask("Надіслати звіт", {
      listId: work.id, sectionId: null, dueDate: "2026-09-04", dueTime: "10:00"
    });

    await openQuick("Передзвонити   РОБОЧІ  ДЗВІНКИ клієнту");
    assert.deepEqual(await marks.allTextContents(), ["РОБОЧІ  ДЗВІНКИ"]);
    assert.equal(await preview.textContent(), "Робота · Дзвінки");
    await submitQuick();
    await expectTask("Передзвонити   клієнту", { listId: work.id, sectionId: calls.id });

    await openQuick("Перевірити офіс");
    await page.click("#quick-task-date-dismiss");
    await preview.waitFor({ state: "hidden" });
    await quick.press("End");
    await page.keyboard.insertText(" вранці");
    assert.deepEqual(await marks.allTextContents(), []);
    await submitQuick();
    await expectTask("Перевірити офіс вранці", { listId: inbox, sectionId: null });

    await openQuick("офіс");
    await quick.press("Enter");
    await page.locator("#quick-task-date-error").waitFor();
    assert.equal(await page.evaluate(() => taskDb.all().then(tasks => tasks.length)), 3);
    await page.click("#quick-task-date-dismiss");
    await submitQuick();
    await expectTask("офіс", { listId: inbox, sectionId: null });

    await page.openFullTaskEditor();
    const title = page.locator("#task-title");
    await title.fill("Уточнити офіс");
    await page.click("#task-list-trigger");
    await page.locator(`#task-list-options [data-list-id="${home.id}"]`).click();
    await title.press("Control+End");
    await page.keyboard.insertText(" адресу");
    assert.equal(await page.inputValue("#task-list-select"), home.id);
    assert.deepEqual(await page.locator("#task-title-mirror mark").allTextContents(), []);
    await page.click("#task-editor-back");
    await page.locator("#task-editor").waitFor({ state: "hidden" });
    await expectTask("Уточнити офіс адресу", { listId: home.id, sectionId: null });

    // Change fixture records directly so the scenario stays focused on keyword handling.
    await page.evaluate(work => listDb.put({ ...work, title: "Команда" }), work);
    await reload();
    await openSettings();
    assert.equal(await row(section.phrase).locator("h3").textContent(), "Команда");
    assert.equal(await row(section.phrase).locator("p").textContent(), "Дзвінки");
    await row(section.phrase).getByText("Редагувати").click();
    await saveRule("  Ділові   дзвінки ", "Ділові дзвінки", calls.id);
    assert.deepEqual(await readRules(), [root, { ...section, phrase: "Ділові дзвінки" }]);
    await row(root.phrase).getByText("Видалити").click();
    await page.click("#trash-confirm-yes");
    await row(root.phrase).waitFor({ state: "detached" });

    await reload();
    assert.deepEqual(await readRules(), [{ ...section, phrase: "Ділові дзвінки" }]);
    await page.click("#nav-inbox");
    await openQuick("Оновити офіс і робочі дзвінки");
    await preview.waitFor({ state: "hidden" });
    assert.deepEqual(await marks.allTextContents(), []);
    await submitQuick();
    await expectTask("Оновити офіс і робочі дзвінки", { listId: inbox, sectionId: null });
    await openQuick("Узгодити Ділові дзвінки");
    await preview.waitFor();
    assert.equal(await preview.textContent(), "Команда · Дзвінки");
    await submitQuick();
    await expectTask("Узгодити", { listId: work.id, sectionId: calls.id });

    await page.evaluate(work => listDb.put({ ...work, title: "Команда", isListArchived: true }), work);
    await reload();
    await openSettings();
    assert.equal(await row("Ділові дзвінки").locator("p").textContent(), "Дзвінки · Архів");
    await dialog.locator(".settings-close").click();
    await page.click("#settings-close");
    await page.click("#nav-inbox");
    await openQuick("Зберегти Ділові дзвінки");
    await preview.waitFor();
    assert.deepEqual(await marks.allTextContents(), ["Ділові дзвінки"]);
    await submitQuick();
    await expectTask("Зберегти", { listId: work.id, sectionId: calls.id });
    assert.deepEqual(await readRules(), [{ ...section, phrase: "Ділові дзвінки" }]);
    await page.click("#main-menu-open");
    await page.click("#settings-open");
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#backup-export")]);
    const backup = await readFile(await download.path());
    await page.evaluate(() => appDb.delete("settings", "list-keywords"));
    await page.setInputFiles("#backup-file", { name: "backup.json", mimeType: "application/json", buffer: backup });
    await page.locator("#backup-preview").waitFor();
    await page.click("#backup-replace");
    await page.locator("#backup-status").filter({ hasText: "Дані замінено" }).waitFor();
    await reload();
    assert.deepEqual(await readRules(), [{ ...section, phrase: "Ділові дзвінки" }]);
    assert.equal(await page.evaluate(async id => (await appDb.get("lists", id)).isListArchived, work.id), true);
    await expectTask("Зберегти", { listId: work.id, sectionId: calls.id });
    assert.deepEqual(errors, []);
    console.log("List keyword regression scenario passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
