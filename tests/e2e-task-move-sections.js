const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    const ids = await page.evaluate(async () => {
      const source = createList({ title: "Вихідний список" });
      const target = createList({ title: "Новий список" });
      const plain = createList({ title: "Простий список" });
      const sourceSection = createSection({ listId: source.id, title: "Поточна секція" });
      const section = createSection({ listId: target.id, title: "Підготовка" });
      const duplicateSection = createSection({ listId: source.id, title: "Підготовка", position: 1 });
      const otherSection = createSection({ listId: target.id, title: "Пізніше", position: 1 });
      const projectSection = { id: crypto.randomUUID(), title: "Етап проєкту", collapsed: false };
      const project = createProject({ title: "Проєкт", projectSections: [projectSection] });
      const single = createTask({ title: "Окреме завдання", listId: source.id, sectionId: sourceSection.id });
      const scheduled = createTask({ title: "Завдання за датою", listId: source.id, dueDate: localDateValue() });
      const first = createTask({ title: "Перший крок", listId: source.id, position: 2,
        projectId: project.id, projectSectionId: projectSection.id, showOutsideProject: true, projectPosition: 0 });
      const second = createTask({ title: "Другий крок", listId: source.id, position: 1,
        projectId: project.id, projectSectionId: projectSection.id, showOutsideProject: true, projectPosition: 1 });
      const resident = createTask({ title: "Завдання в секції", listId: target.id, sectionId: section.id });
      const neighbour = createTask({ title: "Сусіднє завдання", listId: target.id, sectionId: otherSection.id });
      for (const list of [source, target, plain]) await listDb.put(list);
      for (const item of [sourceSection, section, duplicateSection, otherSection]) await sectionDb.put(item);
      await projectDb.put(project);
      await taskDb.putMany([single, scheduled, first, second, resident, neighbour]);
      await refresh();
      openList(source.id);
      return Object.fromEntries(Object.entries({ source, target, plain, sourceSection, section, otherSection,
        project, projectSection, single, scheduled, first, second, resident, neighbour }).map(([key, record]) => [key, record.id]));
    });

    const listOption = (menu, id) => menu.locator(`[data-list-id="${id}"]`);
    const sectionOption = (menu, id) => menu.locator(`[data-section-id="${id}"]`);
    const read = () => page.evaluate(async () => Object.fromEntries((await taskDb.all()).map(task => [task.id, task])));
    const waitForMove = (id, listId, sectionId) => waitInPage(page, async ({ id, listId, sectionId }) => {
      const task = (await taskDb.all()).find(task => task.id === id);
      return task?.listId === listId && task.sectionId === sectionId;
    }, { id, listId, sectionId });
    const row = (surface, id) => page.locator(`${surface} .swipe-row[data-id="${id}"]`);
    async function holdTask(surface, id) {
      const task = row(surface, id);
      await task.scrollIntoViewIfNeeded();
      const box = await task.boundingBox();
      await page.mouse.move(box.x + 32, box.y + box.height / 2);
      await page.mouse.down();
      await page.waitForFunction(id => selectedTaskIds.has(id), id);
      await page.mouse.up();
    }

    await holdTask("#task-list", ids.single);
    const listMenu = page.locator("#selected-list-options");
    const openListMove = () => page.click("#list-selected");
    await openListMove();
    const destinationSearch = listMenu.getByRole("searchbox", { name: "Пошук списку або секції" });
    await destinationSearch.fill("НОВИЙ");
    await listOption(listMenu, ids.source).waitFor({ state: "hidden" });
    await listOption(listMenu, ids.target).click();
    assert.equal(await listMenu.locator(".move-section-header strong").textContent(), "Новий список");
    assert.deepEqual(await listMenu.locator(".move-section-rows button").allTextContents(),
      ["Підготовка", "Пізніше"]);
    const sectionSearch = listMenu.getByRole("searchbox", { name: "Пошук секції" });
    assert.equal(await sectionSearch.evaluate(input => input === document.activeElement), true);
    await sectionSearch.fill("ПІЗН");
    await sectionOption(listMenu, ids.section).waitFor({ state: "hidden" });
    await sectionOption(listMenu, ids.otherSection).waitFor({ state: "visible" });
    await sectionSearch.fill("немає збігів");
    await listMenu.getByText("Секцій не знайдено").waitFor();
    await listMenu.getByRole("button", { name: "Без секції" }).waitFor();
    await listMenu.getByRole("button", { name: "Назад до списків" }).click();
    assert.equal(await destinationSearch.evaluate(input => input === document.activeElement), true);
    assert.equal(await destinationSearch.inputValue(), "НОВИЙ");
    await listOption(listMenu, ids.target).click();
    await listMenu.getByRole("button", { name: "Закрити переміщення" }).click();
    await listMenu.waitFor({ state: "hidden" });
    const unchanged = (await read())[ids.single];
    assert.equal(unchanged.listId, ids.source);
    assert.equal(unchanged.sectionId, ids.sourceSection);

    await openListMove();
    await listOption(listMenu, ids.target).click();
    await listMenu.getByRole("button", { name: "Без секції" }).click();
    await waitForMove(ids.single, ids.target, null);
    await row("#task-list", ids.single).waitFor({ state: "detached" });
    await page.evaluate(id => openList(id), ids.target);
    await row("#task-list", ids.single).getByText("Окреме завдання").waitFor();

    await page.evaluate(id => openProject(id), ids.project);
    await holdTask("#project-task-list", ids.second);
    await row("#project-task-list", ids.first).click();
    await page.click("#project-list-selected");
    const projectMenu = page.locator("#project-list-options");
    await projectMenu.getByRole("searchbox", { name: "Пошук списку або секції" }).fill("  ПІДГОТ  ");
    await listOption(projectMenu, ids.target).waitFor({ state: "hidden" });
    await projectMenu.getByRole("option", { name: "Підготовка — Вихідний список", exact: true }).waitFor();
    await projectMenu.getByRole("option", { name: "Підготовка — Новий список", exact: true }).click();
    await waitForMove(ids.second, ids.target, ids.section);
    const grouped = await read();
    assert.deepEqual([ids.first, ids.second, ids.resident, ids.neighbour].map(id => grouped[id].position), [0, 1, 2, 0]);
    for (const [position, id] of [ids.first, ids.second].entries()) {
      assert.equal(grouped[id].projectId, ids.project);
      assert.equal(grouped[id].projectSectionId, ids.projectSection);
      assert.equal(grouped[id].projectPosition, position);
    }

    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#nav-upcoming").click();
    await holdTask("#upcoming-feed", ids.scheduled);
    const upcomingMenu = page.locator("#upcoming-list-options");
    await page.click("#upcoming-more");
    await page.click("#upcoming-selection-move");
    await listOption(upcomingMenu, ids.target).click();
    await sectionOption(upcomingMenu, ids.otherSection).click();
    await waitForMove(ids.scheduled, ids.target, ids.otherSection);
    await row("#upcoming-feed", ids.scheduled).locator(".task-list-name", { hasText: "Новий список" }).waitFor();

    await page.evaluate(() => showGlobalSearch({ reset: true }));
    await page.fill("#global-search-input", "Окреме завдання");
    const result = page.locator(`[data-search-key="task:${ids.single}"]`);
    const searchMenu = page.locator("#global-search-destination");
    async function openSearchMove() {
      await result.getByRole("button", { name: "Дії із завданням" }).click();
      await result.getByRole("button", { name: "Перемістити в інший список" }).click();
    }
    await openSearchMove();
    await listOption(searchMenu, ids.source).click();
    await searchMenu.getByRole("button", { name: "Закрити переміщення" }).click();
    await searchMenu.waitFor({ state: "hidden" });
    assert.equal((await read())[ids.single].listId, ids.target);
    await openSearchMove();
    await searchMenu.getByRole("searchbox").fill("Поточна секція");
    await listOption(searchMenu, ids.source).waitFor({ state: "hidden" });
    await searchMenu.getByRole("button", { name: "Поточна секція — Вихідний список", exact: true }).click();
    await result.getByText(/Вихідний список/).waitFor();
    await waitForMove(ids.single, ids.source, ids.sourceSection);
    await openSearchMove();
    await listOption(searchMenu, ids.plain).click();
    await result.getByText(/Простий список/).waitFor();
    await waitForMove(ids.single, ids.plain, null);

    await page.reload({ waitUntil: "networkidle" });
    await page.evaluate(id => openList(id), ids.target);
    await row(`#task-list [data-section-id="${ids.section}"]`, ids.first).getByText("Перший крок").waitFor();
    await row("#task-list", ids.second).getByText("Другий крок").waitFor();
    const stored = await read();
    for (const id of [ids.first, ids.second, ids.resident]) assert.deepEqual(stored[id], grouped[id]);
    assert.equal(stored[ids.scheduled].listId, ids.target);
    assert.equal(stored[ids.scheduled].sectionId, ids.otherSection);
    assert.equal(stored[ids.single].listId, ids.plain);
    assert.equal(stored[ids.single].sectionId, null);
    assert.deepEqual(errors, []);
    console.log("Task move between list sections: PASS");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
