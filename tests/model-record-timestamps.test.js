const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = vm.createContext({ crypto: { randomUUID: () => "id" }, INBOX_LIST_ID: "inbox" });
const model = vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js/model.js"), "utf8")
  + "\n({ createTask, createList, createProject, stampMeaningfulEdit, relativeTaskEditTime })", context);
const { createTask, createList, createProject, stampMeaningfulEdit, relativeTaskEditTime } = model;
const first = "2026-12-19T11:00:00.000Z";
const later = "2026-12-19T14:00:00.000Z";

test("task edits are recorded separately from position and completion", () => {
  const task = createTask({ title: "Стара", createdAt: first, updatedAt: first });
  assert.equal(task.lastEditedAt, null);
  const reordered = stampMeaningfulEdit(task, { ...task, position: 3, updatedAt: later });
  assert.equal(reordered.lastEditedAt, null);
  const edited = stampMeaningfulEdit(task, { ...task, title: "Нова", updatedAt: later });
  assert.equal(edited.lastEditedAt, later);
  assert.equal(edited.createdAt, first);
  const completed = stampMeaningfulEdit(edited, { ...edited, status: "completed", completedAt: later });
  assert.equal(completed.completedAt, later);
  assert.equal(stampMeaningfulEdit(completed, { ...completed, status: "active" }).completedAt, null);
  assert.equal(createTask({ status: "completed" }).completedAt, null);
});
test("list and project position changes preserve last edit, but titles change it", () => {
  for (const create of [createList, createProject]) {
    const record = create({ title: "Назва", lastEditedAt: first });
    assert.equal(stampMeaningfulEdit(record, { ...record, position: 4, updatedAt: later }).lastEditedAt, first);
    assert.equal(stampMeaningfulEdit(record, { ...record, title: "Інша", updatedAt: later }).lastEditedAt, later);
  }
});
test("relative time uses Ukrainian plural forms", () => {
  const start = Date.parse(first);
  assert.equal(relativeTaskEditTime(first, start + 2000), "щойно");
  assert.equal(relativeTaskEditTime(first, start + 3600000), "1 годину тому");
  assert.equal(relativeTaskEditTime(first, start + 10800000), "3 години тому");
  assert.equal(relativeTaskEditTime(first, start + 18000000), "5 годин тому");
});
