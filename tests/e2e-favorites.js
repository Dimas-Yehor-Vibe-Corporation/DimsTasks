const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  page.setDefaultTimeout(5000);
  try {
    await page.locator("#main-menu-open").click();
    await page.locator("#favorites-open").click();
    await page.getByText("Торкніться зірочки", { exact: false }).waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#favorites").waitFor({ state: "hidden" });
    await page.locator('#main-menu-open[aria-expanded="true"]').click();
    const ids = await page.evaluate(async () => {
      const task = createTask({ title: "Замовити квитки" });
      const project = createProject({ title: "Поїздка до Львова" });
      await taskDb.put(task);
      await projectDb.put(project);
      await refresh();
      openTaskDetails(tasks.find(item => item.id === task.id));
      return { task: task.id, project: project.id };
    });
    await page.locator("#task-favorite").click();
    await page.locator('#task-favorite[aria-pressed="true"]').waitFor();
    assert.equal((await page.locator("#task-favorite").boundingBox()).width, 40);
    await page.locator("#task-editor-back").click();
    await page.locator("#task-editor").waitFor({ state: "hidden" });
    await page.evaluate(id => { openProjects(); openProject(id); }, ids.project);
    await page.locator("#project-favorite").click();
    await page.locator('#project-favorite[aria-pressed="true"]').waitFor();

    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(({ task, project }) =>
      tasks.some(item => item.id === task) && projects.some(item => item.id === project), ids);
    const saved = await page.evaluate(async () => ({
      task: (await taskDb.all()).find(item => item.title === "Замовити квитки")?.isFavorite,
      project: (await projectDb.all()).find(item => item.title === "Поїздка до Львова")?.isFavorite
    }));
    assert.deepEqual(saved, { task: true, project: true });
    await page.locator("#main-menu-open").click();
    await page.locator("#favorites-open").click();
    await page.locator("#favorites").getByRole("button", { name: "Поїздка до Львова" }).waitFor();
    await page.locator("#favorites").getByRole("button", { name: /Замовити квитки/ }).click();
    await page.locator("#task-actions-trigger").click();
    await page.getByRole("menuitem", { name: "Прибрати з улюбленого" }).click();
    await page.locator('#task-favorite[aria-pressed="false"]').waitFor();
    await page.locator("#task-editor-back").click();
    await page.locator("#task-editor").waitFor({ state: "hidden" });
    await page.locator("#main-menu-open").click();
    await page.locator("#favorites-open").click();
    await page.locator("#favorites").getByRole("button", { name: "Поїздка до Львова" }).click();
    await page.locator("#project-screen-title").getByText("Поїздка до Львова").waitFor();
    assert.equal((await page.evaluate(() => taskDb.all()))[0].isFavorite, false);
    assert.deepEqual(errors, []);
    console.log("Favorites scenario passed");
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
