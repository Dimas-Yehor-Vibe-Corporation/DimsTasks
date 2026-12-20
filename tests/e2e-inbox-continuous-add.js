const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  const inbox = page.locator("#nav-inbox");
  const add = page.locator("#add-task-btn");
  const modal = page.locator("#quick-task-backdrop");
  const title = page.locator("#quick-task-title");
  const description = page.locator("#quick-task-description");
  const toggle = page.locator("#inbox-continuous-add-toggle");
  const rows = page.locator("#task-list .task-text");

  async function setContinuous(enabled) {
    await page.click("#main-menu-open");
    await page.click("#settings-open");
    assert.equal(await toggle.isChecked(), !enabled);
    await toggle.setChecked(enabled);
    await page.waitForFunction(() => !document.querySelector("#inbox-continuous-add-toggle").disabled);
    await page.click("#settings-close");
    await page.click('#main-menu-open[aria-expanded="true"]');
  }

  try {
    await inbox.click();
    await setContinuous(true);
    await add.click();
    const dialog = modal.getByRole("dialog");
    for (const height of [390, 844]) {
      await page.setViewportSize({ width: 390, height });
      await page.waitForFunction(expected => {
        const box = document.querySelector("#quick-task-backdrop [role=dialog]").getBoundingClientRect();
        return Math.abs(box.top) < 1 && Math.abs(box.bottom - expected) < 1;
      }, height);
      assert.ok((await description.boundingBox()).height > 100);
      assert.deepEqual(await dialog.getByRole("button").allTextContents(), ["×", "Без дати", "Деталі", "Додати"]);
    }
    await page.click("#quick-task-cancel");
    await modal.waitFor({ state: "hidden" });
    const confirm = page.locator("#editor-save-confirm");
    assert.equal(await confirm.isVisible(), false);
    await add.click();
    await title.fill("Полити фікус");
    await description.fill("Увечері");
    await title.press("Enter");
    await page.waitForFunction(() => document.querySelector("#quick-task-title").value === "");
    assert.equal(await modal.isVisible(), true);
    assert.equal(await description.inputValue(), "");
    assert.equal(await title.evaluate(input => input === document.activeElement), true);

    await title.fill("Купити чай\nЗабрати посилку");
    await title.press("Enter");
    await page.locator("#task-batch-dialog [value=confirm]").click();
    await page.waitForFunction(() => document.querySelector("#quick-task-title").value === "");
    await title.fill("Незбережена чернетка");
    await page.click("#quick-task-cancel");
    await confirm.getByRole("button", { name: "Не зберігати" }).click();
    await modal.waitFor({ state: "hidden" });

    await add.click();
    await description.fill("Опис із підтвердження");
    await page.click("#quick-task-cancel");
    await confirm.getByRole("button", { name: "Зберегти", exact: true }).click();
    assert.equal(await modal.isVisible(), true);
    assert.equal(await description.inputValue(), "Опис із підтвердження");
    await title.fill("Збережено з підтвердження");
    await page.click("#quick-task-cancel");
    await confirm.getByRole("button", { name: "Зберегти", exact: true }).click();
    await modal.waitFor({ state: "hidden" });

    await page.reload();
    await inbox.click();
    const saved = await page.evaluate(() => taskDb.all());
    assert.equal(saved.length, 4);
    assert.equal(saved.find(task => task.title === "Збережено з підтвердження").description, "Опис із підтвердження");
    assert.equal(saved.find(task => task.title === "Полити фікус").description, "Увечері");
    assert.deepEqual(await rows.allTextContents(), ["Збережено з підтвердження", "Купити чай", "Забрати посилку", "Полити фікус"]);
    assert.equal(await page.evaluate(() => settingsDb.inboxContinuousAdd()), true);

    await page.click("#nav-today");
    await add.click();
    const editor = page.locator("#task-editor");
    await editor.waitFor();
    await page.fill("#task-title", "Завдання на сьогодні");
    await page.press("#task-title", "Enter");
    await editor.waitFor({ state: "hidden" });

    await inbox.click();
    await setContinuous(false);
    await add.click();
    await title.fill("Зателефонувати майстру");
    await title.press("Enter");
    await modal.waitFor({ state: "hidden" });
    await rows.filter({ hasText: "Зателефонувати майстру" }).waitFor();
    assert.deepEqual(errors, []);
    console.log("Inbox continuous creation passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
