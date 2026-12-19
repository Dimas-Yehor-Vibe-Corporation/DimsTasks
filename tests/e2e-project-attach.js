"use strict";

const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({ executablePath: null });
  try {
    await page.evaluate(async () => {
      const rows = [
        createTask({ title: "Купити папір", description: "А4", listId: INBOX_LIST_ID }),
        createTask({ title: "Купити олівці", listId: INBOX_LIST_ID }),
        createTask({ title: "Інше завдання ".repeat(12), listId: INBOX_LIST_ID }),
        createTask({ title: "Надзвичайно".repeat(90), listId: INBOX_LIST_ID }),
        createTask({ title: "Готове", status: "completed", completedAt: new Date().toISOString() })
      ];
      await taskDb.putMany(rows);
      tasks = rows;
      renderCurrentTasks();
    });
    await page.click("#nav-projects");
    await page.click("#project-add");
    await page.fill("#project-create-title", "Тестовий проєкт");
    await page.click("#project-create-form button[type=submit]");
    await page.holdProjectSectionAdd();
    const layout = await page.locator("#project-attach-results").evaluate(list => {
      const rows = [...list.querySelectorAll(".project-attach-row")];
      const rectangles = rows.map(row => {
        const box = row.getBoundingClientRect();
        const title = row.querySelector("span").getBoundingClientRect();
        const checkbox = row.querySelector("input").getBoundingClientRect();
        return {
          top: box.top, bottom: box.bottom, height: box.height,
          titleContained: title.top >= box.top && title.bottom < box.bottom && title.right <= box.right,
          checkboxCentered: Math.abs((checkbox.top + checkbox.bottom - box.top - box.bottom) / 2) <= 1
        };
      });
      const save = document.querySelector("#project-attach-save");
      const before = save.getBoundingClientRect().top;
      list.scrollTop = list.scrollHeight;
      return {
        rectangles,
        scrollable: list.scrollTop > 0,
        noHorizontalOverflow: list.scrollWidth === list.clientWidth,
        buttonFixed: before === save.getBoundingClientRect().top && save.getBoundingClientRect().bottom <= innerHeight
      };
    });
    assert.equal(layout.rectangles.length, 4);
    assert.ok(layout.rectangles.every(row => row.titleContained && row.checkboxCentered));
    assert.ok(layout.rectangles.every((row, i, rows) => !i || row.top >= rows[i - 1].bottom - 0.5));
    const heights = layout.rectangles.map(row => row.height).sort((a, b) => a - b);
    assert.ok(heights[2] > heights[1] && heights[3] > heights[2]);
    assert.ok(layout.scrollable && layout.noHorizontalOverflow && layout.buttonFixed);
    await page.fill("#project-attach-search", "купити");
    assert.equal(await page.locator("#project-attach-results input").count(), 2);
    await page.locator("#project-attach-results input").first().check();
    await page.click("#project-attach-close");
    assert.equal(await page.locator("#project-task-list .task-text").count(), 0);
    await page.holdProjectSectionAdd();
    await page.fill("#project-attach-search", "купити");
    await page.locator("#project-attach-results input").first().check();
    await page.locator("#project-attach-results input").last().check();
    await page.click("#project-attach-save");
    await page.waitForFunction(() => projectSteps(activeProjectId).length === 2);
    assert.deepEqual(await page.evaluate(() => projectSteps(activeProjectId).map(task => task.projectPosition)), [0, 1]);
    assert.equal(await page.locator("#project-task-list .task-text").count(), 2);
    await page.addProjectStep("Новий крок");
    await page.waitForFunction(() => projectSteps(activeProjectId).length === 3);
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-projects");
    await page.click("#active-projects .project-card");
    assert.equal(await page.locator("#project-task-list .task-text").count(), 3);
    await page.holdProjectSectionAdd();
    assert.equal(await page.locator("#project-attach-results input").count(), 2);
    assert.deepEqual(errors, []);
    console.log("project attach passed: search, cancel, multi-select, save, reload, new step");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
