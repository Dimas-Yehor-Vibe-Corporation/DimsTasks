const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    const dates = await page.evaluate(async () => {
      const dates = [localDateValue(), nextLocalDate()];
      for (const [index, date] of dates.entries()) {
        const tasks = ["a", "b", "c"].map(id => createTask({ id: id + index, title: id + index, dueDate: date }));
        await taskDb.putMany(tasks);
        await settingsDb.saveTodayLayout({ date, groups: [
          { id: "blue", color: "#3A7BD5", title: null, collapsed: false, taskIds: ["a" + index, "b" + index] },
          { id: "orange", color: "#E05A3A", title: null, collapsed: true, taskIds: ["c" + index] }
        ], items: [{ type: "group", id: "blue" }, { type: "group", id: "orange" }] }, date);
      }
      await refresh();
      return dates;
    });
    await page.click("#nav-today");
    const before = await page.evaluate(() => taskDb.all());
    for (const [index, date] of dates.entries()) {
      if (index) await page.click("#day-switch");
      const list = page.locator("#task-list");
      const card = id => list.locator(`.swipe-row[data-id="${id}"] .task-card`);
      const orange = list.locator('.today-group[data-group-id="orange"]');
      const drag = async (id, selected, target, offset) => {
        await page.evaluate(ids => { selectedTaskIds = new Set(ids); renderCurrentTasks(); }, selected);
        const source = await card(id).boundingBox();
        const x = source.x + source.width / 2;
        const y = source.y + source.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 12);
        await page.locator(".drag-preview").waitFor();
        const destination = await target.boundingBox();
        await page.mouse.move(x, destination.y + offset);
        await page.mouse.up();
      };
      await card("a" + index).waitFor();
      if (!index && process.env.DIMSTASKS_MOTION !== "reduce") {
        const blue = list.locator('[data-group-id="blue"]');
        const heading = group => group.locator(".today-group-heading");
        await orange.locator(".today-group-toggle").click();
        await page.evaluate(() => { selectedTaskIds = new Set(["a0"]); renderCurrentTasks(); });
        const source = await card("a0").boundingBox();
        const x = source.x + source.width / 2;
        const y = source.y + source.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, y + 12);
        await page.locator(".drag-preview").waitFor();
        await page.evaluate(() => {
          window.reorderFrames = [];
          const animate = Element.prototype.animate;
          Element.prototype.animate = function (frames, options) {
            if (this.matches('[data-id="b0"],[data-id="c0"]')) {
              reorderFrames.push({ id: this.dataset.id, frames, options });
            }
            return animate.call(this, frames, options);
          };
        });
        for (const group of [orange, blue, orange]) {
          const box = await heading(group).boundingBox();
          await page.mouse.move(x, box.y + 8);
          assert.equal(await group.evaluate(el => el.classList.contains("drag-over")), true);
        }
        const slot = await orange.locator(".drag-placeholder").boundingBox();
        await page.mouse.move(1, slot.y + slot.height / 2);
        assert.equal(await orange.evaluate(el => el.classList.contains("drag-over")), false);
        await page.mouse.up();
        await page.waitForFunction(async date =>
          (await settingsDb.todayLayout(date)).items.some(item => item.type === "task" && item.id === "a0"), date);
        const frames = await page.evaluate(() => reorderFrames);
        assert.ok(frames.filter(frame => frame.id === "b0").length >= 3, JSON.stringify(frames));
        assert.ok(frames.filter(frame => frame.id === "c0").length >= 3, JSON.stringify(frames));
        assert.ok(frames.every(({ options }) => options.duration === 240 && options.easing === "cubic-bezier(.2,.8,.2,1)"), JSON.stringify(frames));
        await page.evaluate(async date => {
          await settingsDb.saveTodayLayout({ date, groups: [
            { id: "blue", color: "#3A7BD5", title: null, collapsed: false, taskIds: ["a0", "b0"] },
            { id: "orange", color: "#E05A3A", title: null, collapsed: true, taskIds: ["c0"] }
          ], items: [{ type: "group", id: "blue" }, { type: "group", id: "orange" }] }, date);
          await refresh();
        }, date);
      }
      await drag("a" + index, ["a" + index, "b" + index], orange.locator(".today-group-heading"), 8);
      await page.waitForFunction(async ({ date, index }) => {
        const plan = await settingsDb.todayLayout(date);
        return plan.groups.length === 1 && plan.groups[0].taskIds.join(",") === `c${index},a${index},b${index}`;
      }, { date, index });
      await list.locator('[data-group-id="blue"]').waitFor({ state: "hidden" });
      assert.equal(await orange.locator(".today-group-toggle").getAttribute("aria-expanded"), "false");
      await orange.locator(".today-group-toggle").click();
      await card("a" + index).waitFor();
      await drag("a" + index, ["a" + index], list, 2);
      await page.waitForFunction(async ({ date, index }) =>
        (await settingsDb.todayLayout(date)).items[0]?.id === "a" + index, { date, index });
    }
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-today");
    assert.equal(await page.locator('#task-list > [data-id="a0"]').count(), 1);
    await page.click("#day-switch");
    await page.locator('#task-list > [data-id="a1"]').waitFor();
    assert.deepEqual(await page.evaluate(() => taskDb.all()), before);
    assert.deepEqual(errors, []);
    console.log("day group task drag: Today and Tomorrow, collapsed destination, ungroup and reload");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
