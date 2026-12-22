const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    await page.openFullTaskEditor();
    await page.fill("#task-title", "Тест опису");
    await page.click("#task-description-edit");
    await page.locator("#task-description").fill("Скасований новий опис");
    await page.click("#description-edit-back");
    await page.click("#description-save-no");
    assert.equal(await page.locator("#task-description").evaluate(element => element.value), "");
    assert.equal(await page.locator("#task-title").inputValue(), "Тест опису");
    assert.equal(await page.locator("#task-title").isVisible(), true);

    await page.click("#task-description-edit");
    await page.locator(".description-edit-mode").waitFor();
    assert.equal(await page.locator(".description-edit-snapshot .task-title-row").isVisible(), true);
    assert.equal(await page.locator(".description-edit-mode .task-editor-header").isVisible(), true);
    assert.equal(await page.locator(".description-edit-snapshot").getAttribute("aria-hidden"), "true");
    await page.waitForFunction(() => getComputedStyle(document.querySelector("#task-form .detail-fields .rich-toolbar")).opacity === "1");
    await page.locator("#task-description").fill("Перший опис");
    await page.click("#description-edit-save");
    await page.locator("#task-editor").waitFor({ state: "hidden" });
    await page.locator("#task-list .task-open").first().click();
    assert.equal(await page.locator("#task-description").innerText(), "Перший опис");
    assert.ok(await page.locator("#task-description").evaluate(element => element.clientHeight < 60));

    const title = page.locator("#task-title");
    const draft = "Незбережена назва завдання ".repeat(6).trim();
    for (const closeWithEscape of [false, true]) {
      await title.fill(draft);
      await page.click("#task-description-edit");
      await title.fill("Скасована назва");
      await page.locator("#task-description").fill("Скасований опис");
      if (closeWithEscape) {
        await page.locator("#task-description").press("Escape");
      } else {
        await page.click("#description-edit-back");
      }
      await page.locator("#description-save-no").waitFor();
      const measurements = await page.evaluate(async selector => {
        const originalResize = resizeTaskTitle;
        const measurements = [];
        resizeTaskTitle = () => {
          const modal = els.editor.classList.contains("description-edit-mode");
          const snapshot = Boolean(els.editor.querySelector(".description-edit-snapshot"));
          originalResize();
          measurements.push({ modal, snapshot, height: els.input.style.height });
        };
        try {
          document.querySelector(selector).click();
          await new Promise(requestAnimationFrame);
          return measurements;
        } finally {
          resizeTaskTitle = originalResize;
        }
      }, "#description-save-no");
      const visibleTitle = await title.evaluate(element => {
        const box = element.getBoundingClientRect();
        return element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
          document.elementFromPoint(box.left + 8, box.top + 8) === element;
      });
      assert.equal(visibleTitle, true, "Назва доступна й не перекрита");
      assert.equal(await title.inputValue(), draft);
      assert.equal(await page.locator("#task-description").innerText(), "Перший опис");
      assert.deepEqual(measurements.map(({ modal, snapshot }) => ({ modal, snapshot })), [
        { modal: false, snapshot: false }
      ], JSON.stringify(measurements));
      await title.press("Control+End");
      await title.press("!");
      assert.equal(await title.inputValue(), draft + "!");
      await title.fill("Тест опису");
    }

    await page.click("#task-description-edit");
    await page.locator("#task-description").fill("Другий опис");
    await page.locator("#task-description").press("Escape");
    await page.locator("#description-save-confirm:not([hidden])").waitFor();
    await page.click("#description-save-yes");
    await page.locator(".description-edit-mode").waitFor({ state: "hidden" });
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#task-list .task-open").first().click();
    assert.equal(await page.locator("#task-description").innerText(), "Другий опис");
    const storedDescription = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("dims-tasks-db");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const value = await new Promise((resolve, reject) => {
        const request = db.transaction("tasks").objectStore("tasks").getAll();
        request.onsuccess = () => resolve(request.result.find(task => task.title === "Тест опису")?.description);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return value;
    });
    assert.equal(storedDescription, "Другий опис");

    const longDescription = Array.from({ length: 30 }, (_, index) => `Рядок ${index + 1}`).join("\n");
    await page.click("#task-description-edit");
    await page.locator("#task-description").fill(longDescription);
    await page.locator("#task-description").evaluate(element => { element.scrollTop = element.scrollHeight; });
    await page.click("#description-edit-save");
    await page.locator(".description-edit-mode").waitFor({ state: "hidden" });
    const preview = await page.locator("#task-description").evaluate(element => ({
      height: element.clientHeight, fullHeight: element.scrollHeight, scrollTop: element.scrollTop,
      value: element.value
    }));
    assert.equal(preview.fullHeight, preview.height);
    assert.equal(preview.scrollTop, 0);
    assert.equal(preview.value, longDescription);
    await page.evaluate(() => {
      window.__copiedDescription = null;
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        writeText: async text => { window.__copiedDescription = text; }
      } });
    });
    const toggle = page.locator("#task-description-toggle");
    const description = page.locator("#task-description");
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    await description.getByText("Рядок 3", { exact: true }).click();
    assert.equal(await page.locator(".description-edit-mode").count(), 0);
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await description.waitFor({ state: "hidden" });
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    await description.getByText("Рядок 30", { exact: true }).waitFor();
    await toggle.click();
    await page.click("#task-actions-trigger");
    await page.click("#task-copy-description");
    await page.waitForFunction(value => window.__copiedDescription === value, longDescription);
    await page.click("#task-actions-trigger");
    await page.getByRole("menuitem", { name: "Копіювати опис із назвою" }).click();
    await page.waitForFunction(value => window.__copiedDescription === value, `Тест опису

${longDescription}`);

    await page.click("#task-description-edit");
    await page.click("#task-title");
    await page.waitForFunction(() => getComputedStyle(document.querySelector("#task-form .detail-fields .rich-toolbar")).opacity === "0");
    await page.click("#task-description");
    await page.locator("#task-description").fill("- ");
    await page.locator("#task-description").press("Space");
    await page.locator("#task-description ul li").waitFor();
    await page.keyboard.type("Пункт");
    await page.click("#description-edit-save");
    await page.locator(".description-edit-mode").waitFor({ state: "hidden" });
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#task-list .task-open").first().click();
    await page.locator("#task-description ul li").getByText("Пункт").waitFor();

    for (const next of ["reopen", "switch"]) {
      await page.click("#task-description-edit");
      await page.locator("#task-description").fill("Скасована зміна");
      const staleMeasurements = await page.evaluate(async next => {
        const originalResize = resizeTaskTitle;
        let measurements = 0;
        resizeTaskTitle = () => { measurements++; originalResize(); };
        try {
          document.querySelector("#description-edit-back").click();
          document.querySelector("#description-save-no").click();
          const beforeNextModalFrame = new Promise(requestAnimationFrame);
          if (next === "reopen") {
            document.querySelector("#task-description-edit").click();
          } else {
            const task = tasks.find(task => task.id === els.editor.dataset.taskId);
            openTaskDetails({ ...task, id: crypto.randomUUID(), title: "Інше завдання" });
          }
          measurements = 0;
          await beforeNextModalFrame;
          return measurements;
        } finally {
          resizeTaskTitle = originalResize;
        }
      }, next);
      assert.equal(staleMeasurements, 0);
      if (next === "reopen") {
        await page.locator(".description-edit-mode").waitFor();
        await page.locator("#task-description ul li").getByText("Пункт").waitFor();
        await page.click("#description-edit-back");
      } else {
        assert.equal(await title.inputValue(), "Інше завдання");
        assert.equal(await title.isVisible(), true);
      }
    }
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#main-menu-open");
    await page.click("#settings-open");
    const preference = page.locator("#task-description-expanded-toggle");
    assert.equal(await preference.isChecked(), true);
    await preference.uncheck();
    await waitInPage(page, async () => (await appDb.get("settings", "workflow"))?.taskDescriptionExpanded === false);
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("#task-list .task-open").first().click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await description.waitFor({ state: "hidden" });
    await toggle.press("Enter");
    await description.getByText("Пункт").waitFor();
    assert.equal(await page.evaluate(() => settingsDb.taskDescriptionExpanded()), false);

    assert.deepEqual(errors, []);
    console.log("description modal: pass");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
