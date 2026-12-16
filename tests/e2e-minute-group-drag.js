const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({ browserName: process.env.DIMSTASKS_BROWSER,
    fixedTime: new Date(2026, 5, 15, 12, 0) });
  try {
    await page.evaluate(async () => {
      const date = localDateValue();
      await taskDb.putMany(["a", "b", "c", "d"].map((id, position) => createTask({ id, title: id, dueDate: date, position })));
      await settingsDb.saveTodayLayout({ date, groups: [
        { id: "blue", color: "#3A7BD5", title: null, collapsed: true, taskIds: ["a", "b"] },
        { id: "orange", color: "#E05A3A", title: null, collapsed: true, taskIds: ["d"] }
      ], items: [{ type: "group", id: "blue" }, { type: "task", id: "c" }, { type: "group", id: "orange" }] }, date);
      await refresh();
    });
    const openToday = async () => {
      await page.reload({ waitUntil: "networkidle" });
      await page.click("#nav-today");
      // The list is drawn again after the saved layout has loaded.
      await page.waitForFunction(() => todayLayout?.groups.length === 2 && document.querySelector('[data-group-id="orange"]'));
    };
    const group = id => page.locator(`#task-list .today-group[data-group-id="${id}"]`);
    const order = () => page.locator("#task-list > *").evaluateAll(rows => rows.map(row => row.dataset.groupId || row.dataset.id));
    const savedOrder = () => page.evaluate(async () =>
      (await appDb.get("settings", dayPlanId(localDateValue()))).items.map(item => item.id));
    let minute = 0;
    const changeMinute = async () => {
      minute += 1;
      await page.clock.setFixedTime(new Date(2026, 5, 15, 12, minute));
      await page.evaluate(() => refreshDateDependentUI());
    };
    const press = async id => {
      const box = await group(id).locator(".today-group-toggle").boundingBox();
      const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.move(point.x, point.y);
      await page.mouse.down();
      await page.waitForFunction(id => selectedTodayGroupIds.has(id), id);
      return point;
    };
    const countRenders = () => page.evaluate(() => {
      const render = renderCurrentTasks;
      window.renders = 0;
      renderCurrentTasks = () => { window.renders += 1; return render(); };
    });

    await openToday();
    const start = await press("blue");
    await page.mouse.move(start.x, start.y + 15, { steps: 3 });
    await page.locator("#task-list .drag-placeholder").waitFor();
    await countRenders();
    await changeMinute();
    assert.equal(await page.locator("#task-list .drag-placeholder").count(), 1, "the minute change must not redraw a list being dragged");
    const last = await group("orange").boundingBox();
    await page.mouse.move(start.x, last.y + last.height - 2, { steps: 5 });
    await page.mouse.up();
    await page.waitForFunction(() => window.renders === 2);
    assert.deepEqual(await savedOrder(), ["c", "orange", "blue"]);
    assert.deepEqual(await order(), ["c", "orange", "blue"]);

    // Pressing without dragging also delays the redraw, and releasing runs it.
    await openToday();
    assert.deepEqual(await order(), ["c", "orange", "blue"]);
    await press("orange");
    await countRenders();
    await changeMinute();
    assert.equal(await page.evaluate(() => window.renders), 0);
    await page.mouse.up();
    await page.waitForFunction(() => window.renders === 1);

    // With nothing pressed the list is redrawn at once.
    await changeMinute();
    assert.equal(await page.evaluate(() => window.renders), 2);
    assert.deepEqual(errors, []);
    console.log("minute group drag passed: drag, press, idle refresh, reload");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
