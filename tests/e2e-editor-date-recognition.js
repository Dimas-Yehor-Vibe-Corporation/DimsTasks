const assert = require("node:assert/strict");
const { openTestApp, seedProjectSections, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({ executablePath: null, fixedTime: new Date().setHours(10, 0, 0, 0) });
  const title = page.locator("#task-title");
  const marks = page.locator("#task-title-mirror mark");
  const date = page.locator("#task-date");
  const editor = page.locator("#task-editor");
  const { today, tomorrow, later } = await page.evaluate(() => ({
    today: localDateValue(), tomorrow: nextLocalDate(), later: upcomingAdvance(localDateValue(), 2)
  }));
  const stored = id => page.evaluate(async id => (await taskDb.all()).find(task => task.id === id), id);
  const open = async id => {
    await page.locator(`[data-id="${id}"] .task-open`).click();
    await editor.waitFor();
  };
  const save = async () => {
    await page.click("#task-editor-back");
    await editor.waitFor({ state: "hidden" });
  };
  const append = async text => {
    await title.press("Control+End");
    await page.keyboard.insertText(text);
  };
  try {
    await page.click("#nav-inbox");
    const task = await page.evaluate(async today => {
      const task = createTask({ title: "Зустріч у понеділок", dueDate: today, dueTime: "14:20", description: "Підготувати документи" });
      await taskDb.put(task);
      await refresh();
      return task;
    }, today);
    await open(task.id);
    assert.equal(await marks.count(), 0);
    await append("!");
    assert.equal(await marks.count(), 0);
    await save();
    assert.equal((await stored(task.id)).title, "Зустріч у понеділок!");
    assert.equal((await stored(task.id)).dueDate, today);

    await open(task.id);
    await append(" завтра");
    assert.equal(await marks.textContent(), "завтра");
    assert.equal(await date.inputValue(), tomorrow);
    assert.equal(await page.locator("#task-time").inputValue(), "14:20");
    await save();
    const rescheduled = await stored(task.id);
    assert.equal(rescheduled.title, "Зустріч у понеділок!");
    assert.equal(rescheduled.dueDate, tomorrow);
    for (const field of ["dueTime", "description", "listId", "sectionId", "projectId", "projectPosition", "position"]) {
      assert.equal(rescheduled[field], task[field], field);
    }

    await open(task.id);
    await append(" о 15:00");
    assert.equal(await date.inputValue(), tomorrow);
    assert.equal(await page.locator("#task-time").inputValue(), "15:00");
    await page.click("#task-date-dismiss");
    await title.fill(rescheduled.title);
    await append(" післязавтра о 18:30");
    assert.equal(await date.inputValue(), later);
    assert.equal(await page.locator("#task-time").inputValue(), "18:30");
    await page.click("#task-date-dismiss");
    assert.equal(await marks.count(), 0);
    assert.equal(await date.inputValue(), tomorrow);
    assert.equal(await page.locator("#task-time").inputValue(), "14:20");
    await save();
    assert.equal((await stored(task.id)).title, "Зустріч у понеділок! післязавтра о 18:30");
    assert.equal((await stored(task.id)).dueDate, tomorrow);

    await open(task.id);
    await append(" сьогодні");
    assert.equal(await marks.textContent(), "сьогодні");
    await page.click("#task-actions-trigger");
    await page.click("#task-discard-edits");
    await editor.waitFor({ state: "hidden" });
    assert.equal((await stored(task.id)).dueDate, tomorrow);
    assert.equal((await stored(task.id)).title, "Зустріч у понеділок! післязавтра о 18:30");

    await open(task.id);
    await append(" сьогодні");
    await page.click("#date-picker-open");
    await page.click('[data-date-shortcut="tomorrow"]');
    await page.click("#date-picker-close");
    assert.equal(await date.inputValue(), tomorrow);
    assert.equal(await marks.count(), 0);
    await save();
    assert.equal((await stored(task.id)).title, "Зустріч у понеділок! післязавтра о 18:30 сьогодні");
    assert.equal((await stored(task.id)).dueTime, "14:20");

    await open(task.id);
    await append(" через одну годину тридцять хвилин");
    assert.equal(await marks.textContent(), "через одну годину тридцять хвилин");
    assert.equal(await date.inputValue(), today);
    assert.equal(await page.locator("#task-time").inputValue(), "11:30");
    await save();
    assert.equal((await stored(task.id)).dueDate, today);
    assert.equal((await stored(task.id)).dueTime, "11:30");

    await page.click("#nav-today");
    await page.click("#add-task-btn");
    await title.waitFor();
    await title.fill("Звіт післязавтра о десятій тридцять");
    assert.equal(await date.inputValue(), later);
    await save();
    await waitInPage(page, async later => (await taskDb.all()).some(task => task.title === "Звіт" && task.dueDate === later && task.dueTime === "10:30"), later);

    const project = await page.evaluate(async () => {
      const project = createProject({ title: "Проєкт завтра" });
      await projectDb.put(project);
      projects.push(project);
      openProjects();
      openProject(project.id);
      return project;
    });
    const [sectionId] = await seedProjectSections(page, ["Етап"]);
    await page.addProjectStep("Крок завтра", sectionId);
    const step = await page.evaluate(async id => (await taskDb.all()).find(task => task.projectId === id && task.title === "Крок"), project.id);
    assert.equal(step.dueDate, tomorrow);
    assert.equal(step.projectSectionId, sectionId);
    await open(step.id);
    await append(" післязавтра о 15:00");
    assert.equal(await date.inputValue(), later);
    await save();
    await open(step.id);
    await append(" за пів години");
    assert.equal(await date.inputValue(), today);
    assert.equal(await page.locator("#task-time").inputValue(), "10:30");
    await save();
    await page.reload({ waitUntil: "networkidle" });
    const persisted = await stored(step.id);
    assert.equal(persisted.title, "Крок");
    assert.equal(persisted.dueDate, today);
    assert.equal(persisted.dueTime, "10:30");
    for (const field of ["projectId", "projectSectionId", "projectPosition", "listId", "sectionId", "position"]) {
      assert.equal(persisted[field], step[field], field);
    }
    assert.equal(await page.evaluate(async id => (await projectDb.all()).find(project => project.id === id).title, project.id), "Проєкт завтра");
    assert.deepEqual(errors, []);
    console.log("Task and project-step date recognition e2e passed");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
