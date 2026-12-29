const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js/recurrence.js"), "utf8"), context);
const start = "2026-07-06";
function rule(phrase) { return context.parseRecurrencePhrase(phrase, start)?.recurrence; }

test("recurrence markers are distinct from single dates and ordinary words", () => {
  for (const phrase of ["щопонеділка", "кожного понеділка"]) assert.equal(rule(phrase).days[0], 1);
  for (const phrase of ["щодня", "кожного дня"]) assert.equal(rule(phrase).unit, "day");
  assert.equal(rule("кожні 7 днів").interval, 7);
  assert.equal(rule("кожного 10-го числа").anchor, "2026-07-10");
  for (const phrase of ["у понеділок", "для кожного учня", "щодняшній"]) assert.equal(rule(phrase), undefined);
});

test("calendar and completion intervals diverge when the task is late", () => {
  const fixed = rule("кожні 7 днів");
  assert.equal(context.nextRecurrenceDate(fixed, start, "2026-07-22"), "2026-07-27");
  assert.equal(context.nextRecurrenceDate({ ...fixed, mode: "completion" }, start, "2026-07-22"), "2026-07-29");
});

test("a phrase without a weekday counts from the deadline", () => {
  const monthly = context.recurrenceFromDeadline(rule("щомісяця"), "2026-07-15");
  assert.equal(monthly.anchor, "2026-07-15");
  assert.equal(context.nextRecurrenceDate(monthly, "2026-07-15", start), "2026-08-15");
  assert.equal(context.recurrenceFromDeadline(rule("щомісяця"), "").anchor, start);
  assert.equal(context.recurrenceFromDeadline(rule("щосереди"), "2026-07-15").anchor, "2026-07-08");
  assert.equal(context.recurrenceFromDeadline(rule("кожного 10 числа"), "2026-07-10").monthDay, 10);
});

test("counts, inclusive limits, weekdays and short months", () => {
  const daily = rule("щодня, усього 1 раз");
  assert.equal(context.nextRecurrenceDate(daily, start, start), null);
  assert.equal(context.nextRecurrenceDate(daily, start, start, true), "2026-07-07");
  assert.equal(context.nextRecurrenceDate({ ...daily, remaining: null, until: "2026-07-07" }, start, start), "2026-07-07");
  const monthly = { ...rule("щомісяця"), anchor: "2026-01-31" };
  assert.equal(context.nextRecurrenceDate(monthly, monthly.anchor, monthly.anchor), "2026-02-28");
  assert.equal(context.nextRecurrenceDate(monthly, "2026-02-28", "2026-02-28"), "2026-03-31");
  assert.equal(context.nextRecurrenceDate({ ...rule("щопонеділка"), days: [1, 3] }, start, start), "2026-07-08");
});

test("monthly phrases preserve the requested day when the first month is short", () => {
  const monthly = context.parseRecurrencePhrase("кожного 31-го числа", "2026-02-01").recurrence;
  assert.equal(monthly.anchor, "2026-02-28");
  assert.equal(monthly.monthDay, 31);
  assert.equal(context.nextRecurrenceDate(monthly, monthly.anchor, monthly.anchor), "2026-03-31");
  assert.equal(context.nextRecurrenceDate(monthly, "2026-03-31", "2026-03-31"), "2026-04-30");
  assert.equal(context.nextRecurrenceDate(monthly, "2026-04-30", "2026-04-30"), "2026-05-31");
  assert.equal(context.validRecurrence({ ...monthly, monthDay: 32 }), false);
});

test("recurrence expressions classify mixed and uppercase words correctly", () => {
  assert.equal(rule("ЩОПОНЕДІЛКА").days[0], 1);
  assert.equal(rule("ЩОПОНЕДІЛКА").unit, "week");
  assert.equal(rule("Кожні 2 Тижні").unit, "week");
  assert.equal(rule("ЩОМІСЯЦЯ").unit, "month");
  assert.equal(rule("ЩОДНЯ ВІД ДАТИ ВИКОНАННЯ").mode, "completion");
});
