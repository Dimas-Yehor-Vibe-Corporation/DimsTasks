const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({ executablePath: null, fixedTime: new Date().setHours(10, 0, 0, 0) });
  const title = page.locator("#quick-task-title");
  const date = page.locator("#quick-task-date");
  const modal = page.locator("#quick-task-backdrop");
  const marks = page.locator("#quick-task-title-mirror mark");
  const today = await page.evaluate(() => localDateValue());
  const tomorrow = await page.evaluate(() => nextLocalDate());
  const open = async () => { await page.click("#add-task-btn"); await title.waitFor(); };
  const save = async () => { await title.press("Enter"); await modal.waitFor({ state: "hidden" }); };
  const record = async (text, dueDate, dueTime = null) => {
    await waitInPage(page, async ({ text, dueDate, dueTime }) => (await taskDb.all()).some(task => task.title === text && task.dueDate === dueDate && task.dueTime === dueTime), { text, dueDate, dueTime });
  };
  try {
    await page.click("#nav-inbox");
    await open();
    await page.keyboard.insertText("Зустріч завтра, о 14:00!");
    await title.press("Control+z");
    assert.equal(await title.inputValue(), "");
    await title.press("Control+y");
    assert.equal(await marks.textContent(), "завтра, о 14:00");
    assert.equal(await date.getAttribute("data-date"), tomorrow);
    assert.equal(await date.getAttribute("data-time"), "14:00");
    assert.equal(await title.inputValue(), "Зустріч завтра, о 14:00!");
    await save();
    await record("Зустріч!", tomorrow, "14:00");

    await open();
    const prefix = "Довга назва завдання для перенесення на другий рядок ";
    await title.fill(prefix + "завтра");
    const box = await marks.boundingBox();
    const field = await title.boundingBox();
    assert.ok(box.y > field.y + 20, "highlight wraps to a second visual line");
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await marks.count(), 0);
    assert.equal(await date.getAttribute("data-date"), "");
    await title.press("End");
    await title.press("Space");
    await title.press("!");
    assert.equal(await marks.count(), 0);
    await save();
    await record(prefix + "завтра !", null);

    await open();
    await title.fill("завтра");
    await title.press("Enter");
    await page.locator("#quick-task-date-error").waitFor();
    await title.press("Escape");
    assert.equal(await marks.count(), 0);
    await save();
    await record("завтра", null);

    await open();
    await title.fill("Дзвінок о дев’ятій");
    assert.equal(await marks.textContent(), "о дев’ятій");
    assert.equal(await date.getAttribute("data-date"), tomorrow);
    await save();
    await record("Дзвінок", tomorrow, "09:00");

    await open();
    await title.fill("Купити сьогодні о 09:00 або завтра о 12:00");
    assert.equal(await marks.textContent(), "завтра о 12:00");
    await save();
    await record("Купити сьогодні о 09:00 або", tomorrow, "12:00");

    await open();
    await title.fill("Ручна дата завтра о 09:00");
    await date.click();
    await page.click('[data-date-shortcut="today"]');
    await page.click("#date-picker-close");
    assert.equal(await date.getAttribute("data-date"), today);
    assert.equal(await marks.count(), 0);
    await save();
    await record("Ручна дата завтра о 09:00", today, "09:00");

    await open();
    await title.fill("Деталі завтра о дев’ятій");
    await page.click("#quick-task-details");
    await page.locator("#task-editor").waitFor();
    assert.equal(await page.locator("#task-title").inputValue(), "Деталі завтра о дев’ятій");
    assert.equal(await page.locator("#task-date").inputValue(), tomorrow);
    await page.locator("#task-title").press("Enter");
    await page.locator("#task-editor").waitFor({ state: "hidden" });
    await record("Деталі", tomorrow, "09:00");

    await open();
    await title.fill("Не зберігати завтра");
    await page.click("#quick-task-cancel");
    await page.locator('#editor-save-confirm [value="discard"]').click();
    await modal.waitFor({ state: "hidden" });
    await page.reload({ waitUntil: "networkidle" });
    assert.equal(await page.evaluate(async () => (await taskDb.all()).length), 7);
    await record("Зустріч!", tomorrow, "14:00");

    await open();
    await date.click();
    await page.click('[data-date-shortcut="tomorrow"]');
    await page.click("#date-picker-close");
    await title.fill("Ручний час о 15:00");
    assert.equal(await date.getAttribute("data-date"), tomorrow);
    await save();
    await record("Ручний час", tomorrow, "15:00");

    for (const [text, cleaned] of [["о 15:00 купити хліб завтра", "купити хліб"], ["купити молоко завтра о 15:00", "купити молоко"]]) {
      await open();
      await title.fill(text);
      assert.equal(await marks.count(), text.startsWith("о") ? 2 : 1);
      assert.equal(await date.getAttribute("data-time"), "15:00");
      await save();
      await record(cleaned, tomorrow, "15:00");
    }

    // Another quick-create entry point starts with a date supplied by its context.
    await page.click("#nav-upcoming");
    const selectedDate = await page.evaluate(() => upcomingAdvance(localDateValue(), 3));
    await page.evaluate(date => { selectUpcomingDate(date, { animate: false }); showGlobalSearch({ reset: true, mode: "upcoming" }); }, selectedDate);
    await page.fill("#global-search-input", "Контекст завтра");
    await page.click("#global-search-create-task");
    await title.waitFor();
    const initial = selectedDate;
    assert.equal(await title.inputValue(), "Контекст завтра");
    assert.equal(await date.getAttribute("data-date"), tomorrow);
    await title.press("Escape");
    assert.equal(await date.getAttribute("data-date"), initial);
    await save();
    await record("Контекст завтра", initial || null);
    await page.evaluate(date => { selectUpcomingDate(date, { animate: false }); showGlobalSearch({ reset: true, mode: "upcoming" }); }, selectedDate);
    await page.fill("#global-search-input", "Контекст о 15:00");
    await page.click("#global-search-create-task");
    await title.waitFor();
    assert.equal(await date.getAttribute("data-date"), selectedDate);
    await save();
    await record("Контекст", selectedDate, "15:00");
    await page.evaluate(async () => {
      const project = createProject({ title: "Тестовий проєкт" });
      await projectDb.put(project);
      projects.push(project);
      openProjects();
      openProject(project.id);
    });
    await page.locator(".project-root-heading .list-section-add").click();
    await title.fill("Крок проєкту завтра о 19:30");
    await save();
    await record("Крок проєкту", tomorrow, "19:30");
    assert.ok(await page.evaluate(async () => (await taskDb.all()).find(task => task.title === "Крок проєкту").projectId));
    await page.click("#project-back");
    await page.locator("#project-screen").waitFor({ state: "hidden" });
    await page.click("#nav-inbox");
    await page.evaluate(() => { inboxContinuousAdd = true; });
    await open();
    await title.fill("Перша завтра");
    await title.press("Enter");
    await page.waitForFunction(() => document.querySelector("#quick-task-title").value === "");
    assert.equal(await date.getAttribute("data-date"), "");
    assert.equal(await marks.count(), 0);
    await record("Перша", tomorrow);
    await title.fill("Друга");
    await title.press("Enter");
    await page.waitForFunction(() => document.querySelector("#quick-task-title").value === "");
    await record("Друга", null);
    await page.click("#quick-task-cancel");
    await modal.waitFor({ state: "hidden" });
    await page.evaluate(() => { inboxContinuousAdd = false; });
    await open();
    await page.keyboard.insertText("Відпочинок через одну годину тридцять хвилин");
    assert.equal(await marks.textContent(), "через одну годину тридцять хвилин");
    assert.equal(await date.getAttribute("data-date"), today);
    assert.equal(await date.getAttribute("data-time"), "11:30");
    await title.press("Escape");
    assert.equal(await marks.count(), 0);
    assert.equal(await date.getAttribute("data-date"), "");
    await title.fill("Відпочинок за півтори години");
    assert.equal(await marks.textContent(), "за півтори години");
    await save();
    await record("Відпочинок", today, "11:30");
    await page.reload({ waitUntil: "networkidle" });
    await record("Відпочинок", today, "11:30");
    assert.deepEqual(errors, []);
    console.log("Quick date recognition e2e passed");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
