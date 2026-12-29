"use strict";

const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    const ids = await page.evaluate(async () => {
      const work = await addList("Робота", { fromMainMenu: false });
      const home = await addList("Дім", { fromMainMenu: false });
      const prep = createSection({ listId: work.id, title: "Підготовка" });
      const errands = createSection({ listId: home.id, title: "Справи" });
      const phase = { id: crypto.randomUUID(), title: "Етап проєкту", collapsed: false };
      const project = createProject({ title: "Тест секції", projectSections: [phase] });
      const existing = createTask({ title: "Чинне завдання", listId: work.id, sectionId: prep.id, position: 4 });
      await sectionDb.put(prep);
      await sectionDb.put(errands);
      await projectDb.put(project);
      await taskDb.putMany([existing]);
      sections = await sectionDb.all();
      await loadProjects();
      await refresh();
      return { work: work.id, home: home.id, prep: prep.id, errands: errands.id, phase: phase.id, project: project.id };
    });

    const list = page.locator("#project-default-list-trigger");
    const listOptions = page.locator("#project-default-list-options");
    async function chooseList(name) {
      await list.click();
      await listOptions.getByRole("option", { name, exact: true }).click();
      await listOptions.waitFor({ state: "hidden" });
    }
    const section = page.locator("#project-default-section");
    const openProjectScreen = async () => {
      await page.click("#nav-projects");
      await page.locator("#active-projects .project-card").filter({ hasText: "Тест секції" }).click();
    };
    const edit = () => page.click("#project-edit-open");
    async function save() {
      await page.click("#project-edit-close");
      await page.locator("#project-editor").waitFor({ state: "hidden" });
    }
    async function add(title, listId, sectionId, projectSectionId = null) {
      await page.addProjectStep(title, projectSectionId);
      await page.waitForFunction(title => tasks.some(task => task.title === title), title);
      const task = await page.evaluate(async title => (await taskDb.all()).find(task => task.title === title), title);
      assert.equal(task.listId, listId);
      assert.equal(task.sectionId, sectionId);
      assert.equal(task.projectSectionId, projectSectionId);
      return task;
    }
    async function upload(payload, expectedSectionId) {
      await page.locator("#backup-file").setInputFiles({
        name: "dims-tasks.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(payload))
      });
      const preview = page.locator("#backup-preview");
      await preview.waitFor();
      await page.click("#backup-replace");
      await preview.waitFor({ state: "hidden" });
      await waitInPage(page, async ({ projectId, expectedSectionId }) =>
        (await projectDb.all()).find(project => project.id === projectId)?.defaultListSectionId === expectedSectionId,
      { projectId: ids.project, expectedSectionId });
    }

    await openProjectScreen();
    await edit();
    assert.equal(await list.innerText(), "Останній вибраний");
    assert.equal(await section.isVisible(), false);
    await chooseList("Робота");
    assert.equal(await section.inputValue(), "");
    await section.selectOption(ids.prep);
    await save();

    await page.reload({ waitUntil: "networkidle" });
    await openProjectScreen();
    await edit();
    assert.equal(await list.innerText(), "Робота");
    assert.equal(await section.inputValue(), ids.prep);
    await save();
    const added = await add("Крок після перезавантаження", ids.work, ids.prep, ids.phase);
    assert.equal(added.position, await page.evaluate(async () => (await taskDb.all()).find(task => task.title === "Чинне завдання").position + 1));
    await page.locator("#project-task-list").getByText("Крок після перезавантаження").waitFor();

    const current = await page.evaluate(async () => JSON.parse(await (await prepareBackup()).blob.text()));
    assert.equal(current.formatVersion, 40);
    assert.equal(current.data.projects[0].defaultListSectionId, ids.prep);
    const legacy = structuredClone(current);
    legacy.formatVersion = 30;
    delete legacy.data.projects[0].defaultListSectionId;

    await edit();
    await chooseList("Дім");
    assert.equal(await section.inputValue(), "");
    await save();
    await add("Крок після зміни списку", ids.home, null);
    await edit();
    await section.selectOption(ids.errands);
    await save();

    await page.evaluate(async id => { await closeProject(); openList(id); }, ids.home);
    const header = page.locator(`[data-section-id="${ids.errands}"] .list-section-toggle`);
    await header.scrollIntoViewIfNeeded();
    const box = await header.boundingBox();
    await page.mouse.move(box.x + 30, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForFunction(id => selectedListSectionIds.has(id), ids.errands);
    await page.mouse.up();
    await page.click("#list-section-delete");
    await page.click("#project-section-action-confirm");
    await header.waitFor({ state: "detached" });
    await openProjectScreen();
    await add("Крок після видалення секції", ids.home, null);
    await edit();
    assert.equal(await section.isVisible(), false);
    await save();

    await edit();
    await chooseList("Останній вибраний");
    assert.equal(await section.isVisible(), false);
    await save();
    await add("Автоматичний список", ids.home, null);

    await page.evaluate(() => closeProject());
    await page.click("#main-menu-open");
    await page.click("#settings-open");
    await upload(legacy, null);
    await upload(current, ids.prep);
    await page.reload({ waitUntil: "networkidle" });
    await openProjectScreen();
    await add("Крок після імпорту", ids.work, ids.prep);

    assert.deepEqual(errors, []);
    console.log("Project default list and section: PASS");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
