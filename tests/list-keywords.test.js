const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

function fixture() {
  const context = vm.createContext({
    CustomEvent,
    lists: [{ id: "work", kind: "regular", title: "Робота" }],
    sections: [{ id: "calls", listId: "work", title: "Дзвінки" }],
    isListArchived: list => list.isListArchived,
    displayListTitle: list => list.title,
    rules: [
      { phrase: "офіс", listId: "work", sectionId: null },
      { phrase: "робочі дзвінки", listId: "work", sectionId: "calls" }
    ]
  });
  for (const file of ["recurrence", "reminder-model", "list-keywords", "title-date-field"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js/" + file + ".js"), "utf8"), context);
  }
  vm.runInContext("listKeywordSettings = { rules }", context);
  return context;
}

test("match whole Ukrainian words and literal phrases only", () => {
  const ctx = fixture();
  const find = line => ctx.matchListKeywords(line, [], []);
  assert.equal(find("до офісу преофіс офісний").length, 0);
  assert.equal(find("Звіт ОФІС!")[0].destination.sectionId, null);
  assert.equal(find("Передзвонити робочі дзвінки клієнту")[0].destination.sectionId, "calls");
  assert.equal(find("робочі нові дзвінки").length, 0);
  ctx.rules[0].phrase = "c++";
  assert.equal(find("Звіт c++")[0].text, "c++");
});

test("renames preserve placement, unavailable destinations leave the title intact", () => {
  const ctx = fixture();
  const find = () => ctx.matchListKeywords("робочі дзвінки", [], []);
  ctx.lists[0].title = "Проєкт";
  ctx.sections[0].title = "Команда";
  assert.equal(ctx.keywordLabel(find()[0].destination), "Проєкт · Команда");
  ctx.lists[0].isListArchived = true;
  assert.equal(find()[0].destination.sectionId, "calls");
  ctx.lists[0].isListArchived = false;
  ctx.sections[0].listId = "other";
  assert.equal(find().length, 0);
  ctx.sections.length = 0;
  assert.equal(find().length, 0);
  ctx.lists.length = 0;
  assert.equal(ctx.matchListKeywords("офіс", [], []).length, 0);
});

test("manual overrides follow the old occurrence and permit a new trigger", () => {
  const ctx = fixture();
  const original = "Звіт офіс";
  const next = "Новий Звіт офіс робочі дзвінки";
  const ignored = ctx.shiftDismissedTitleSpans(original, "Новий " + original, ctx.matchListKeywords(original, [], []));
  const spans = ctx.matchListKeywords(next, ignored, []);
  assert.equal(spans.length, 1);
  assert.equal(ctx.prepareTitleDateDrafts(next, spans)[0].title, "Новий Звіт офіс");
});

test("each line has independent placement and schedule", () => {
  const ctx = fixture();
  const text = "Звіт завтра офіс\nЛист\nПередзвонити робочі дзвінки клієнту";
  const spans = [{ start: 5, end: 11, date: "2026-08-10" }, ...ctx.matchListKeywords(text, [], [])];
  const [first, second, third] = ctx.prepareTitleDateDrafts(text, spans);
  assert.equal(first.title, "Звіт");
  assert.equal(first.date, "2026-08-10");
  assert.equal(first.destination.sectionId, null);
  assert.equal(second.destination, undefined);
  assert.equal(third.title, "Передзвонити клієнту");
  assert.equal(third.destination.sectionId, "calls");
});

function titleField(baseDate = () => null, baseTime = () => null) {
  const ctx = fixture();
  for (const file of ["model", "title-commands", "title-parser"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js/" + file + ".js"), "utf8"), ctx);
  }
  Object.assign(ctx, {
    localDateValue: () => "2026-09-03", localTimeValue: () => "09:00",
    getComputedStyle: () => ({}), ResizeObserver: class { observe() {} },
    performance,
    document: { createElement: () => ({ dataset: {}, getClientRects() {
      const left = Number(this.dataset.start);
      return [{ left, right: left + 1, top: 0, bottom: 1 }];
    } }) }
  });
  const field = { value: "", addEventListener(name, callback) { this[name] = callback; }, focus() {}, dispatchEvent() {} };
  const mirror = {
    style: {}, marks: [],
    append(...items) { this.marks.push(...items.filter(item => typeof item !== "string")); },
    replaceChildren() { this.marks = []; },
    querySelectorAll() { return this.marks; }
  };
  const dismiss = { addEventListener(name, callback) { this[name] = callback; } };
  const recognition = ctx.createTitleDateField(field, mirror, dismiss, () => {}, baseDate, baseTime);
  return { field, recognition, dismiss, ctx };
}

test("field keeps date and placement overrides independent through editing and saving", () => {
  const { field, recognition, dismiss } = titleField();
  field.value = "Надіслати звіт офіс завтра о 10";
  field.input();
  const draft = () => recognition.prepare()[0];
  assert.equal(draft().title, "Надіслати звіт");
  assert.equal(draft().time, "10:00");
  assert.equal(draft().date, "2026-09-04");
  assert.equal(draft().destination.listId, "work");
  recognition.override(true);
  field.value += " клієнту";
  assert.equal(draft().destination, undefined);
  assert.equal(draft().time, "10:00");
  field.value = "робочі дзвінки " + field.value;
  assert.equal(draft().destination.sectionId, "calls");
  recognition.override();
  assert.equal(draft().date, null);
  assert.equal(draft().destination.sectionId, "calls");
  dismiss.click();
  assert.equal(draft().title, field.value);
});

test("recurrence keeps its end separate from the deadline, reminder and destination", () => {
  const { field, recognition } = titleField();
  field.value = "Полив офіс завтра щодня до 31 грудня, нагадай за годину до терміну";
  const [draft] = recognition.prepare();
  assert.equal(draft.title, "Полив");
  assert.equal(draft.date, "2026-09-04");
  assert.equal(draft.recurrence.until, "2026-12-31");
  assert.equal(draft.reminder.offsetMinutes, 60);
  assert.equal(draft.destination.listId, "work");
  field.value = "Полив кожного понеділка";
  assert.equal(recognition.prepare()[0].date, "2026-09-07");
  field.value = "Полив у понеділок";
  assert.equal(recognition.prepare()[0].recurrence, undefined);
});

test("a time beside a repeat phrase keeps the day that the phrase names", () => {
  const { field, recognition } = titleField();
  const draft = value => { field.value = value; return recognition.prepare()[0]; };
  const due = value => { const { title, date, time } = draft(value); return [title, date, time]; };
  // Today is Thursday, 3 September, 09:00.
  assert.deepEqual(due("Спорт щопонеділка"), ["Спорт", "2026-09-07", null]);
  assert.deepEqual(due("Спорт щопонеділка о 18"), ["Спорт", "2026-09-07", "18:00"]);
  assert.deepEqual(due("Спорт щопонеділка о 8"), ["Спорт", "2026-09-07", "08:00"]);
  assert.deepEqual(due("Оренда кожного 10 числа о 9"), ["Оренда", "2026-09-10", "09:00"]);
  assert.deepEqual(due("Спорт щочетверга о 18"), ["Спорт", "2026-09-03", "18:00"]);
  assert.deepEqual(due("Спорт щочетверга о 8"), ["Спорт", "2026-09-10", "08:00"]);
  assert.deepEqual(due("Оренда кожного 3 числа о 8"), ["Оренда", "2026-10-03", "08:00"]);
  // A date in the title wins, and phrases without a day keep the nearest time.
  assert.deepEqual(due("Полив завтра щопонеділка о 18"), ["Полив", "2026-09-04", "18:00"]);
  assert.deepEqual(due("Полив щодня о 8"), ["Полив", "2026-09-04", "08:00"]);
  assert.deepEqual(due("Полив щодня о 18"), ["Полив", "2026-09-03", "18:00"]);
  assert.equal(draft("Спорт щопонеділка о 18 нагадай о 9").reminder.at, "2026-09-07T09:00");
  const later = titleField(() => "2026-09-20");
  later.field.value = "Спорт щопонеділка о 18";
  assert.equal(later.recognition.prepare()[0].date, "2026-09-07");
  // A repeat phrase left in the title no longer sets the day.
  field.value = "Спорт щопонеділка";
  recognition.reset({ literal: true });
  field.value = "Спорт щопонеділка о 18";
  assert.deepEqual(due(field.value), ["Спорт щопонеділка", "2026-09-03", "18:00"]);
});

test("a reminder phrase never becomes a deadline, even when its time has passed", () => {
  const { field, recognition } = titleField();
  const draft = value => { field.value = value; field.input(); return recognition.prepare()[0]; };
  for (const title of ["Звіт нагадай сьогодні о 8", "Звіт нагадай 1 вересня 2026", "Звіт нагадай за день до терміну"]) {
    const { title: cleaned, date, time, reminder } = draft(title);
    assert.deepEqual([cleaned, date, time, reminder], [title, null, null, undefined], title);
  }
  const mixed = draft("Звіт завтра о 10 нагадай сьогодні о 8");
  assert.deepEqual([mixed.title, mixed.date, mixed.time, mixed.reminder], ["Звіт нагадай сьогодні о 8", "2026-09-04", "10:00", undefined]);
  assert.equal(draft("Звіт нагадай сьогодні о 11").reminder.at, "2026-09-03T11:00");
});

test("what follows «нагадай» is the reminder and the rest of the title keeps its deadline", () => {
  // The clock of the fixture shows Thursday 2026-09-03 09:00.
  const { field, recognition } = titleField();
  const monday = "2026-09-07";
  for (const [title, cleaned, date, time, reminder] of [
    ["Звіт в понеділок о 12 нагадай за годину", "Звіт", monday, "12:00", 60],
    ["Звіт в понеділок о 12 нагадай за два дні", "Звіт", monday, "12:00", 2880],
    ["Звіт в понеділок о 12 нагадай через годину", "Звіт", monday, "12:00", "2026-09-03T10:00"],
    ["Звіт в понеділок нагадай о 9", "Звіт", monday, null, `${monday}T09:00`],
    ["Звіт в понеділок о 12 нагадай о 18", "Звіт", monday, "12:00", "2026-09-03T18:00"],
    ["Звіт в понеділок о 12 нагадай в понеділок о 18", "Звіт", monday, "12:00", `${monday}T18:00`],
    ["Звіт о 18 нагадай о 17", "Звіт", "2026-09-03", "18:00", "2026-09-03T17:00"],
    ["Звіт сьогодні о 18 нагадай о 8", "Звіт нагадай о 8", "2026-09-03", "18:00", undefined],
    ["Нагадай здати звіт завтра о 10", "здати звіт", null, null, "2026-09-04T10:00"],
    ["Завтра о 10 нагадай здати звіт о 9", "здати звіт", "2026-09-04", "10:00", "2026-09-04T09:00"],
    ["Завтра о 10 нагадай здати звіт за годину до терміну", "здати звіт", "2026-09-04", "10:00", 60],
    ["Нагадати завтра Олені про звіт", "Нагадати Олені про звіт", "2026-09-04", null, undefined]
  ]) {
    field.value = title;
    field.input();
    const [draft] = recognition.prepare();
    assert.deepEqual([draft.title, draft.date, draft.time, draft.reminder?.at || draft.reminder?.offsetMinutes],
      [cleaned, date, time, reminder], title);
  }
});

test("a reminder uses the deadline the task already has", () => {
  const { field, recognition } = titleField(() => "2026-09-07", () => "12:00");
  const reminder = value => { field.value = value; field.input(); return recognition.prepare()[0].reminder; };
  assert.equal(reminder("Звіт нагадай о 9").at, "2026-09-07T09:00");
  assert.equal(reminder("Звіт нагадай о 13").at, "2026-09-03T13:00");
  assert.equal(reminder("Звіт нагадай за годину").offsetMinutes, 60);
  // A title that names only a new date keeps the time of the task: Friday 12:00.
  assert.equal(reminder("Звіт завтра нагадай о 18").at, "2026-09-03T18:00");
  assert.equal(reminder("Звіт завтра нагадай о 9").at, "2026-09-04T09:00");
  assert.equal(reminder("Звіт завтра о 19 нагадай о 18").at, "2026-09-04T18:00");
});

test("a full stop or «крапка» separates commands and stays in ordinary text", () => {
  const { field, recognition } = titleField();
  for (const [title, cleaned] of [
    ["Звіт завтра о 15. Нагадай, за дві години до терміну.", "Звіт"],
    ["Звіт завтра о 15 крапка нагадай за годину крапка", "Звіт"],
    ["Звіт. Завтра о 15. Нагадай о 9. Офіс", "Звіт"],
    ["Звіт завтра. Нагадай о 9 здати Олені", "Звіт здати Олені"],
    ["Звіт завтра. Нагадай о 9. Тривалість 1 година", "Звіт"],
    ["Звіт завтра.", "Звіт."],
    ["Оплатити 500 грн. завтра", "Оплатити 500 грн."],
    ["Нагадай заплатити 500 грн. завтра", "заплатити 500 грн."],
    ["Купити в ТОВ. Завтра зустріч", "Купити в ТОВ. зустріч"],
    ["Зустріч о 12.30 завтра", "Зустріч о 12.30"],
    ["Свято 24.12 нагадай завтра", "Свято 24.12"],
    ["Школа ім. Шевченка завтра", "Школа ім. Шевченка"],
    ["Поставити крапку в договорі завтра", "Поставити крапку в договорі"]
  ]) {
    field.value = title;
    field.input();
    assert.equal(recognition.prepare()[0].title, cleaned, title);
  }
});

test("separated commands work in any order, before or after the title", () => {
  // The clock of the fixture shows Thursday 2026-09-03 09:00.
  const { field, recognition } = titleField();
  for (const [title, date, time, reminder] of [
    ["Нагадай у неділю о 9. Звіт у понеділок о 12", "2026-09-07", "12:00", "2026-09-06T09:00"],
    ["Звіт. Нагадай за годину. Завтра о 15", "2026-09-04", "15:00", 60],
    ["Звіт. Нагадай за годину. завтра о 15", "2026-09-04", "15:00", 60],
    ["Звіт крапка нагадай за годину крапка завтра о 15", "2026-09-04", "15:00", 60],
    ["Нагадай за годину. Завтра о 15. Звіт", "2026-09-04", "15:00", 60],
    ["Нагадай за годину крапка завтра о 15 крапка Звіт", "2026-09-04", "15:00", 60],
    ["Завтра о 15. Звіт. Нагадай за годину", "2026-09-04", "15:00", 60],
    ["Офіс. Нагадай о 9. Звіт. У понеділок", "2026-09-07", null, "2026-09-07T09:00"]
  ]) {
    field.value = title;
    field.input();
    const [draft] = recognition.prepare();
    assert.deepEqual([draft.title, draft.date, draft.time, draft.reminder.at || draft.reminder.offsetMinutes],
      ["Звіт", date, time, reminder], title);
  }
});

test("both marks of a split reminder phrase are dismissed together", () => {
  const { field, recognition, dismiss } = titleField();
  field.value = "Нагадай здати звіт завтра о 10";
  field.input();
  assert.equal(recognition.snapshot().spans.length, 2);
  dismiss.click();
  const [draft] = recognition.prepare();
  assert.deepEqual([draft.title, draft.date, draft.reminder], [field.value, null, undefined]);
});

test("dismissing one highlighted split reminder leaves other task lines scheduled", () => {
  const { field, recognition } = titleField();
  const firstTitle = "Нагадай здати звіт завтра о 10";
  const secondTitle = "Нагадай подзвонити другу післязавтра о 11";
  field.value = firstTitle + "\n" + secondTitle;
  field.input();
  assert.equal(recognition.snapshot().spans.length, 4);
  assert.equal(recognition.prepare()[0].reminder.at, "2026-09-04T10:00");
  assert.equal(recognition.prepare()[1].reminder.at, "2026-09-05T11:00");

  const event = { clientX: 0.5, clientY: 0.5 };
  field.pointerdown(event);
  field.click(event);

  const [first, second] = recognition.prepare();
  assert.equal(first.title, firstTitle);
  assert.equal(first.reminder, undefined);
  assert.equal(first.date, null);
  assert.equal(second.title, "подзвонити другу");
  assert.equal(second.reminder?.at, "2026-09-05T11:00");
  assert.equal(second.date, null);
  assert.equal(recognition.snapshot().spans.length, 2);
});

test("existing titles stay literal and pasted lines get separate destinations", () => {
  const { field, recognition } = titleField();
  field.value = "В офіс";
  recognition.reset({ literal: true });
  field.value += "\nЗвіт офіс\nПередзвонити робочі дзвінки клієнту";
  const [first, second, third] = recognition.prepare();
  assert.equal(first.title, "В офіс");
  assert.equal(first.destination, undefined);
  assert.equal(second.title, "Звіт");
  assert.equal(second.destination.sectionId, null);
  assert.equal(third.title, "Передзвонити клієнту");
  assert.equal(third.destination.sectionId, "calls");
});

test("dismissed dates stay literal even when a rule matches the same text", () => {
  const { field, recognition, dismiss, ctx } = titleField();
  ctx.rules[0].phrase = "завтра";
  field.value = "Звіт завтра";
  field.input();
  assert.equal(recognition.prepare()[0].date, "2026-09-04");
  dismiss.click();
  field.value = "Новий " + field.value;
  const [draft] = recognition.prepare();
  assert.equal(draft.title, field.value);
  assert.equal(draft.destination, undefined);
  assert.equal(draft.date, null);
  field.value += " робочі дзвінки";
  assert.equal(recognition.prepare()[0].destination.sectionId, "calls");
});

test("longer phrase wins over its suffix and deleted destinations revert to literal text", () => {
  const { field, recognition, ctx } = titleField();
  ctx.rules[0].phrase = "дзвінки";
  field.value = "Запланувати робочі дзвінки";
  field.input();
  assert.equal(recognition.prepare()[0].destination.sectionId, "calls");
  ctx.lists[0].isListArchived = true;
  assert.equal(recognition.prepare()[0].destination.sectionId, "calls");
  ctx.lists.length = 0;
  const [draft] = recognition.prepare();
  assert.equal(draft.destination, undefined);
  assert.equal(draft.title, field.value);
});

test("keyword highlights preserve the source span at every title position", () => {
  const { ctx } = titleField();
  for (const [title, text, start] of [
    ["ОФІС: звіт", "ОФІС", 0],
    ["Звіт (офіс)", "офіс", 6],
    ["Звіт офіс", "офіс", 5],
    ["Передзвонити РОБОЧІ\t  дзвінки!", "РОБОЧІ\t  дзвінки", 13]
  ]) {
    const [span] = ctx.matchListKeywords(title, [], []);
    assert.equal(span.text, text);
    assert.equal(span.start, start);
    assert.equal(span.end, start + text.length);
  }
  for (const title of ["Надіслати звіт", "переофіс", "офіс2", "офіс_центр", "офісʼний"]) {
    assert.equal(ctx.matchListKeywords(title, [], []).length, 0, title);
  }
});

test("the latest ending occurrence wins and only that occurrence is removed", () => {
  const { field, recognition } = titleField();
  field.value = "Перевірити робочі дзвінки в офіс";
  let [draft] = recognition.prepare();
  assert.equal(draft.destination.sectionId, null);
  assert.equal(draft.title, "Перевірити робочі дзвінки в");

  field.value = "Перевірити офіс і робочі дзвінки";
  [draft] = recognition.prepare();
  assert.equal(draft.destination.sectionId, "calls");
  assert.equal(draft.title, "Перевірити офіс і");
});

test("an edited or removed phrase leaves the remaining title literal", () => {
  const { field, recognition } = titleField();
  field.value = "Перевірити офіс";
  assert.equal(recognition.prepare()[0].destination.listId, "work");
  for (const title of ["Перевірити офісу", "Перевірити"]) {
    field.value = title;
    const [draft] = recognition.prepare();
    assert.equal(draft.destination, undefined);
    assert.equal(draft.title, title);
  }
  field.value = "офіс";
  const [draft] = recognition.prepare();
  assert.equal(draft.title, "");
  assert.equal(draft.empty, true);
});

test("date and time coexist with a keyword before or after their spans", () => {
  const { field, recognition } = titleField();
  for (const title of [
    "офіс завтра о 10 Надіслати звіт",
    "Надіслати звіт завтра о 10 офіс",
    "  Надіслати   офіс   звіт завтра о 10  "
  ]) {
    field.value = title;
    const [draft] = recognition.prepare();
    assert.equal(draft.title, title.startsWith("  ") ? "Надіслати   звіт" : "Надіслати звіт", title);
    assert.equal(draft.destination.listId, "work", title);
    assert.equal(draft.date, "2026-09-04", title);
    assert.equal(draft.time, "10:00", title);
  }
});

test("a keyword between a relative date and its time should preserve the complete schedule",
  { todo: "The date parser requires the time expression next to the date" }, () => {
    const { field, recognition } = titleField();
    field.value = "завтра офіс о 10 Надіслати звіт";
    const [draft] = recognition.prepare();
    assert.deepEqual([draft.title, draft.date, draft.time, draft.destination.listId],
      ["Надіслати звіт", "2026-09-04", "10:00", "work"]);
  });

test("independent synonyms share placement and preserve the matched spelling", () => {
  const { field, recognition, ctx } = titleField();
  const phrases = ["надворі", "на дворі", "на вулиці"];
  ctx.rules.splice(0, ctx.rules.length, ...phrases.map(phrase => ({ phrase, listId: "work", sectionId: null })));
  for (const text of ["надворі", "НА  ДВОРІ", "на вулиці"]) {
    field.value = "Купити воду " + text;
    assert.equal(recognition.snapshot().spans[0].text, text);
    const [draft] = recognition.prepare();
    assert.equal(draft.title, "Купити воду");
    assert.equal(draft.destination.listId, "work");
    assert.equal(draft.destination.sectionId, null);
  }
});

test("duration commands are independent, dismissible and bounded by other commands", () => {
  const { field, recognition, dismiss } = titleField();
  field.value = "Дзвінок. Тривалість 30\nТренування. триває 1 год 20 хв\nЧитання триває 1,5 год\nЗвіт ТРИВАЄ 1.5 год. Завтра. Офіс\nІнше";
  field.input();
  const drafts = recognition.prepare();
  assert.deepEqual(Array.from(drafts, d => [d.title, d.durationMinutes]), [
    ["Дзвінок", 30], ["Тренування", 80], ["Читання", 90], ["Звіт", 90], ["Інше", undefined]
  ]);
  assert.ok(drafts[3].date && drafts[3].destination);
  dismiss.click();
  assert.equal(recognition.prepare()[0].title, "Дзвінок. Тривалість 30");
  for (const text of ["Дія триває 0", "Дія триває 1,5", "Дія триває 2 дні", "Дія триває 5 хв після обіду", "Дія триває 1 год 75 хв"]) {
    field.value = text;
    field.input();
    assert.equal(recognition.prepare()[0].title, text);
  }
});
