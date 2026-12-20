const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = vm.createContext({ crypto: { randomUUID: () => "id" }, INBOX_LIST_ID: "inbox" });
for (const file of ["model.js", "title-parser.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js", file), "utf8"), context);
}
const parse = (title, date = "2026-12-21") => JSON.parse(JSON.stringify(context.parseTitleDate(title, date)));

test("relative day words and strictly future weekday forms", () => {
  for (const [title, date] of [
    ["СЬОГОДНІ", "2026-12-21"], ["завтра", "2026-12-22"], ["післязавтра", "2026-12-23"],
    ["понеділок", "2026-12-28"], ["у понеділок", "2026-12-28"],
    ["вівторка", "2026-12-22"], ["середу", "2026-12-23"],
    ["ЧТ", "2026-12-24"], ["п’ятницю", "2026-12-25"], ["сб", "2026-12-26"], ["нд", "2026-12-27"]
  ]) assert.equal(parse(title).date, date, title);
});

test("absolute dates respect explicit years and find next valid yearless occurrence", () => {
  for (const [title, reference, expected] of [
    ["21 грудня", "2026-12-21", "2026-12-21"],
    ["20 грудня", "2026-12-21", "2027-12-20"],
    ["1 січня", "2026-12-21", "2027-01-01"],
    ["29 лютого", "2025-03-01", "2028-02-29"],
    ["29 лютого", "2096-03-01", "2104-02-29"],
    ["29 лютого 2024 року", "2026-12-21", "2024-02-29"],
    ["31 квітня", "2026-12-21", null],
    ["29 лютого 2025", "2026-12-21", null],
    ["0 березня", "2026-12-21", null],
    ["1 березня 26", "2026-12-21", null],
    ["1 березня 2026abc", "2026-12-21", null],
    ["1 березня 2026.5", "2026-12-21", null],
    ["-1 березня", "2026-12-21", null],
    ["1.5 березня", "2026-12-21", null]
  ]) assert.equal(parse(title, reference).date, expected, title);
});

test("relative quantities and local calendar boundaries", () => {
  for (const [title, reference, expected] of [
    ["через три дні", "2026-12-30", "2027-01-02"],
    ["через тиждень", "2026-12-30", "2027-01-06"],
    ["через два місяці", "2026-12-31", "2027-02-28"],
    ["через 61 день", "2026-12-31", "2027-03-02"],
    ["через місяць", "2024-01-31", "2024-02-29"],
    ["через рік", "2024-02-29", "2025-02-28"],
    ["через 4 роки", "2024-02-29", "2028-02-29"],
    ["через пʼять днів", "2026-12-21", "2026-12-26"],
    ["через 0 днів", "2026-12-21", "2026-12-21"]
  ]) assert.equal(parse(title, reference).date, expected, title);
});

test("original spans include relevant prepositions and exclude punctuation and times", () => {
  const title = "📝 Зустріч (У П’ЯТНИЦЮ), о 14:00";
  const result = parse(title);
  const text = "У П’ЯТНИЦЮ";
  const start = title.indexOf(text);
  assert.deepEqual(result, { status: "matched", date: "2026-12-25",
    spans: [{ start, end: start + text.length, text, date: "2026-12-25" }] });
  assert.equal(parse("завтра о 14:00").spans[0].text, "завтра");
  assert.equal(parse("3 січня 14:00").spans[0].text, "3 січня");
  assert.equal(parse("на 3 січня").spans[0].text, "на 3 січня");
  assert.equal(parse("‘завтра’").spans[0].text, "завтра");
  assert.equal(parse("İ завтра").spans[0].start, 2);
  assert.equal(title, "📝 Зустріч (У П’ЯТНИЦЮ), о 14:00");
});

test("distinct dates are ambiguous and equivalent dates retain every span", () => {
  const title = "завтра або в середу";
  const result = parse(title);
  assert.equal(result.status, "ambiguous");
  assert.equal(result.date, null);
  assert.deepEqual(result.spans.map(span => title.slice(span.start, span.end)), ["завтра", "в середу"]);
  const equivalent = parse("завтра, у вівторок");
  assert.equal(equivalent.status, "matched");
  assert.equal(equivalent.spans.length, 2);
  const adjacentDates = parse("3 січня 4 лютого");
  assert.equal(adjacentDates.status, "ambiguous");
  assert.deepEqual(adjacentDates.spans.map(span => span.text), ["3 січня", "4 лютого"]);
});

test("unsupported, recurring, partial and incomplete expressions are ignored", () => {
  for (const title of ["кожного понеділка", "кожну п’ятницю", "щопонеділка",
    "наступного понеділка", "кожного другого понеділка", "кожного понеділка і середу", "через дві неділі", "позавтра", "пн123", "передзавтра", "через", "через три",
    "березня", "через місяців", "через 999999999999999999 днів", "", "через три з половиною дні"]) {
    assert.deepEqual(parse(title), { status: "none", date: null, spans: [] }, title);
  }
  assert.throws(() => parse("завтра", "2025-02-29"), /valid local reference date/);
});
