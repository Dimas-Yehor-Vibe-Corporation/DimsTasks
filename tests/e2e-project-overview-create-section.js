const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({ executablePath: null });
  try {
    const directCreate = page.locator("#projects-main-create-section");
    const dialog = page.locator("#projects-sections-dialog");
    const name = dialog.locator("#projects-section-name");
    const close = dialog.locator("#projects-sections-close");
    const layout = () => page.evaluate(() => settingsDb.projectOverviewSections());
    const directSection = page.locator("#active-projects .list-section-label").getByText("Перший розділ", { exact: true });
    await page.click("#nav-projects");
    await page.locator("#projects-empty").waitFor();
    const emptyLayout = await layout();
    await directCreate.click();
    await dialog.locator("#projects-section-name:focus").waitFor();
    await name.fill("Чернетка");
    await close.click();
    await dialog.waitFor({ state: "hidden" });
    assert.deepEqual(await layout(), emptyLayout);
    await page.locator("#projects-empty").waitFor();

    await directCreate.click();
    await name.fill("Перший розділ");
    await dialog.locator("#projects-section-submit").click();
    const dissolve = dialog.getByRole("button", { name: "Розпустити секцію «Перший розділ»" });
    await dissolve.waitFor();
    await close.click();
    await directSection.waitFor();
    const savedLayout = await layout();
    assert.deepEqual(savedLayout.sections.map(({ title, projectIds }) => ({ title, projectIds })),
      [{ title: "Перший розділ", projectIds: [] }]);
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-projects");
    await directSection.waitFor();
    assert.deepEqual(await layout(), savedLayout);
    await page.click("#projects-manage-sections");
    await dissolve.click();
    await dissolve.waitFor({ state: "detached" });
    await close.click();
    assert.deepEqual(errors, []);
    console.log("project overview direct section creation scenario passed");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
