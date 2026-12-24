const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = vm.createContext({ crypto, INBOX_LIST_ID: "system-list-inbox" });
for (const name of ["model.js", "search.js", "duplicate-tasks.js"]) {
  vm.runInContext(readFileSync(path.join(__dirname, "../src/js", name), "utf8"), context);
}
const { storedDuplicateSkipKeys, createTask, findDuplicatePairs, groupDuplicatePairs, duplicateSkipKeys, mergeDuplicateTasks,
  duplicateMergeProblem, validSavedProjectContent } = context;
const plain = value => JSON.parse(JSON.stringify(value));
const makeTasks = titles => titles.map((title, index) => createTask({ id: String(index), title }));
const groups = (titles, level, skipped) => plain(groupDuplicatePairs(findDuplicatePairs(makeTasks(titles), level), skipped))
  .map(group => group.map(id => titles[id]).sort()).sort();
const similar = (a, b, level) => groups([a, b], level).length === 1;

test("strict level ignores case, punctuation, apostrophes and word order only", () => {
  assert.ok(similar("Купити об’єктив, терміново!", "терміново купити ОБ'ЄКТИВ", "strict"));
  assert.ok(!similar("Купити молоко", "Купити молако", "strict"));
  assert.ok(!similar("Купити молоко", "Купити молоко завтра", "strict"));
  assert.ok(!similar("Мало мало", "Мало", "strict"));
});

test("normal level accepts typos, endings, filler words and one extra word", () => {
  assert.ok(similar("Купити молоко", "Купити молако", "normal"));
  assert.ok(similar("Подзвонити стоматологу", "Подзвонити стоматолгоу", "normal"));
  assert.ok(similar("Подарунок мамі", "Подарунок мами", "normal"));
  assert.ok(similar("Сходити в магазин", "Сходити у магазин", "normal"));
  assert.ok(similar("Забрати посилку", "Забрати посилку терміново", "normal"));
});

test("normal level keeps materially different tasks apart, broad level is more tolerant", () => {
  for (const [a, b] of [["Подзвонити мамі завтра", "Подзвонити тату завтра"], ["Купити молоко", "Купити хліб"],
    ["Прочитати розділ 1", "Прочитати розділ 2"], ["Написати лист Олегу", "Написати ліст Олегу"]]) {
    assert.ok(!similar(a, b, "normal"), `${a} / ${b}`);
  }
  assert.ok(similar("Подзвонити мамі завтра", "Подзвонити тату завтра", "broad"));
  assert.ok(similar("Подзвонити лікарю", "Подзвонила лікарю", "broad"));
  assert.ok(!similar("Купити молоко", "Купити хліб", "broad"));
  assert.ok(!similar("Прочитати книгу розділ 1", "Прочитати книгу розділ 2", "broad"));
});

test("titles without words match only when identical", () => {
  assert.ok(similar("🎁", "🎁", "broad"));
  assert.ok(!similar("🎁", "🎉", "broad"));
  assert.ok(similar("і", "і", "normal"));
});

test("compares active tasks from every list and project and leaves out completed ones", () => {
  const tasks = [
    createTask({ id: "a", title: "Звіт", listId: "one" }),
    createTask({ id: "b", title: "звіт", listId: "two", projectId: "project" }),
    createTask({ id: "c", title: "Звіт", status: "completed" }),
    createTask({ id: "d", title: "Звіт", status: "archived" })
  ];
  assert.deepEqual(plain(groupDuplicatePairs(findDuplicatePairs(tasks, "normal"))), [["a", "b"]]);
});

test("every two tasks of a group are similar", () => {
  const titles = ["Забрати посилку", "Забрати посилку терміново", "Забрати посилку зранку"];
  assert.equal(groups(titles, "normal").length, 1);
  assert.equal(groups(titles, "normal")[0].length, 2);
  assert.deepEqual(groups(["Звіт", "звіт", "ЗВІТ", "Обід", "обід"], "strict"), [["ЗВІТ", "Звіт", "звіт"], ["Обід", "обід"]]);
});

test("skipping hides a whole group or one task of it", () => {
  const titles = ["Звіт", "звіт", "ЗВІТ"];
  assert.deepEqual(groups(titles, "normal", new Set(duplicateSkipKeys(["0", "1", "2"]))), []);
  assert.deepEqual(groups(titles, "normal", new Set(duplicateSkipKeys(["0", "1", "2"], "2"))), [["Звіт", "звіт"]]);
});

test("reading stored skips ignores a missing or malformed record", () => {
  const stored = record => [...storedDuplicateSkipKeys(record)];
  for (const record of [undefined, null, {}, { pairs: null }, { pairs: 5 }, { pairs: "ab" }, { pairs: { a: "b" } }]) {
    assert.deepEqual(stored(record), []);
  }
  const pairs = [null, 1, "ab", {}, [], ["a"], ["a", null], ["a", ""], ["a", "a"], ["a", "b", "c"], ["b", "a"], ["a", "b"]];
  assert.deepEqual(stored({ pairs }), plain(duplicateSkipKeys(["a", "b"])));
});

test("merging keeps the chosen task's settings and joins descriptions with checklists", () => {
  const target = createTask({ id: "t", title: "Залишити", description: "Опис\n- [x] Готово", listId: "list", sectionId: "section",
    projectId: "project", projectPosition: 4, dueDate: "2026-12-30", dueTime: "10:00", isFavorite: true, position: 7,
    customFields: { note: 1 } });
  const sources = [
    createTask({ id: "a", title: "А", description: "  - [ ] Перший\n- [x] Другий\n" }),
    createTask({ id: "b", title: "Б", description: "Опис\n- [x] Готово", dueDate: "2026-12-31" }),
    createTask({ id: "c", title: "В" }),
    createTask({ id: "d", title: "Г", description: "Ще текст" })
  ];
  const merged = mergeDuplicateTasks(target, sources, "2026-12-24T12:00:00.000Z");
  assert.equal(merged.description, "Опис\n- [x] Готово\n\n  - [ ] Перший\n- [x] Другий\n\nЩе текст");
  assert.deepEqual(plain({ ...merged, description: target.description, updatedAt: target.updatedAt }), plain(target));
});

const step = (title, projectSectionId, status = "active") => ({ title, description: `${title}!`, status, listId: "list",
  sectionId: null, showOutsideProject: true, ...(projectSectionId && { projectSectionId }) });
const layout = (sections, unsectionedPosition = 0) => ({ projectSections: sections.map(([id, title]) => ({ id, title, collapsed: false })),
  unsectionedPosition, unsectionedCollapsed: false, unsectionedHidden: false });

test("merging transfers saved project steps with their data and sections", () => {
  const target = createTask({ title: "А", savedSteps: [step("1", "s1")], savedProjectLayout: layout([["s1", "Дім"], ["s2", "Робота"]], 1) });
  const sources = [
    createTask({ title: "Б", savedSteps: [step("2", "s1"), step("3", null, "completed")], savedProjectLayout: layout([["s1", "Сад"]]) }),
    createTask({ title: "В", savedSteps: [step("4", "x")], savedProjectLayout: layout([["x", "робота"]]) })
  ];
  const merged = plain(mergeDuplicateTasks(target, sources, target.updatedAt));
  const sections = merged.savedProjectLayout.projectSections;
  assert.deepEqual(sections.map(section => section.title), ["Дім", "Робота", "Сад"]);
  assert.equal(new Set(sections.map(section => section.id)).size, 3);
  assert.equal(merged.savedProjectLayout.unsectionedPosition, 1);
  assert.deepEqual(merged.savedSteps, [step("1", "s1"), step("2", sections[2].id), step("3", null, "completed"), step("4", "s2")]);
  assert.ok(validSavedProjectContent(merged));
});

test("merging works when only a source, or only the target, has saved steps", () => {
  const empty = createTask({ title: "А" });
  const saved = createTask({ title: "Б", savedSteps: [step("1", "s1"), step("2", "s2")], savedProjectLayout: layout([["s1", "Дім"], ["s2", "Дім"]], 2) });
  const plainSteps = createTask({ title: "В", savedSteps: [step("3")] });
  const received = plain(mergeDuplicateTasks(empty, [saved], empty.updatedAt));
  assert.deepEqual(received.savedSteps, plain(saved.savedSteps));
  assert.deepEqual(received.savedProjectLayout, plain(saved.savedProjectLayout));
  assert.deepEqual(plain(mergeDuplicateTasks(saved, [empty], saved.updatedAt)), plain(saved));
  assert.equal(mergeDuplicateTasks(plainSteps, [empty], empty.updatedAt).savedProjectLayout, null);
  assert.ok(validSavedProjectContent(plain(mergeDuplicateTasks(plainSteps, [saved], empty.updatedAt))));
  assert.equal(mergeDuplicateTasks(empty, [plainSteps], empty.updatedAt).savedSteps.length, 1);
});

test("a project step cannot receive saved project steps", () => {
  const target = createTask({ title: "А", projectId: "project" });
  const source = createTask({ title: "Б", savedSteps: [step("1")] });
  assert.ok(duplicateMergeProblem(target, [source]));
  assert.equal(duplicateMergeProblem(source, [target]), null);
  assert.throws(() => mergeDuplicateTasks(target, [source], target.updatedAt));
});
