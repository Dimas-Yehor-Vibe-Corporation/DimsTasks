const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

async function checkEstimateControls() {
  const { browser, page, errors } = await openTestApp({ fixedTime: new Date(2026, 4, 1, 12, 38) });
  page.setDefaultTimeout(5000);
  try {
    await page.evaluate(async () => {
      for (const date of [localDateValue(), nextLocalDate()]) {
        const members = [30, null, null].map((durationMinutes, position) =>
          createTask({ title: "Task " + position, position, durationMinutes, dueDate: date }));
        await taskDb.putMany(members);
        await settingsDb.saveTodayLayout({ date, groups: [{ id: "blue", color: "#3A7BD5",
          taskIds: members.map(item => item.id), collapsed: true }], items: [{ type: "group", id: "blue" }] }, date);
      }
      await refresh();
    });
    const select = () => page.evaluate(() => selectTodayGroup("blue"));
    const clock = page.locator("#estimate-group");
    const total = page.locator("#task-list .today-group-duration");
    const expectTime = text => total.filter({ hasText: text }).waitFor();
    await page.click("#nav-today");
    await expectTime("30 хв");
    await select();
    await clock.click();
    await page.click(".group-estimate .primary");
    await page.locator(".group-estimate input").first().fill("21");
    await page.click(".group-estimate header button");
    await clock.click();
    await page.click(".group-estimate form > button:last-child");
    await expectTime("13:15");
    await select();
    await clock.click();
    await page.click(".group-estimate .primary");
    assert.equal(await page.locator(".group-estimate input").count(), 2);
    await page.locator(".group-estimate input").first().fill("12");
    await page.locator(".group-estimate section").last().locator("button").last().click();
    await page.click(".group-estimate .primary");
    await expectTime("13:32");
    await page.clock.setFixedTime(new Date(2026, 4, 1, 13, 0));
    await page.reload();
    await page.click("#nav-today");
    await expectTime("13:32");
    assert.equal(await total.locator("small").isVisible(), false);
    await page.click(".today-group-toggle");
    await total.locator("small").waitFor();
    assert.equal(await total.locator("small").textContent(), "(47 хв)");
    await page.locator(".swipe-row").filter({ hasText: "Task 0" }).locator(".toggle").first().click();
    await expectTime("13:22");
    await page.click("#toast-action");
    await expectTime("13:32");
    await select();
    await clock.click({ delay: 700 });
    await total.locator("svg").waitFor({ state: "detached" });
    await expectTime("47 хв");
    await page.click("#day-switch");
    await expectTime("30 хв");
    await select();
    assert.equal(await clock.isVisible(), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}

async function checkCrossDayCompletion() {
  const { browser, page, errors } = await openTestApp({ fixedTime: new Date(2026, 4, 1, 12, 38) });
  page.setDefaultTimeout(5000);
  try {
    const [sharedId, remainingId] = await page.evaluate(async () => {
      const date = localDateValue();
      const tomorrow = nextLocalDate();
      const shared = createTask({ title: "Shared task", dueDate: tomorrow, addedToTodayDate: date, durationMinutes: 30 });
      const remaining = createTask({ title: "Remaining task", dueDate: date, durationMinutes: 20 });
      await taskDb.putMany([shared, remaining]);
      for (const [day, taskIds] of [[date, [shared.id, remaining.id]], [tomorrow, [shared.id]]]) {
        const group = { id: "blue", color: "#3A7BD5", taskIds, collapsed: false };
        if (day === date) group.finishMinutes = 13 * 60 + 20;
        await settingsDb.saveTodayLayout({ date: day, groups: [group], items: [{ type: "group", id: "blue" }] }, day);
      }
      await refresh();
      return [shared.id, remaining.id];
    });
    const storedGroups = () => page.evaluate(async () => ({
      today: (await settingsDb.todayLayout(localDateValue())).groups[0],
      tomorrow: (await settingsDb.todayLayout(nextLocalDate())).groups[0]
    }));
    const total = page.locator("#task-list .today-group-duration");
    await page.click("#nav-today");
    await total.filter({ hasText: "13:20" }).waitFor();
    await page.click("#day-switch");
    await page.locator(".swipe-row").filter({ hasText: "Shared task" }).locator(".toggle").first().click();
    await page.locator("#toast-action").waitFor();
    const completed = await storedGroups();
    assert.equal(completed.today.finishMinutes, 13 * 60 + 5);
    assert.deepEqual(completed.today.taskIds, [remainingId]);
    assert.equal(completed.tomorrow, undefined);
    await page.click("#day-switch");
    await total.filter({ hasText: "13:05" }).waitFor();
    await page.click("#toast-action");
    await total.filter({ hasText: "13:20" }).waitFor();
    const restored = await storedGroups();
    assert.equal(restored.today.finishMinutes, 13 * 60 + 20);
    assert.deepEqual(restored.today.taskIds, [sharedId, remainingId]);
    assert.deepEqual(restored.tomorrow.taskIds, [sharedId]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}

async function checkCurrentStoredDurations() {
  const { browser, page, errors } = await openTestApp({ fixedTime: new Date(2026, 4, 1, 12, 38) });
  page.setDefaultTimeout(5000);
  try {
    await page.evaluate(async () => {
      const date = localDateValue();
      const member = createTask({ title: "Changed in storage", dueDate: date, durationMinutes: 15 });
      await taskDb.put(member);
      await settingsDb.saveTodayLayout({ date, groups: [{ id: "blue", color: "#3A7BD5",
        taskIds: [member.id], collapsed: true }], items: [{ type: "group", id: "blue" }] }, date);
      await refresh();
    });
    await page.click("#nav-today");
    const total = page.locator("#task-list .today-group-duration");
    await total.filter({ hasText: "15 хв" }).waitFor();
    await page.evaluate(async () => {
      const [member] = await taskDb.all();
      await taskDb.put({ ...member, durationMinutes: 40, updatedAt: new Date(Date.now() + 1).toISOString() });
      selectTodayGroup("blue");
    });
    assert.match(await total.textContent(), /15 хв/);
    await page.click("#estimate-group");
    await waitInPage(page, async () => (await settingsDb.todayLayout(localDateValue())).groups[0].finishMinutes != null);
    assert.equal(await page.evaluate(async () => (await settingsDb.todayLayout(localDateValue())).groups[0].finishMinutes), 13 * 60 + 25);
    await total.filter({ hasText: "13:25" }).waitFor();
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}

(async () => {
  await checkEstimateControls();
  await checkCrossDayCompletion();
  await checkCurrentStoredDurations();
})();
