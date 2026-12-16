const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { openTestApp } = require("./e2e-helper");

async function scenario(run) {
  const { browser, page, errors } = await openTestApp({ executablePath: process.env.DIMSTASKS_CHROMIUM_PATH || chromium.executablePath() });
  try {
    const initial = new Date(2026, 5, 15, 12, 0);
    await page.clock.setFixedTime(initial);
    await page.reload({ waitUntil: "networkidle" });
    await page.evaluate(async () => {
      await listDb.put(createList({ id: "work", title: "Робота", position: 1 }));
      await taskDb.put(createTask({ id: "swipe", title: "Завдання для свайпу" }));
      await taskDb.put(createTask({ id: "due", listId: "work", title: "Завдання зі строком",
        dueDate: localDateValue(), dueTime: "12:01" }));
      await settingsDb.setReturnOverdueToInbox(true);
    });
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-inbox");
    const row = page.locator('#task-list [data-id="swipe"]');
    const original = await row.elementHandle();
    const box = await row.locator(".task-open").boundingBox();
    const point = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
    const touch = await page.context().newCDPSession(page);
    const send = (type, touchPoints = []) => touch.send("Input.dispatchTouchEvent", { type, touchPoints });
    const tick = async minute => {
      await page.clock.setFixedTime(new Date(2026, 5, 15, 12, minute));
      await page.evaluate(() => refreshDateDependentUI());
    };
    await run({ page, row, original, point, send, tick });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

(async () => {
  await scenario(async ({ page, original, point, send, tick }) => {
    await page.evaluate(() => {
      const edit = taskDb.edit;
      taskDb.edit = (...args) => new Promise(resolve => {
        window.releaseSwipeSave = () => resolve(edit(...args));
      });
    });
    await send("touchStart", [point]);
    await tick(1);
    assert.equal(await original.evaluate(row => row.isConnected), true, "minute refresh detached the pressed row before swipe recognition");
    await send("touchMove", [{ ...point, x: point.x + 105 }]);
    await send("touchEnd");
    await page.waitForFunction(() => typeof window.releaseSwipeSave === "function");
    await tick(2);
    assert.equal(await original.evaluate(row => row.isConnected), true, "minute refresh detached the row while the swipe action was saving");
    await page.evaluate(() => { window.releaseSwipeSave(); });
    await page.getByText("Додано до «Сьогодні»", { exact: true }).waitFor();
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-today");
    await page.locator('#task-list [data-id="swipe"]').getByText("Завдання для свайпу").waitFor();
    assert.equal(await page.evaluate(async () => (await taskDb.all()).find(task => task.id === "swipe").addedToTodayDate), "2026-06-15");
  });

  await scenario(async ({ page, row, original, point, send, tick }) => {
    await page.evaluate(() => {
      const render = renderCurrentTasks;
      window.renderCount = 0;
      renderCurrentTasks = () => {
        window.renderCount++;
        return render();
      };
    });
    await send("touchStart", [point]);
    await send("touchMove", [{ ...point, x: point.x + 105 }]);
    await tick(2);
    await tick(3);
    assert.equal(await original.evaluate(row => row.isConnected), true, "overdue processing detached the swiped row");
    const due = page.locator('#task-list [data-id="due"]');
    assert.equal(await due.count(), 0);
    assert.equal(await page.evaluate(async () => (await taskDb.all()).find(task => task.id === "due").listId), "system-list-inbox");
    await send("touchCancel");
    await due.getByText("Завдання зі строком").waitFor();
    assert.equal(await due.locator(".task-date").getAttribute("data-date-tone"), "overdue");
    assert.equal(await original.evaluate(row => row.isConnected), false, "the deferred refresh must replace the row after cancellation");
    assert.equal(await page.evaluate(async () => Boolean((await taskDb.all()).find(task => task.id === "swipe").addedToTodayDate)), false);
    await row.waitFor();
    assert.equal(await page.evaluate(() => window.renderCount), 1, "pending minute refreshes must coalesce");
    await page.clock.setFixedTime(new Date(2026, 5, 16, 0, 0));
    await page.evaluate(() => refreshDateDependentUI());
    await page.locator("#day-change-confirm").waitFor();
  });

  console.log("minute swipe e2e passed: pre-threshold refresh, swipe persistence, overdue refresh, cancellation, rollover prompt");
})().catch(error => { console.error(error); process.exitCode = 1; });
