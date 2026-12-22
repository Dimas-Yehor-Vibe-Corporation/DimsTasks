const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    await page.evaluate(async () => {
      await projectDb.put(createProject({ title: "Активний проєкт" }));
      await projectDb.put(createProject({
        title: "Завершений проєкт",
        status: "completed",
        completedAt: new Date().toISOString()
      }));
    });
    await page.reload({ waitUntil: "networkidle" });

    const completed = page.locator("#completed-projects");
    const toggle = page.getByRole("switch", { name: "Показувати завершені проєкти" });
    async function openSettings() {
      await page.locator("#main-menu-open").click();
      await page.locator("#settings-open").click();
      await toggle.waitFor();
    }
    async function openProjects() {
      await page.locator("#settings-close").click();
      const menuClose = page.locator('#main-menu-open[aria-expanded="true"]');
      if (await menuClose.isVisible()) await menuClose.click();
      await page.locator("#nav-projects").click();
    }
    async function setVisibility(enabled) {
      await toggle.setChecked(enabled);
      await waitInPage(page, async enabled => {
        const control = document.querySelector("#show-completed-projects-toggle");
        return !control.disabled && await settingsDb.showCompletedProjects() === enabled;
      }, enabled);
    }

    await page.locator("#nav-projects").click();
    await page.locator("#active-projects").getByText("Активний проєкт").waitFor();
    assert.equal(await completed.isHidden(), true);
    await openSettings();
    assert.equal(await toggle.isChecked(), false);
    await setVisibility(true);
    await openProjects();
    await completed.locator("summary").click();
    await completed.getByText("Завершений проєкт", { exact: true }).waitFor();

    await page.reload({ waitUntil: "networkidle" });
    await openSettings();
    assert.equal(await toggle.isChecked(), true);
    await setVisibility(false);
    await openProjects();
    assert.equal(await completed.isHidden(), true);
    await page.locator("#active-projects").getByText("Активний проєкт").waitFor();
    assert.equal(await page.evaluate(async () => (await projectDb.all()).length), 2);
    assert.deepEqual(errors, []);
    console.log("completed project visibility passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
