const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    await page.evaluate(async () => {
      const listRecords = [
        createList({ id: "source", title: "Робота", position: 0 }),
        createList({ id: "target", title: "Призначення", position: 2 }),
        createList({ id: "archive", title: "Архів", isListArchived: true, position: 3 })
      ];
      const sectionRecords = [
        createSection({ id: "moving", listId: "source", title: "Черга", description: "Опис черги",
          customFields: { accentColor: "green", sample: { value: 1 } } }),
        createSection({ id: "empty", listId: "source", title: "Порожня", position: 1 }),
        createSection({ id: "archived-section", listId: "archive", title: "В архіві" }),
        createSection({ id: "existing", listId: "target", title: "Наявна", position: 5 }),
        createSection({ id: "duplicate", listId: "target", title: "Черга", position: 6 })
      ];
      const project = createProject({ id: "project", title: "Проєкт", lastListId: "source",
        defaultListId: "source", defaultListSectionId: "moving",
        projectSections: [{ id: "phase", title: "Етап", collapsed: false }] });
      const taskRecords = [
        createTask({ id: "z-first", title: "Перший", listId: "source", sectionId: "moving", position: 0,
          dueDate: "2027-01-07", dueTime: "15:00", showOutsideProject: true,
          projectId: project.id, projectSectionId: "phase", projectPosition: 0 }),
        createTask({ id: "m-complete", title: "Виконаний", listId: "source", sectionId: "moving", position: 1,
          status: "completed", completedAt: "2026-01-01T00:00:00.000Z" }),
        createTask({ id: "a-last", title: "Останній", listId: "source", sectionId: "moving", position: 2 }),
        createTask({ id: "archived-task", title: "Архівне завдання", listId: "archive", sectionId: "archived-section" }),
        createTask({ id: "snapshot", title: "Знімок", listId: "target", sectionId: "existing",
          savedSteps: [{ title: "Крок", description: "", status: "active", listId: "source", sectionId: "moving" }] })
      ];
      for (const list of listRecords) await listDb.put(list);
      await sectionDb.applyChanges({ sections: sectionRecords, tasks: taskRecords });
      await projectDb.put(project);
      await initializeApp();
    });

    const snapshot = () => page.evaluate(() => appDb.exportAll());
    const confirm = page.locator("#editor-save-confirm");
    const picker = page.locator("#list-conversion-picker");
    const choose = page.locator("#list-conversion-destination");
    const destinationOptions = choose.locator("[data-list-id]");
    const selectDestination = async id => {
      const option = choose.locator(`[data-list-id="${id}"]`);
      if (await option.getAttribute("data-list-archived") === "true") {
        const archive = choose.getByRole("button", { name: "Архівовані списки" });
        if (await archive.getAttribute("aria-expanded") === "false") await archive.click();
      }
      await option.click();
    };
    const more = kind => page.locator(`#${kind}-conversion-more`);
    const conversionAction = kind => page.locator(`[data-convert-placement="${kind}"]`);
    const sectionHeader = id => page.locator(`#task-list [data-section-id="${id}"] .list-section-toggle`);
    const listRow = id => page.locator(`#main-menu-lists [data-list-id="${id}"]`);
    const convert = async kind => {
      await more(kind).click();
      await conversionAction(kind).click();
    };
    const holdToSelect = async (row, selected) => {
      await row.scrollIntoViewIfNeeded();
      const box = await row.boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      try { await selected.waitFor(); }
      finally { await page.mouse.up(); }
      await selected.waitFor();
    };
    const selectSection = id => holdToSelect(sectionHeader(id), sectionHeader(id).and(page.locator('[aria-pressed="true"]')));
    const openListMenu = async id => {
      await page.click("#main-menu-open");
      const archiveTrigger = page.locator("#main-menu-lists .list-archive-trigger");
      if (await listRow(id).getAttribute("data-list-archived") === "true" &&
          await archiveTrigger.getAttribute("aria-expanded") === "false") await archiveTrigger.click();
    };
    const selectListInMenu = async id => {
      await openListMenu(id);
      await holdToSelect(listRow(id), listRow(id).and(page.locator('[aria-selected="true"]')));
    };
    const openListInMenu = async id => {
      await openListMenu(id);
      await listRow(id).click();
    };
    const source = await snapshot();
    await selectListInMenu("source");
    await convert("list");
    await page.getByText("Список із власними секціями перетворити неможливо", { exact: true }).waitFor();
    assert.deepEqual(await snapshot(), source);
    await page.click("#main-menu-selection-close");
    await listRow("source").click();
    await more("section").waitFor({ state: "hidden" });
    await selectSection("moving");

    await more("section").click();
    assert.equal(await conversionAction("section").isEnabled(), true);
    await page.evaluate(() => renderCurrentTasks());
    await conversionAction("section").click();
    await confirm.getByRole("heading", { name: /Перетворити секцію «Черга» на список/ }).waitFor();
    await confirm.getByRole("button", { name: "Скасувати" }).click();
    assert.deepEqual(await snapshot(), source);

    await sectionHeader("empty").click();
    await page.getByText("Секцій: 2", { exact: true }).waitFor();
    await convert("section");
    await page.getByText("Виділіть одну секцію, щоб перетворити її на список", { exact: true }).waitFor();
    assert.deepEqual(await snapshot(), source);
    await page.click("#list-section-selection-close");
    await more("section").waitFor({ state: "hidden" });
    await openListInMenu("archive");
    await waitInPage(page, async () => (await settingsDb.listArchiveExpansion()).mainMenu);
    const beforeArchivedCancel = await snapshot();
    await selectSection("archived-section");
    await convert("section");
    await confirm.getByRole("heading", { name: /на архівований список/ }).waitFor();
    await confirm.getByRole("button", { name: "Скасувати" }).click();
    assert.deepEqual(await snapshot(), beforeArchivedCancel);

    await openListInMenu("source");
    await selectSection("moving");
    await convert("section");
    await confirm.getByRole("button", { name: "Перетворити", exact: true }).click();
    await page.waitForFunction(() => activeList()?.title === "Черга");
    const newListId = await page.evaluate(() => activeListId);
    assert.deepEqual(await page.locator("#task-list > [data-id]").evaluateAll(rows => rows.map(row => row.dataset.id)),
      ["z-first", "a-last"]);
    await more("section").waitFor({ state: "hidden" });
    const beforeReload = await snapshot();
    await page.reload();
    await page.waitForFunction(id => lists.some(list => list.id === id), newListId);
    await openListInMenu(newListId);
    assert.deepEqual(await page.locator("#task-list > [data-id]").evaluateAll(rows => rows.map(row => row.dataset.id)),
      ["z-first", "a-last"]);
    const lifted = await snapshot();
    assert.deepEqual(lifted, beforeReload);
    assert.ok(!lifted.sections.some(section => section.id === "moving"));
    const liftedList = lifted.lists.find(list => list.id === newListId);
    assert.equal(liftedList.position, 4);
    assert.equal(liftedList.description, "Опис черги");
    assert.deepEqual(liftedList.customFields, { accentColor: "green", sample: { value: 1 } });
    assert.equal(liftedList.collapsed, undefined);
    assert.equal(await page.locator(`#desktop-nav-lists [data-list-id="${newListId}"] .list-color-dot`)
      .evaluate(dot => Boolean(dot.style.backgroundColor)), true);
    assert.equal(lifted.projects[0].defaultListId, newListId);
    assert.equal(lifted.projects[0].defaultListSectionId, null);
    assert.equal(lifted.projects[0].lastListId, "source");
    assert.equal(lifted.tasks.find(task => task.id === "snapshot").savedSteps[0].listId, newListId);

    await page.evaluate(async id => {
      await settingsDb.setTodayListId(id);
      const project = { ...projects[0], lastListId: id };
      await projectDb.put(project);
      projects = [project];
    }, newListId);
    const beforeSecond = await snapshot();
    await selectListInMenu(newListId);
    await convert("list");
    await choose.locator(".list-dropdown-search:focus").waitFor();
    assert.deepEqual(await destinationOptions.evaluateAll(options => options.map(option => option.dataset.listId)),
      ["source", "target", "archive"]);
    await selectDestination("target");
    await picker.getByText("Секція з такою назвою вже є", { exact: true }).waitFor();
    assert.equal(await confirm.isVisible(), false);
    await picker.getByRole("button", { name: "Закрити" }).click();
    assert.deepEqual(await snapshot(), beforeSecond);

    await page.evaluate(async () => {
      await appDb.delete("sections", "duplicate");
      sections = sections.filter(section => section.id !== "duplicate");
    });
    await convert("list");
    await selectDestination("target");
    const beforeCancel = await snapshot();
    await confirm.getByRole("button", { name: "Скасувати" }).click();
    await picker.waitFor();
    assert.deepEqual(await snapshot(), beforeCancel);
    await selectDestination("target");
    await page.evaluate(async () => {
      await sectionDb.put(createSection({ id: "racing", listId: "target", title: "ЧЕРГА", position: 6 }));
    });
    const beforeConflict = await snapshot();
    await confirm.getByRole("button", { name: "Перетворити", exact: true }).click();
    await page.getByText("Секція з такою назвою вже є", { exact: true }).filter({ visible: true }).waitFor();
    assert.deepEqual(await snapshot(), beforeConflict);
    await page.evaluate(() => appDb.delete("sections", "racing"));

    await convert("list");
    await selectDestination("target");
    await confirm.getByRole("button", { name: "Перетворити", exact: true }).click();
    await page.locator("#task-list").getByText("Черга", { exact: true }).waitFor();
    const sectionId = await page.evaluate(() => sections.find(section => section.title === "Черга").id);
    const sectionRows = () => page.locator(`#task-list [data-section-id="${sectionId}"] [data-id]`)
      .evaluateAll(rows => rows.map(row => row.dataset.id));
    assert.deepEqual(await sectionRows(), ["z-first", "a-last"]);
    await page.reload();
    await page.waitForFunction(() => sections.some(section => section.title === "Черга"));
    await page.evaluate(() => openList("target"));
    assert.deepEqual(await sectionRows(), ["z-first", "a-last"]);
    const saved = await snapshot();
    assert.ok(!saved.lists.some(list => list.id === newListId));
    const savedSection = saved.sections.find(section => section.id === sectionId);
    assert.equal(savedSection.position, 6);
    assert.equal(savedSection.description, liftedList.description);
    assert.deepEqual(savedSection.customFields, liftedList.customFields);
    assert.equal(savedSection.isListArchived, undefined);
    await page.evaluate(async () => validateBackupData(await appDb.exportAll()));
    assert.deepEqual(saved.tasks.filter(task => task.sectionId === sectionId).sort((a, b) => a.position - b.position)
      .map(({ id, listId, status, dueDate, dueTime, completedAt, projectId, projectSectionId, projectPosition }) =>
        [id, listId, status, dueDate, dueTime, completedAt, projectId, projectSectionId, projectPosition]), [
      ["z-first", "target", "active", "2027-01-07", "15:00", null, "project", "phase", 0],
      ["m-complete", "target", "completed", null, null, "2026-01-01T00:00:00.000Z", null, null, null],
      ["a-last", "target", "active", null, null, null, null, null, null]
    ]);
    const project = saved.projects[0];
    assert.deepEqual([project.defaultListId, project.defaultListSectionId, project.lastListId], ["target", sectionId, "target"]);
    assert.equal(saved.tasks.find(task => task.id === "snapshot").savedSteps[0].sectionId, sectionId);
    assert.equal(saved.settings.find(setting => setting.id === "task-defaults").todayListId, "target");

    await openListInMenu("archive");
    await selectSection("archived-section");
    await convert("section");
    await confirm.getByRole("button", { name: "Перетворити", exact: true }).click();
    await page.waitForFunction(() => activeList()?.title === "В архіві");
    const archivedId = await page.evaluate(() => activeListId);
    await page.reload();
    await page.waitForFunction(id => lists.some(list => list.id === id && list.isListArchived), archivedId);
    await openListInMenu(archivedId);
    await page.locator("#task-list").getByText("Архівне завдання", { exact: true }).waitFor();

    await openListInMenu("source");
    await selectSection("empty");
    await convert("section");
    await confirm.getByRole("button", { name: "Перетворити", exact: true }).click();
    await page.waitForFunction(() => activeList()?.title === "Порожня");
    const emptyId = await page.evaluate(() => activeListId);
    await selectListInMenu(emptyId);
    await convert("list");
    await selectDestination("target");
    await confirm.getByRole("button", { name: "Перетворити", exact: true }).click();
    await page.locator("#task-list").getByText("Порожня", { exact: true }).waitFor();
    const stale = await page.context().newPage();
    await stale.goto(page.url());
    const clickConfirm = () => confirm.getByRole("button", { name: "Перетворити", exact: true }).click();
    for (const kind of ["section", "list"]) {
      const fromSection = kind === "section";
      const title = fromSection ? "Черга зі старої вкладки" : "Список зі старої вкладки";
      const request = fromSection
        ? { listId: "race-parent", sectionId: "race-section" }
        : { listId: "race-list", destinationId: "target" };
      const taskId = `race-task-${kind}`;
      await page.evaluate(async ({ request, taskId, title }) => {
        await listDb.put(createList({ id: request.listId, title: request.sectionId ? "Батьківський" : title }));
        if (request.sectionId) {
          await sectionDb.put(createSection({ id: request.sectionId, listId: request.listId, title }));
        }
        await taskDb.put(createTask({ id: taskId, listId: request.listId, sectionId: request.sectionId, title: "Завдання" }));
        await initializeApp();
      }, { request, taskId, title });
      await stale.reload();
      await stale.waitForFunction(id => tasks.some(task => task.id === id), taskId);
      await stale.evaluate(({ taskId, listId }) => {
        openList(listId);
        openTaskDetails(tasks.find(task => task.id === taskId));
      }, { taskId, listId: request.listId });
      const openConfirmation = async () => {
        if (fromSection) {
          await openListInMenu(request.listId);
          await selectSection(request.sectionId);
        } else {
          await page.evaluate(() => { if (!els.mainMenu.hidden) closeMainMenu(); });
          await selectListInMenu(request.listId);
        }
        await convert(kind);
        if (!fromSection) {
          await selectDestination("target");
        }
        await confirm.waitFor();
      };
      const reloadAndCompare = async expected => {
        await page.reload();
        await page.waitForFunction(id => tasks.some(task => task.id === id), taskId);
        assert.deepEqual(await snapshot(), expected);
      };

      await openConfirmation();
      const beforeCancel = await snapshot();
      await confirm.getByRole("button", { name: "Скасувати" }).click();
      await reloadAndCompare(beforeCancel);

      await openConfirmation();
      const renamed = fromSection ? ["sections", request.sectionId] : ["lists", request.destinationId];
      await stale.evaluate(async ([store, id]) => {
        const record = await appDb.get(store, id);
        await appDb.put(store, { ...record, title: record.title + " оновлено" });
      }, renamed);
      const afterRename = await snapshot();
      await clickConfirm();
      await page.getByText(/Назва секції або списку змінилася/).filter({ visible: true }).waitFor();
      await reloadAndCompare(afterRename);

      await openConfirmation();
      const extraId = `race-extra-${kind}`;
      await stale.evaluate(({ listId, sectionId, extraId }) =>
        taskDb.put(createTask({ id: extraId, listId, sectionId, title: "Додане завдання", position: 1 })),
      { ...request, extraId });
      const afterMembership = await snapshot();
      await clickConfirm();
      await page.getByText(/Набір завдань для перенесення змінився/).filter({ visible: true }).waitFor();
      await reloadAndCompare(afterMembership);
      await page.evaluate(id => appDb.delete("tasks", id), extraId);

      const accepted = await page.evaluate(async request => {
        const { lists, sections, tasks } = await appDb.exportAll();
        const { titles, taskIds, sourceArchived } = listConversionConfirmation(lists, sections, tasks, request);
        return { ...request, confirmation: { titles, taskIds, sourceArchived } };
      }, request);
      const beforeAbort = await snapshot();
      const aborted = await page.evaluate(async ({ accepted, store }) => {
        const add = IDBObjectStore.prototype.add;
        IDBObjectStore.prototype.add = function (...args) {
          const write = add.apply(this, args);
          if (this.name === store) write.addEventListener("success", () => this.transaction.abort(), { once: true });
          return write;
        };
        try { await convertListPlacement(accepted); }
        catch (error) { return error.message; }
        finally { IDBObjectStore.prototype.add = add; }
      }, { accepted, store: fromSection ? "lists" : "sections" });
      assert.equal(aborted, "Транзакцію скасовано");
      await reloadAndCompare(beforeAbort);

      await openConfirmation();
      await clickConfirm();
      await page.waitForFunction(({ listId, sectionId }) => sectionId
        ? !sections.some(section => section.id === sectionId) : !lists.some(list => list.id === listId), request);
      const converted = await snapshot();
      const moved = converted.tasks.find(task => task.id === taskId);
      assert.equal((fromSection ? converted.lists : converted.sections).filter(record => record.title === title + (fromSection ? " оновлено" : "")).length, 1);
      await page.evaluate(async accepted => {
        try { await convertListPlacement(accepted); }
        catch (error) { return error.message; }
        throw new Error("Повторне підтвердження прийнято");
      }, accepted);
      assert.deepEqual(await snapshot(), converted);

      await stale.evaluate(() => { els.description.value = "- [x] Зміна зі старої вкладки"; });
      await stale.locator(fromSection ? "#task-editor-back" : "#detail-toggle").click();
      await waitInPage(stale, async ({ taskId, fromSection }) => {
        const task = await appDb.get("tasks", taskId);
        return task?.description === "- [x] Зміна зі старої вкладки" && task.status === (fromSection ? "active" : "completed");
      }, { taskId, fromSection });
      const afterStaleWrite = await snapshot();
      const written = afterStaleWrite.tasks.filter(task => task.id === taskId);
      assert.equal(written.length, 1);
      assert.deepEqual([written[0].listId, written[0].sectionId, written[0].position],
        [moved.listId, moved.sectionId, moved.position]);
      assert.equal(written[0].description, "- [x] Зміна зі старої вкладки");
      assert.equal(written[0].status, fromSection ? "active" : "completed");
      await reloadAndCompare(afterStaleWrite);
    }
    await stale.close();
    for (const [destinationId, archived] of [["target", false], ["archive", true]]) {
      const id = `archived-source-${destinationId}`;
      const title = `Архівне джерело ${destinationId}`;
      const taskTitle = `Завдання ${destinationId}`;
      await page.evaluate(async ({ id, title, taskTitle }) => {
        await listDb.put(createList({ id, title, isListArchived: true }));
        await taskDb.put(createTask({ id, title: taskTitle, listId: id }));
        await initializeApp();
      }, { id, title, taskTitle });

      await selectListInMenu(id);
      await convert("list");
      const options = await destinationOptions.evaluateAll(items => items.map(option => option.dataset.listId));
      assert.ok(options.includes("target") && options.includes("archive"));
      assert.ok(!options.includes(id));
      await selectDestination(destinationId);
      await confirm.getByRole("button", { name: "Перетворити", exact: true }).click();
      await page.locator("#task-list").getByText(taskTitle, { exact: true }).waitFor();

      const saved = await snapshot();
      const section = saved.sections.find(item => item.title === title);
      assert.equal(section.listId, destinationId);
      assert.ok(!saved.lists.some(list => list.id === id));
      assert.equal(saved.lists.find(list => list.id === destinationId).isListArchived, archived);
      const task = saved.tasks.find(task => task.id === id);
      assert.deepEqual([task.listId, task.sectionId], [destinationId, section.id]);

      await page.reload();
      await page.waitForFunction(sectionId => sections.some(section => section.id === sectionId), section.id);
      await openListInMenu(destinationId);
      await sectionHeader(section.id).waitFor();
      await page.locator("#task-list").getByText(taskTitle, { exact: true }).waitFor();
      assert.deepEqual(await snapshot(), saved);
    }
    assert.deepEqual(errors, []);
    console.log("list conversion: both directions, empty, cancel, conflict rollback, links and reload passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
