const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const model = vm.createContext({ crypto, INBOX_LIST_ID: "inbox" });
vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js/model.js"), "utf8"), model);

test("the end follows start and duration, including midnight", () => {
  assert.equal(model.intervalMinutes("14:00", "15:30"), 90);
  assert.equal(model.intervalMinutes("23:50", "00:10"), 20);
  assert.equal(model.intervalMinutes("14:00", "14:00"), null);
  assert.equal(model.scheduledEnd("14:00", 45).time, "14:45");
  assert.equal(model.scheduledEnd("16:00", 45).time, "16:45");
  assert.equal(model.scheduledEnd("23:50", 20).offset, " +1 дн.");
  assert.equal(model.scheduledEnd("", 45), null);
  assert.equal(model.scheduledEnd("16:00", null), null);
});

test("editing the end time retains the day of a multi-day interval", () => {
  assert.equal(model.intervalMinutes("09:00", "10:15", 1500), 1515);
  assert.equal(model.intervalMinutes("09:00", "08:45", 1500), 1425);
  assert.equal(model.intervalMinutes("23:50", "00:15", 1450), 1465);
  assert.equal(model.intervalMinutes("23:50", "00:10", 15), 20);
  assert.equal(model.intervalMinutes("09:00", "", 1500), null);
});

test("only active members count after completion, undo and moves", () => {
  const tasks = new Map([30, 80, null, 60].map((durationMinutes, id) =>
    [id, model.createTask({ durationMinutes, status: id === 3 ? "completed" : "active" })]));
  const total = (...ids) => model.formatDuration(model.groupDuration(ids, tasks));
  assert.equal(total(0, 1, 2, 3), "1 год 50 хв");
  tasks.get(0).status = "completed";
  assert.equal(total(0, 1, 2, 3), "1 год 20 хв");
  tasks.get(0).status = "active";
  assert.equal(total(1, 2, 3), "1 год 20 хв");
  assert.equal(total(0), "30 хв");
  assert.equal(total(2, 3), "");
  assert.equal(model.duplicateTask(tasks.get(0), { listId: "inbox" }).durationMinutes, 30);
});

test("recurring occurrences keep the interval while moving the date", () => {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js/recurrence.js"), "utf8"), model);
  const dueDate = "2026-07-06";
  const recurrence = model.parseRecurrencePhrase("щодня", dueDate).recurrence;
  const task = model.createTask({ dueDate, dueTime: "14:00", durationMinutes: 90, recurrence });
  const next = model.recurringSuccessor(task, dueDate, dueDate + "T15:30:00Z", [task], false);
  assert.equal(next.dueDate, "2026-07-07");
  assert.equal(next.durationMinutes, 90);
  assert.equal(model.scheduledEnd(next.dueTime, next.durationMinutes).time, "15:30");
});

test("group estimates allow three minute marks before starting and keep day overflow", () => {
  for (const [i, start] of [40, 40, 40, 45, 45, 45].entries()) {
    assert.equal(model.groupFinishMinutes(new Date(2026, 0, 1, 12, 35 + i, 59), 17), 720 + start + 17);
  }
  assert.equal(model.groupFinishMinutes(new Date(2026, 0, 1, 23, 59), 20), 1465);
  assert.equal(model.groupFinishMinutes(new Date(2026, 0, 1), 20), 25);
  assert.equal(model.groupFinishMinutes(new Date(), 0), null);
});
