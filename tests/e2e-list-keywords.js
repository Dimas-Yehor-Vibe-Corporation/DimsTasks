const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    const { list, section } = await page.evaluate(async () => {
      const list = createList({ title: "Робота" });
      const section = createSection({ listId: list.id, title: "Дзвінки" });
      await listDb.put(list);
      await sectionDb.put(section);
      await loadLists();
      sections = await sectionDb.all();
      await refresh();
      return { list, section };
    });
    await page.click("#main-menu-open");
    await page.click("#settings-open");
    if (!await page.isVisible("#list-keywords-open")) await page.click("#settings-tasks-heading");
    await page.click("#list-keywords-open");
    const form = page.locator("#list-keywords form");
    const rows = page.locator("#keyword-rules");
    async function add(phrase, sectionId) {
      await form.locator("input").fill(phrase);
      await page.click("#keyword-trigger");
      await page.locator(`#keyword-picker [data-list-id="${list.id}"]`).click();
      await form.locator("[name=sectionId]").selectOption(sectionId);
      await form.locator("[type=submit]").click();
      await rows.getByText(phrase, { exact: true }).waitFor();
    }
    await add("офіс", "");
    await add("робочі дзвінки", section.id);
    await rows.getByText("Редагувати").first().click();
    await form.locator("input").fill("скасовано");
    await form.locator("[type=reset]").click();
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-inbox");
    await page.click("#add-task-btn");
    const quick = page.locator("#quick-task-title");
    await quick.fill("Звіт офіс завтра о 10");
    assert.equal(await page.textContent("#quick-keyword-place"), "Робота · Без секції");
    await quick.press("Enter");
    await page.locator("#quick-task-backdrop").waitFor({ state: "hidden" });
    const report = await page.evaluate(async () => (await taskDb.all()).find(task => task.title === "Звіт"));
    assert.equal(report.listId, list.id);
    assert.equal(report.sectionId, null);
    assert.equal(report.dueTime, "10:00");
    await page.openFullTaskEditor();
    const title = page.locator("#task-title");
    await title.fill("Передзвонити офіс");
    await page.click("#task-section-trigger");
    await page.click('#task-section-options [data-section-id="' + section.id + '"]');
    await title.press("Control+End");
    await page.keyboard.insertText(" клієнту");
    assert.equal(await page.inputValue("#task-section-select"), section.id);
    await page.keyboard.insertText(" офіс");
    assert.equal(await page.inputValue("#task-section-select"), "");
    await page.click("#task-editor-back");
    await page.locator("#task-editor").waitFor({ state: "hidden" });
    const call = await page.evaluate(async () => (await taskDb.all()).find(task => task.title === "Передзвонити офіс клієнту"));
    assert.equal(call.listId, list.id);
    assert.equal(call.sectionId, null);
    const stored = await page.evaluate(async ({ list, section }) => {
      const task = createTask({ title: "Тест", listId: list.id, sectionId: section.id });
      await taskDb.put(task);
      await refresh();
      openTaskDetails(task);
      els.input.value = "Тест офіс";
      els.input.dispatchEvent(new Event("input"));
      await moveOpenTaskImmediatelyToList(list.id);
      await saveOpenTask();
      return (await taskDb.all()).find(item => item.id === task.id);
    }, { list, section });
    assert.equal(stored.sectionId, null);
    assert.equal(stored.title, "Тест офіс");
    const lastListId = await page.evaluate(async () => {
      const project = createProject({ title: "Проєкт", lastListId: INBOX_LIST_ID });
      await projectDb.put(project);
      projects = await projectDb.all();
      const task = createTask({ title: "Крок", projectId: project.id, listId: INBOX_LIST_ID });
      await taskDb.put(task);
      await refresh();
      openTaskDetails(task);
      els.input.value = "Крок офіс";
      els.input.dispatchEvent(new Event("input"));
      await saveOpenTask();
      return (await projectDb.all()).find(item => item.id === project.id).lastListId;
    });
    assert.equal(lastListId, list.id);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
