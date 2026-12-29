const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

// «Без дати» removes the deadline and the repetition of a recurring task.
(async () => {
  const { browser, page, errors } = await openTestApp({ executablePath: null, fixedTime: "2026-12-26T12:00:00" });
  page.setDefaultTimeout(10000);
  const saved = async title => {
    const task = await page.evaluate(async title => (await taskDb.all()).find(task => task.title === title), title);
    return [task.dueDate, task.recurrence?.anchor ?? null];
  };
  const card = title => page.locator(".task-card:visible").filter({ hasText: title });
  const open = async title => {
    await card(title).locator(".task-open").click();
    await page.locator("#task-editor").waitFor();
  };
  const leave = async () => {
    await page.click("#task-editor-back");
    await page.locator("#task-editor").waitFor({ state: "hidden" });
  };
  const pick = async selector => {
    await page.click("#task-editor #date-picker-open");
    await page.locator("#date-picker-backdrop").waitFor();
    await page.click(selector);
    await page.click("#date-picker-save");
    await page.locator("#date-picker-backdrop").waitFor({ state: "hidden" });
  };
  const noDate = '[data-date-shortcut="none"]';
  const label = () => page.textContent("#repeat-label");
  try {
    await page.click("#nav-inbox");
    await page.evaluate(async () => {
      const recurrence = { mode: "calendar", interval: 1, unit: "week", anchor: "2026-12-02", days: [], until: null, remaining: null };
      for (const title of ["Квіти", "Вікна", "Пил", "Масово"]) await taskDb.put(createTask({ title, dueDate: "2026-12-30", recurrence }));
      await taskDb.put(createTask({ title: "Стара", recurrence }));
      await taskDb.put(createTask({ title: "Кава" }));
      await taskDb.put(createTask({ title: "Оренда", dueDate: "2026-12-30" }));
      await taskDb.put(createTask({ title: "Полив", dueDate: "2026-12-30", recurrence }));
      await taskDb.put(createTask({ title: "Звіт", dueDate: "2026-12-30", recurrence, reminder: createReminder({ kind: "before-due", offsetMinutes: 60 }) }));
      const project = createProject({ title: "Ремонт" });
      await projectDb.put(project);
      await taskDb.put(createTask({ title: "Крок", projectId: project.id, projectPosition: 0, dueDate: "2026-12-20", recurrence }));
      await refresh();
    });

    await open("Квіти");
    await pick(noDate);
    assert.equal(await label(), "Ніколи");
    await leave();
    assert.deepEqual(await saved("Квіти"), [null, null]);

    // Another deadline chosen before saving keeps the repetition.
    await open("Вікна");
    await pick(noDate);
    await pick('[data-date-shortcut="tomorrow"]');
    assert.equal(await label(), "За розкладом");
    await leave();
    assert.deepEqual(await saved("Вікна"), ["2026-12-27", "2026-12-02"]);

    // Repetition switched on again starts from the visible start date, today.
    await open("Пил");
    await pick(noDate);
    await page.click("#task-repeat summary");
    await page.selectOption("#repeat-mode", "calendar");
    assert.equal(await page.inputValue("#repeat-anchor"), "2026-12-26");
    await leave();
    assert.deepEqual(await saved("Пил"), ["2026-12-26", "2026-12-26"]);

    // A phrase stays in the title when the user removes its deadline.
    await open("Кава");
    await page.fill("#task-title", "Кава щодня");
    assert.equal(await label(), "За розкладом");
    await pick(noDate);
    assert.equal(await label(), "Ніколи");
    await leave();
    assert.deepEqual(await saved("Кава щодня"), [null, null]);

    // The title phrase takes precedence over an absent or older manual rule.
    for (const title of ["Оренда", "Полив"]) {
      await open(title);
      await page.fill("#task-title", title + " щомісяця");
      await page.click("#task-repeat summary");
      assert.equal(await label(), "За розкладом");
      assert.equal(await page.inputValue("#repeat-unit"), "month");
      await pick(noDate);
      assert.equal(await label(), "Ніколи");
      await pick('[data-date-shortcut="tomorrow"]');
      assert.equal(await label(), "За розкладом", title);
      assert.equal(await page.inputValue("#repeat-unit"), "month", title);
      assert.equal(await page.inputValue("#repeat-anchor"), "2026-12-27", title);
      await leave();
      const task = await page.evaluate(async title => (await taskDb.all()).find(task => task.title.startsWith(title)), title);
      assert.deepEqual([task.dueDate, task.recurrence?.unit, task.recurrence?.anchor], ["2026-12-27", "month", "2026-12-27"]);
      await open(task.title);
      await page.click("#task-repeat summary");
      assert.equal(await label(), "За розкладом");
      assert.equal(await page.inputValue("#repeat-unit"), "month");
      await leave();
    }

    // Keeping the deadline for the sake of its reminder keeps the repetition too.
    await open("Звіт");
    await pick(noDate);
    await page.locator("#reminder-deadline-dialog").waitFor();
    await page.locator('#reminder-deadline-dialog button[value="cancel"]').click();
    await page.waitForFunction(() => document.querySelector("#repeat-label").textContent === "За розкладом");
    await leave();
    assert.deepEqual(await saved("Звіт"), ["2026-12-30", "2026-12-02"]);

    // An unrelated edit never adds a deadline.
    await open("Стара");
    await page.fill("#task-title", "Стара назва");
    await leave();
    assert.deepEqual(await saved("Стара назва"), [null, "2026-12-02"]);

    // The same choice for selected tasks.
    await page.evaluate(async () => {
      selectedTaskIds = new Set(tasks.filter(task => task.title === "Масово").map(task => task.id));
      await updateSelectedTaskDates("", "");
    });
    assert.deepEqual(await saved("Масово"), [null, null]);

    // Removing overdue deadlines in a project, and undoing it.
    await page.evaluate(async () => {
      projects = await projectDb.all();
      openProject(projects.find(project => project.title === "Ремонт").id, { showOverdue: false });
      await resolveProjectOverdue(false);
    });
    assert.deepEqual(await saved("Крок"), [null, null]);
    await page.click("#toast-action");
    await waitInPage(page, async () => (await taskDb.all()).some(task => task.title === "Крок" && task.dueDate));
    assert.deepEqual(await saved("Крок"), ["2026-12-20", "2026-12-02"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
