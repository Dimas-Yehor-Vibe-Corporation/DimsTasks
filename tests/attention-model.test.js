const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const context = vm.createContext({ crypto: { randomUUID: () => "generated" }, INBOX_LIST_ID: "inbox" });
for (const file of ["model.js", "attention-model.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js", file), "utf8"), context);
const { createAttentionRecord, attentionCandidates, dueAttention, suppressAttention, resumeAttention, clearResolvedAttention, recordSuccessfulBackup,
  attentionAdvance, validAttentionRecord, createTask, createProject, createList } = context;
const at = (year, month, day, hour = 12) => new Date(year, month - 1, day, hour).getTime();
const iso = time => new Date(time).toISOString();
const now = at(2026, 8, 31);
const record = createAttentionRecord(now);
const old = at(2026, 1, 1);
const task = (id, values = {}) => createTask({ id, title: id, createdAt: iso(old), ...values });
const project = (id, values = {}) => createProject({ id, title: id, ...values });
const list = (id, archived = false) => createList({ id, title: id, isListArchived: archived });
const data = (tasks = [], projects = []) => ({ tasks, projects, lists: [list("work"), list("archive", true)] });
const ids = records => Array.from(records, record => record.id);

test("defaults keep four independent stale intervals and a three-day backup interval", () => {
  assert.equal(record.preferences.active.age, 30);
  assert.equal(record.preferences.active.repeat, 3);
  assert.equal(record.preferences.archived.age, 6);
  assert.equal(record.preferences.archived.repeat, 1);
  assert.equal(record.preferences.backup.repeat, 3);
  assert.equal(validAttentionRecord(record), true);
  assert.equal(validAttentionRecord({ ...record, preferences: { ...record.preferences, active: { enabled: true, age: 0, repeat: 3 } } }), false);
});

test("stale candidates are unfinished, oldest first and use meaningful last edit or creation", () => {
  const records = [task("new-edit", { lastEditedAt: iso(at(2026, 8, 30)) }), task("oldest", { createdAt: iso(at(2025, 1, 1)) }),
    task("old", { updatedAt: iso(now) }), task("boundary", { createdAt: iso(at(2026, 8, 1)) }),
    task("too-new", { createdAt: iso(at(2026, 8, 2)) }), task("future-day", { dueDate: "2026-09-01" }),
    task("future-time", { dueDate: "2026-08-31", dueTime: "13:00" }), task("past-time", { dueDate: "2026-08-31", dueTime: "11:00" }),
    task("complete", { status: "completed" }), task("legacy-archived", { status: "archived", createdAt: iso(at(2026, 2, 1)) }), task("archive", { listId: "archive", createdAt: iso(at(2026, 2, 28)) }),
    task("archive-new", { listId: "archive", createdAt: iso(at(2026, 3, 1)) })];
  const candidates = attentionCandidates(data(records), record, now);
  assert.deepEqual(ids(candidates.active), ["oldest", "old", "past-time", "legacy-archived", "boundary"]);
  assert.deepEqual(ids(candidates.archived), ["archive"]);
  assert.equal(attentionAdvance(at(2026, 1, 31), 1, true), at(2026, 2, 28));
});

test("only the current and explicitly visible steps are reviewed and empty active projects need attention", () => {
  const projects = [project("empty"), project("with-step"), project("finished", { status: "completed" }), project("done-steps")];
  const records = [task("first", { projectId: "with-step", projectPosition: 0 }), task("hidden", { projectId: "with-step", projectPosition: 1 }),
    task("visible", { projectId: "with-step", projectPosition: 2, showOutsideProject: true }), task("completed", { projectId: "done-steps", status: "completed" })];
  const candidates = attentionCandidates(data(records, projects), record, now);
  assert.deepEqual(ids(candidates.active), ["first", "visible"]);
  assert.deepEqual(ids(candidates.projects), ["empty", "done-steps"]);
});

test("review and snooze suppress only the selected category or target, repeat at intervals and reset on resolution", () => {
  const records = [task("one"), task("two"), task("archived", { listId: "archive" })];
  const projects = [project("empty"), project("other")];
  const candidates = attentionCandidates(data(records, projects), record, now);
  let saved = suppressAttention(record, "active", ["one"], now);
  saved = suppressAttention(saved, "projects", ["empty"], now);
  saved = suppressAttention(saved, "archived", [null], now, 1);
  assert.deepEqual(ids(dueAttention(candidates, saved, now).active), ["two"]);
  assert.deepEqual(ids(dueAttention(candidates, saved, now).projects), ["other"]);
  assert.deepEqual(ids(dueAttention(candidates, saved, now).archived), []);
  assert.deepEqual(ids(dueAttention(candidates, saved, at(2026, 9, 1)).archived), ["archived"]);
  assert.deepEqual(ids(dueAttention(candidates, saved, at(2026, 9, 3)).active), ["one", "two"]);
  saved = clearResolvedAttention(saved, attentionCandidates(data(records, projects.map(p => p.id === "empty" ? { ...p, status: "completed" } : p)), saved, now));
  assert.deepEqual(ids(dueAttention(candidates, saved, now).projects), ["empty", "other"]);
  const disabled = { ...saved, preferences: { ...saved.preferences, active: { ...saved.preferences.active, enabled: false } } };
  assert.deepEqual(ids(dueAttention(candidates, disabled, now).active), []);
  assert.equal(validAttentionRecord(saved), true);
});

test("Resuming one postponed project preserves other project and category suppressions", () => {
  const candidates = attentionCandidates(data([], [project("first"), project("second")]), record, now);
  let saved = suppressAttention(record, "projects", ["first"], now);
  saved = suppressAttention(saved, "projects", ["second"], now, 1);
  saved = suppressAttention(saved, "backup", [null], now, 1);
  saved = resumeAttention(saved, "projects", "first");
  assert.deepEqual(ids(dueAttention(candidates, saved, now).projects), ["first"]);
  saved = suppressAttention(saved, "projects", [null], now, 1);
  assert.deepEqual(ids(dueAttention(candidates, saved, now).projects), []);
  saved = resumeAttention(saved, "projects");
  assert.deepEqual(ids(dueAttention(candidates, saved, now).projects), ["first"]);
  assert.deepEqual(ids(saved.suppressed), ["second", null]);
  assert.equal(validAttentionRecord(saved), true);
});

test("backup first due after three days, only successful backup resets the interval", () => {
  const candidatesAt = (time, state) => attentionCandidates(data(), state, time);
  assert.equal(candidatesAt(at(2026, 9, 2), record).backup, false);
  assert.equal(candidatesAt(at(2026, 9, 3), record).backup, true);
  const snoozed = suppressAttention(record, "backup", [null], at(2026, 9, 3), 1);
  assert.equal(dueAttention(candidatesAt(at(2026, 9, 3), snoozed), snoozed, at(2026, 9, 3)).backup, false);
  const saved = recordSuccessfulBackup(snoozed, at(2026, 9, 3));
  assert.equal(saved.lastBackupAt, iso(at(2026, 9, 3)));
  assert.equal(candidatesAt(at(2026, 9, 5), saved).backup, false);
  assert.equal(candidatesAt(at(2026, 9, 6), saved).backup, true);
  assert.equal(saved.suppressed.length, 0);
  assert.equal(recordSuccessfulBackup(saved, now), saved);
});
