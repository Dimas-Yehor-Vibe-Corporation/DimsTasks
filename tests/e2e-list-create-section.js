const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({ executablePath: null });
  try {
    await page.evaluate(async () => {
      await listDb.put(createList({ id: "empty-list", title: "Робота", kind: "regular" }));
      await projectDb.put(createProject({ id: "section-project", title: "Ремонт" }));
    });
    const reload = () => page.reload({ waitUntil: "networkidle" });
    const openListFromMenu = async () => {
      await page.click("#main-menu-open");
      await page.click('#main-menu-lists [data-list-id="empty-list"]');
    };
    const trigger = page.getByRole("button", { name: "Створити секцію", exact: true });
    const listTrigger = page.locator("#list-main-create-section");
    const dialog = page.locator("#project-section-new-dialog");
    const name = dialog.getByLabel("Назва секції");
    const save = dialog.getByRole("button", { name: "Створити секцію" });
    const readSections = () => page.evaluate(() => sectionDb.all());
    const readTasks = () => page.evaluate(() => taskDb.all());
    const section = page.locator("#task-list > .list-section").filter({ hasText: "План" });

    await reload();
    for (const id of ["system-list-inbox", "system-list-today", "system-list-tomorrow"]) {
      await page.evaluate(id => openList(id), id);
      await listTrigger.waitFor({ state: "hidden" });
    }
    await openListFromMenu();
    await page.locator("#empty-state").waitFor();
    await trigger.click();
    await name.fill("Чернетка");
    await dialog.getByRole("button", { name: "Скасувати" }).click();
    await dialog.waitFor({ state: "hidden" });
    await page.locator("#list-main-create-section:focus").waitFor();
    assert.deepEqual(await readSections(), []);
    await page.locator("#empty-state").waitFor();

    await trigger.click();
    await name.fill("  План  ");
    await save.click();
    await dialog.waitFor({ state: "hidden" });
    await section.getByText("План", { exact: true }).waitFor();
    assert.equal(await section.locator(".list-section-count").textContent(), "0");
    const saved = await readSections();
    assert.equal(saved.length, 1);
    assert.equal(saved[0].listId, "empty-list");
    assert.equal(saved[0].title, "План");
    assert.deepEqual(await readTasks(), []);

    await trigger.click();
    await name.fill(" план ");
    await save.click();
    await dialog.getByRole("alert").getByText("Секція з такою назвою вже є").waitFor();
    await dialog.getByRole("button", { name: "Скасувати" }).click();
    await dialog.waitFor({ state: "hidden" });
    await reload();
    await openListFromMenu();
    await section.getByText("План", { exact: true }).waitFor();
    assert.deepEqual(await readSections(), saved);
    assert.deepEqual(await readTasks(), []);

    await page.click("#nav-projects");
    await page.locator(".project-card", { hasText: "Ремонт" }).click();
    await page.click("#project-main-create-section");
    await dialog.getByLabel("Розміщення").waitFor();
    await name.fill("Підготовка");
    await save.click();
    await dialog.waitFor({ state: "hidden" });
    await page.locator("#project-task-list").getByText("Підготовка", { exact: true }).waitFor();
    const [project] = await page.evaluate(() => projectDb.all());
    assert.deepEqual(project.projectSections.map(section => section.title), ["Підготовка"]);
    assert.deepEqual(await readSections(), saved);
    assert.deepEqual(errors, []);
    console.log("list section creation scenario passed");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
