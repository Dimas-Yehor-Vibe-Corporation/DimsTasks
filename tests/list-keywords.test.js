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
  for (const file of ["reminder-model", "list-keywords", "title-date-field"]) {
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

function titleField() {
  const ctx = fixture();
  for (const file of ["model", "title-parser"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js/" + file + ".js"), "utf8"), ctx);
  }
  Object.assign(ctx, {
    localDateValue: () => "2026-09-03", localTimeValue: () => "09:00",
    getComputedStyle: () => ({}), ResizeObserver: class { observe() {} },
    document: { createElement: () => ({ dataset: {} }) }
  });
  const field = { value: "", addEventListener(name, callback) { this[name] = callback; }, focus() {}, dispatchEvent() {} };
  const mirror = { style: {}, append() {}, replaceChildren() {} };
  const dismiss = { addEventListener(name, callback) { this[name] = callback; } };
  const recognition = ctx.createTitleDateField(field, mirror, dismiss, () => {});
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
