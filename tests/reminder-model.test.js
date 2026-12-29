const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

let nextId = 0;
const context = vm.createContext({ crypto: { randomUUID: () => `id-${++nextId}` }, INBOX_LIST_ID: "inbox" });
for (const file of ["model.js", "reminder-model.js", "title-commands.js", "title-parser.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js", file), "utf8"), context);
}
const plain = value => JSON.parse(JSON.stringify(value));
const at = value => new Date(`${value}:00`).getTime();
const DEFAULT = "10:00";
const absolute = (value, fields = {}) => context.createTask({ title: "Task", ...fields, reminder: context.createReminder({ kind: "at", at: value }) });
const beforeDue = (offsetMinutes, dueDate, dueTime, fields = {}) =>
  context.createTask({ title: "Task", dueDate, dueTime, ...fields, reminder: context.createReminder({ kind: "before-due", offsetMinutes }) });
const due = (records, now) => Array.from(context.dueReminderTasks(records, at(now), DEFAULT), task => task.id);

test("a task has no reminder by default", () => {
  assert.equal(context.createTask({ title: "Task" }).reminder, null);
  assert.equal(context.hasActiveReminder(context.createTask({}), DEFAULT), false);
});

test("an absolute reminder ignores the deadline and its changes", () => {
  const task = absolute("2026-12-24T15:30", { dueDate: "2026-12-30" });
  assert.equal(context.reminderMoment(task, DEFAULT), at("2026-12-24T15:30"));
  assert.equal(context.reminderMoment({ ...task, dueDate: null }, DEFAULT), at("2026-12-24T15:30"));
});

test("a relative reminder follows the deadline and the default time of a date-only deadline", () => {
  const moment = (task, time = DEFAULT) => context.localDateTimeValue(new Date(context.reminderMoment(task, time)));
  assert.equal(moment(beforeDue(15, "2026-12-25", "18:00")), "2026-12-25T17:45");
  assert.equal(moment(beforeDue(60, "2026-12-25", null)), "2026-12-25T09:00");
  assert.equal(moment(beforeDue(60, "2026-12-25", null), "08:30"), "2026-12-25T07:30");
  assert.equal(moment(beforeDue(1440, "2026-01-01", null)), "2025-12-31T10:00");
  assert.equal(moment({ ...beforeDue(1440, "2026-12-25", null), dueDate: "2026-12-28", dueTime: "12:00" }), "2026-12-27T12:00");
  assert.equal(context.reminderMoment(beforeDue(60, null, null), DEFAULT), null);
});

test("the queue holds unpresented due reminders, the oldest first", () => {
  const first = absolute("2026-12-23T09:00");
  const second = absolute("2026-12-24T09:00");
  const later = absolute("2026-12-24T12:00");
  const completed = absolute("2026-12-23T08:00", { status: "completed" });
  const records = [later, second, completed, first];
  assert.deepEqual(due(records, "2026-12-24T10:00"), [first.id, second.id]);
  assert.equal(context.nextReminderMoment(records, at("2026-12-24T10:00"), DEFAULT), at("2026-12-24T12:00"));
  first.reminder = context.presentedReminder(first, at("2026-12-24T10:00"), DEFAULT);
  assert.deepEqual(due(records, "2026-12-24T10:00"), [second.id]);
  assert.deepEqual(due(records, "2026-12-26T10:00"), [second.id, later.id]);
});

test("a snoozed reminder waits, fires again and stays in today's section only on that day", () => {
  const task = absolute("2026-12-24T09:00");
  task.reminder = context.presentedReminder(task, at("2026-12-24T09:00"), DEFAULT);
  task.reminder = context.snoozedReminder(task, 240, at("2026-12-24T09:05"), DEFAULT);
  assert.equal(context.reminderMoment(task, DEFAULT), at("2026-12-24T13:05"));
  assert.deepEqual(due([task], "2026-12-24T13:04"), []);
  assert.deepEqual(due([task], "2026-12-24T13:05"), [task.id]);
  assert.equal(context.todayReminderTasks([task], at("2026-12-24T09:10"), DEFAULT).length, 1);
  task.reminder = context.presentedReminder(task, at("2026-12-24T13:05"), DEFAULT);
  assert.equal(context.reminderMoment(task, DEFAULT), at("2026-12-24T13:05"));
  assert.equal(context.todayReminderTasks([task], at("2026-12-24T23:59"), DEFAULT).length, 1);
  assert.equal(context.todayReminderTasks([task], at("2026-12-25T00:00"), DEFAULT).length, 0);
  assert.equal(context.groupReminderTasks([task], at("2026-12-25T00:00"), DEFAULT).past.length, 1);
});

test("stopping ends delivery, leaves the section and keeps the reminder in the past group", () => {
  const task = beforeDue(60, "2026-12-24", "12:00");
  task.reminder = context.stoppedReminder(context.presentedReminder(task, at("2026-12-24T11:00"), DEFAULT));
  const moved = { ...task, dueDate: "2026-12-30" };
  for (const record of [task, moved]) {
    assert.deepEqual(due([record], "2026-12-31T11:30"), []);
    assert.equal(context.todayReminderTasks([record], at("2026-12-24T11:30"), DEFAULT).length, 0);
    assert.equal(context.groupReminderTasks([record], at("2026-12-24T11:30"), DEFAULT).past.length, 1);
  }
});

test("moving the deadline arms a shown relative reminder again", () => {
  const task = beforeDue(60, "2026-12-24", "12:00");
  task.reminder = context.presentedReminder(task, at("2026-12-24T11:00"), DEFAULT);
  assert.deepEqual(due([task], "2026-12-24T12:00"), []);
  const moved = { ...task, dueTime: "15:00" };
  assert.equal(context.isReminderPending(moved, DEFAULT), true);
  assert.deepEqual(due([moved], "2026-12-24T14:00"), [task.id]);
});

test("a new default time does not repeat a shown reminder unless its new time is ahead", () => {
  const task = beforeDue(60, "2026-12-24", null);
  task.reminder = context.presentedReminder(task, at("2026-12-24T09:00"), DEFAULT);
  const now = at("2026-12-24T11:00");
  const earlier = { ...task, reminder: context.rebasedReminder(task, DEFAULT, "08:00", now) };
  assert.equal(context.isReminderPending(earlier, "08:00"), false);
  const later = { ...task, reminder: context.rebasedReminder(task, DEFAULT, "18:00", now) };
  assert.equal(context.isReminderPending(later, "18:00"), true);
});

test("reminders are grouped into past, today and later", () => {
  const records = ["2026-12-23T10:00", "2026-12-24T08:00", "2026-12-24T18:00", "2026-12-25T00:00"].map(value => absolute(value));
  const groups = context.groupReminderTasks(records, at("2026-12-24T12:00"), DEFAULT);
  assert.deepEqual(plain(Object.values(groups).map(group => group.map(task => task.id))),
    [[records[1].id, records[0].id], [records[2].id], [records[3].id]]);
});

test("reminder records are validated", () => {
  const valid = absolute("2026-12-24T09:00").reminder;
  const delivery = { base: "2026-12-24T09:00", presented: true, triggeredOn: "2026-12-24", snoozedUntil: null };
  for (const value of [undefined, null, valid, beforeDue(15, null).reminder, { ...valid, delivery }]) {
    assert.equal(context.validReminder(value), true, JSON.stringify(value));
  }
  for (const value of [[], "x", { ...valid, at: "2026-02-30T09:00" }, { ...valid, kind: "daily" }, { ...valid, stopped: 1 },
    { ...beforeDue(15, null).reminder, offsetMinutes: 0 }, { ...valid, delivery: { ...delivery, triggeredOn: "24.12" } },
    { ...valid, delivery: { ...delivery, snoozedUntil: "soon" } }]) {
    assert.equal(context.validReminder(value), false, JSON.stringify(value));
  }
});

const phrases = title => plain(context.parseTitleReminders(title, "2026-12-24", "10:00", DEFAULT));

test("reminder phrases with a date or time", () => {
  for (const [title, value] of [
    ["Нагадай о 15:30", "2026-12-24T15:30"], ["нагадай о 9", "2026-12-25T09:00"],
    ["Нагадай через 20 хвилин", "2026-12-24T10:20"], ["Нагадай завтра о 9", "2026-12-25T09:00"],
    ["Нагадай у п’ятницю о 18:00", "2026-12-25T18:00"], ["Купити хліб, нагадай завтра", "2026-12-25T10:00"],
    ["Нагадай о 9 купити хліб", "2026-12-25T09:00"], ["Нагадай мені 15:30 зустріч 5 травня", "2027-05-05T15:30"],
    ["Нагадай о 9 вечора подзвонити", "2026-12-24T21:00"], ["нагадай через годину", "2026-12-24T11:00"],
    ["Звіт нагадай за годину", "2026-12-24T11:00"]
  ]) assert.deepEqual(phrases(title).map(span => span.reminder), [{ kind: "at", at: value }], title);
});

test("reminder phrases relative to the deadline", () => {
  for (const [phrase, offsetMinutes] of [
    ["за день", 1440], ["за годину", 60], ["за 15 хвилин", 15], ["за два дні", 2880], ["за тиждень", 10080],
    ["за пів години", 30], ["за півтори години", 90], ["за 1 годину 30 хвилин", 90], ["за двадцять п’ять хвилин", 25]
  ]) assert.deepEqual(phrases(`Звіт нагадай ${phrase} до терміну`).map(span => span.reminder), [{ kind: "before-due", offsetMinutes }], phrase);
});

test("ordinary text is not a reminder, unusable phrases carry none", () => {
  for (const title of ["Купити хліб завтра", "Нагадай купити хліб", "Нагадайло завтра",
    "Нагадати завтра Олені", "Звіт з нагадуванням о 15", "Завтра о 9 нагадай здати звіт", "Нагадай здати звіт. Завтра о 10"]) {
    assert.deepEqual(phrases(title), [], title);
  }
  for (const title of ["Нагадай сьогодні о 9", "Нагадай за 0 хвилин до терміну"]) {
    assert.deepEqual(phrases(title), [{ start: 0, end: title.length, text: title, reminder: null }], title);
  }
});

test("a reminder phrase leaves the deadline of the same title alone", () => {
  const title = "Зустріч завтра о 12:00, нагадай за годину до терміну";
  const [span] = phrases(title);
  const parsed = context.parseTitleDate(title, "2026-12-24", "10:00", [span]);
  assert.deepEqual([parsed.date, parsed.time], ["2026-12-25", "12:00"]);
  assert.equal(title.slice(0, span.start), "Зустріч завтра о 12:00");
  const only = "Звіт нагадай завтра о 9";
  assert.equal(context.parseTitleDate(only, "2026-12-24", "10:00", phrases(only)).date, null);
});

test("reminder dialog recognizes a complete phrase and keeps dotted dates", () => {
  const parse = phrase => plain(context.parseReminderInput(phrase, "2026-12-24", "10:00", DEFAULT, { date: "2026-12-30", time: "18:00" }));
  assert.deepEqual(parse("завтра о 14:00"), { kind: "at", at: "2026-12-25T14:00" });
  assert.deepEqual(parse("Нагадай 27.12 о 14:00."), { kind: "at", at: "2026-12-27T14:00" });
  assert.deepEqual(parse("за 2 години до терміну"), { kind: "before-due", offsetMinutes: 120 });
  assert.equal(parse("завтра невідомо"), null);
});

test("custom snooze accepts positive whole durations up to a year", () => {
  for (const [value, unit, expected] of [
    ["7", "minutes", 7], ["2", "hours", 120], ["8760", "hours", 525600],
    ["", "minutes", null], ["0", "minutes", null], ["-1", "hours", null],
    ["1.5", "hours", null], ["1e2", "minutes", null], ["8761", "hours", null],
    ["99999999999999999999", "minutes", null], ["7", "days", null]
  ]) assert.equal(context.customSnoozeMinutes(value, unit), expected);
  const now = at("2026-12-24T15:30");
  const task = absolute("2026-12-24T15:00");
  const reminder = context.snoozedReminder(task, context.customSnoozeMinutes("7", "minutes"), now, DEFAULT);
  assert.equal(reminder.delivery.snoozedUntil, new Date(now + 7 * 60000).toISOString());
});
