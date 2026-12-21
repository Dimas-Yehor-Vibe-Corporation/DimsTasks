const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

function fixture() {
  const context = vm.createContext({
    lists: [{ id: "work", kind: "regular", title: "Робота" }],
    sections: [{ id: "calls", listId: "work", title: "Дзвінки" }],
    isListArchived: list => list.isListArchived,
    displayListTitle: list => list.title,
    rules: [
      { phrase: "офіс", listId: "work", sectionId: null },
      { phrase: "робочі дзвінки", listId: "work", sectionId: "calls" }
    ]
  });
  for (const file of ["list-keywords", "title-date-field"]) {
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
  assert.equal(find().length, 0);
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
  const field = { value: "", addEventListener(name, callback) { this[name] = callback; }, focus() {} };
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

test("longer phrase wins over its suffix and archived destinations revert to literal text", () => {
  const { field, recognition, ctx } = titleField();
  ctx.rules[0].phrase = "дзвінки";
  field.value = "Запланувати робочі дзвінки";
  field.input();
  assert.equal(recognition.prepare()[0].destination.sectionId, "calls");
  ctx.lists[0].isListArchived = true;
  const [draft] = recognition.prepare();
  assert.equal(draft.destination, undefined);
  assert.equal(draft.title, field.value);
});
