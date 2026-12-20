const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../src/js/title-date-field.js"), "utf8"), context);
const plain = value => JSON.parse(JSON.stringify(value));

test("dismissed occurrence follows edits outside its span", () => {
  const span = { start: 4, end: 10, text: "завтра" };
  assert.deepEqual(plain(context.shiftDismissedTitleSpans("Дія завтра", "Моя Дія завтра", [span])), [{ ...span, start: 8, end: 14 }]);
  assert.deepEqual(plain(context.shiftDismissedTitleSpans("Дія завтра", "Дія завтра!", [span])), [span]);
  assert.deepEqual(plain(context.shiftDismissedTitleSpans("Дія завтра", "Дія сьогодні", [span])), []);
  assert.deepEqual(plain(context.shiftDismissedTitleSpans("Дія завтра", "Дія завтра завтра", [span], { start: 4, end: 4 })), [{ ...span, start: 11, end: 17 }]);
});

test("an explicitly replaced occurrence becomes eligible even when its text is identical", () => {
  const span = { start: 4, end: 10, text: "завтра" };
  assert.deepEqual(plain(context.shiftDismissedTitleSpans("Дія завтра", "Дія завтра", [span], { start: 4, end: 10 })), []);
  assert.deepEqual(plain(context.shiftDismissedTitleSpans("Дія завтра", "Дія завтра", [span], { start: 0, end: 3 })), [span]);
});

test("remove accepted spans and adjacent redundant spaces only", () => {
  const strip = (text, phrase) => context.stripAcceptedTitleSpans(text, [{ start: text.indexOf(phrase), end: text.indexOf(phrase) + phrase.length }]);
  assert.equal(strip("Зустріч завтра, о 14:00!", "завтра"), "Зустріч, о 14:00!");
  assert.equal(strip("завтра   Купити  чай", "завтра"), "Купити  чай");
  assert.equal(strip("Купити завтра  чай!", "завтра"), "Купити чай!");
  assert.equal(strip("Дія (завтра)", "завтра"), "Дія ()");
  assert.equal(strip("завтра", "завтра"), "");
});
