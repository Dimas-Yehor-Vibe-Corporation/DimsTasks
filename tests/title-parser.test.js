const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = vm.createContext({ crypto: { randomUUID: () => "id" }, INBOX_LIST_ID: "inbox" });
for (const file of ["model.js", "title-commands.js", "title-parser.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js", file), "utf8"), context);
}
const parse = (title, date = "2026-12-21", time = "10:00") => JSON.parse(JSON.stringify(context.parseTitleDate(title, date, time)));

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

test("original spans include date and time with relevant prepositions and preserve offsets", () => {
  const title = "📝 Зустріч (У П’ЯТНИЦЮ), о 14:00";
  const result = parse(title);
  const text = "У П’ЯТНИЦЮ";
  const start = title.indexOf(text);
  assert.deepEqual(result, { status: "matched", date: "2026-12-25", time: "14:00",
    spans: [{ start, end: start + text.length, text, date: "2026-12-25" },
      { start: title.indexOf("о 14:00"), end: title.indexOf("о 14:00") + 7, text: "о 14:00", date: "2026-12-25", time: "14:00" }] });
  assert.equal(parse("завтра о 14:00").spans[0].text, "завтра о 14:00");
  assert.equal(parse("3 січня 14:00").spans[0].text, "3 січня 14:00");
  assert.equal(parse("на 3 січня").spans[0].text, "на 3 січня");
  assert.equal(parse("‘завтра’").spans[0].text, "завтра");
  assert.equal(parse("İ завтра").spans[0].start, 2);
  assert.equal(title, "📝 Зустріч (У П’ЯТНИЦЮ), о 14:00");
});

test("the last distinct date wins and equivalent dates retain every span", () => {
  const title = "завтра або в середу";
  const result = parse(title);
  assert.equal(result.status, "matched");
  assert.equal(result.date, "2026-12-23");
  assert.deepEqual(result.spans.map(span => title.slice(span.start, span.end)), ["завтра", "в середу"]);
  const equivalent = parse("завтра, у вівторок");
  assert.equal(equivalent.status, "matched");
  assert.equal(equivalent.spans.length, 2);
  const adjacentDates = parse("3 січня 4 лютого");
  assert.equal(adjacentDates.date, "2027-02-04");
  assert.deepEqual(adjacentDates.spans.map(span => span.text), ["3 січня", "4 лютого"]);
});

test("unsupported, recurring, partial and incomplete expressions are ignored", () => {
  for (const title of ["кожного понеділка", "кожну п’ятницю", "щопонеділка",
    "наступного понеділка", "кожного другого понеділка", "кожного понеділка і середу", "через дві неділі", "позавтра", "пн123", "передзавтра", "через", "через три",
    "березня", "через місяців", "через 999999999999999999 днів", "", "через три з половиною дні"]) {
    assert.deepEqual(parse(title), { status: "none", date: null, time: null, spans: [] }, title);
  }
  assert.throws(() => parse("завтра", "2025-02-29"), /valid local reference date/);
});

test("date and time expressions stay together, including Ukrainian dictated hours", () => {
  for (const [text, date, time] of [
    ["в середу 12:00", "2026-12-23", "12:00"],
    ["завтра о дев'ятій", "2026-12-22", "09:00"],
    ["через 10 днів о 12:00", "2026-12-31", "12:00"],
    ["25 грудня о 18:00", "2026-12-25", "18:00"],
    ["о дев’ятій годині тридцять хвилин завтра", "2026-12-22", "09:30"],
    ["завтра об одинадцятій вечора", "2026-12-22", "23:00"],
    ["завтра о дев'ять нуль п'ять", "2026-12-22", "09:05"],
    ["25 грудня о двадцять два", "2026-12-25", "22:00"],
    ["вівторок о 15:00", "2026-12-22", "15:00"],
    ["25 грудня 2027 року о 18:00", "2027-12-25", "18:00"]
  ]) {
    const result = parse(`Завдання ${text}!`);
    assert.equal(result.date, date, text);
    assert.equal(result.time, time, text);
    assert.deepEqual(result.spans, [{ start: 9, end: 9 + text.length, text, date, time }]);
  }
});

test("time alone rolls over to the next day only when the time is no longer ahead", () => {
  for (const [text, date, time] of [
    ["12:00", "2026-12-21", "12:00"], ["9:05", "2026-12-22", "09:05"],
    ["о десятій", "2026-12-22", "10:00"], ["сьогодні о 09:00", "2026-12-21", "09:00"],
    ["о двадцять третій п'ятдесят дев'ять", "2026-12-21", "23:59"]
  ]) {
    assert.equal(parse(text).date, date, text);
    assert.equal(parse(text).time, time, text);
  }
  assert.equal(parse("00:00", "2026-12-31", "23:59").date, "2027-01-01");
});

test("the last paired expression or time wins", () => {
  for (const [text, date, time] of [
    ["завтра о 09:00, в середу о 15:00", "2026-12-23", "15:00"],
    ["о 09:00 або о 12:00", "2026-12-21", "12:00"],
    ["завтра о 09:00 або о 12:00", "2026-12-22", "12:00"],
    ["завтра о 09:00 або в середу", "2026-12-23", null]
  ]) {
    assert.equal(parse(text).date, date, text);
    assert.equal(parse(text).time, time, text);
  }
});

test("invalid clocks, ordinary numbers and unsupported dates are not partial times", () => {
  for (const text of ["Купити 12 яблук", "24:00", "09:60", "12:00:30", "123:00", "о 99", "31 квітня о 12:00", "кожного понеділка о 12:00"]) {
    assert.equal(parse(text).status, "none", text);
  }
  assert.equal(parse("25 грудня 2026").time, null);
  assert.equal(parse("о 9 грудня").date, "2027-12-09");
});

test("time-only recognition preserves the assigned date", () => {
  for (const date of ["2026-12-22", "2026-12-25", "2026-12-30"]) {
    for (const time of ["о 09:00", "о 15:00"]) {
      const result = context.parseTitleDate(time, "2026-12-21", "10:00", [], date);
      assert.equal(result.date, date);
    }
  }
  assert.equal(context.parseTitleDate("завтра о 09:00", "2026-12-21", "10:00", [], "2026-12-30").date, "2026-12-22");
});

test("separated date and time are recognized in either order", () => {
  for (const title of ["о 15:00 купити хліб завтра", "купити хліб завтра о 15:00"]) {
    const result = parse(title);
    assert.equal(result.date, "2026-12-22");
    assert.equal(result.time, "15:00");
    assert.equal(result.spans.length, title.startsWith("о") ? 2 : 1);
    assert.ok(result.spans.every(span => span.date === result.date));
  }
});

test("ordinary ratios, scores and quantities are not clocks", () => {
  for (const title of ["масштаб 1:10", "рахунок 2:30", "о 5 яблук"]) {
    assert.equal(parse(title).status, "none", title);
  }
  for (const title of ["1:10", "о 1:10", "завтра 1:10", "о 5", "о 5 ранку"]) {
    assert.equal(parse(title).status, "matched", title);
  }
});

test("twelve in the morning is not midnight", () => {
  assert.equal(parse("о 12 ранку").time, "12:00");
  assert.equal(parse("о 12 ночі").time, "00:00");
});

test("relative durations recognize both prepositions, numbers, dictated forms and full spans", () => {
  for (const preposition of ["за", "через"]) {
    for (const [phrase, time] of [
      ["1 год", "11:00"], ["8 год", "18:00"], ["1 годину", "11:00"], ["8 годин", "18:00"],
      ["15 хв", "10:15"], ["15 хвилин", "10:15"], ["одну годину", "11:00"],
      ["п’ятнадцять хвилин", "10:15"], ["дві години", "12:00"], ["сорок пʼять хвилин", "10:45"],
      ["1 годину 30 хвилин", "11:30"], ["1 год 30 хв", "11:30"],
      ["1 год. 30 хв.", "11:30"], ["1 год. 30 хвилин", "11:30"],
      ["годину 30 хвилин", "11:30"], ["годину і тридцять хвилин", "11:30"],
      ["1 год.", "11:00"], ["15 хв.", "10:15"],
      ["одну годину тридцять хвилин", "11:30"], ["дві години і п’ять хвилин", "12:05"],
      ["годину", "11:00"], ["пів години", "10:30"], ["півтори години", "11:30"]
    ]) {
      const text = `${preposition} ${phrase}`;
      const result = parse(`📝 Дія ${text}!`);
      const date = "2026-12-21";
      assert.deepEqual(result, { status: "matched", date, time, spans: [{ start: 7, end: 7 + text.length, text, date, time }] });
    }
  }
});

test("relative durations roll over midnight, month and year and use the actual reference date", () => {
  for (const [phrase, date, time, expectedDate, expectedTime] of [
    ["за 15 хв", "2026-12-21", "23:50", "2026-12-22", "00:05"],
    ["через одну годину тридцять хвилин", "2024-02-29", "23:15", "2024-03-01", "00:45"],
    ["за півтори години", "2026-12-31", "23:00", "2027-01-01", "00:30"],
    ["через 48 годин", "2026-12-31", "10:00", "2027-01-02", "10:00"]
  ]) {
    const result = context.parseTitleDate(phrase, date, time, [], "2027-06-01");
    assert.equal(result.date, expectedDate, phrase);
    assert.equal(result.time, expectedTime, phrase);
  }
});

test("incomplete and unrelated quantities do not become relative durations", () => {
  for (const phrase of ["за 1", "через 15", "за 15 яблук", "1 годину", "через 1.5 год", "через -1 годину",
    "через 1 годинник", "за 15 хвилинка", "за 1 год 30", "через 999999999999999999 годин", "через пів", "через хвилин"]) {
    assert.deepEqual(parse(phrase), { status: "none", date: null, time: null, spans: [] }, phrase);
  }
});

test("unfinished combined durations stay unrecognized before trailing punctuation", () => {
  for (const preposition of ["за", "через"]) {
    for (const phrase of ["1 год 30!", "1 год. 30?", "годину 30", "годину і тридцять…", "1 год 30.",
      "1 год і", "годину й?", "півтори години та", "1 год 30 х", "1 год 30 хви",
      "годину і тридцять хвил", "1 год. 30 хвили…"]) {
      assert.deepEqual(parse(`Дія ${preposition} ${phrase}`), { status: "none", date: null, time: null, spans: [] }, phrase);
    }
  }
  assert.equal(parse("Дія через 1 год 30 яблук").time, "11:00");
  assert.equal(parse("Дія через 1 год і купити хліб").time, "11:00");
  assert.equal(parse("Дія за 1 год 30 хв").time, "11:30");
  assert.equal(parse("Дія через годину і тридцять хвилин").time, "11:30");
});

test("relative durations participate in conflict resolution and dismissal as one span", () => {
  const title = "Дія через 1 год 30 хв або завтра о 15:00";
  const result = parse(title);
  assert.equal(result.date, "2026-12-22");
  assert.equal(result.time, "15:00");
  assert.equal(result.spans[0].text, "через 1 год 30 хв");
  const dismissed = context.parseTitleDate(title, "2026-12-21", "10:00", [result.spans[0]]);
  assert.equal(dismissed.spans.length, 1);
  assert.equal(dismissed.spans[0].text, "завтра о 15:00");
  assert.equal(parse("завтра о 15:00 або через 1 год 30 хв").time, "11:30");
  assert.equal(parse("через 1 год або за 15 хв").time, "10:15");
});
