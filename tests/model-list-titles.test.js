const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "src", "js", "model.js"), "utf8");
const context = vm.createContext({ crypto: { randomUUID: () => "id" }, INBOX_LIST_ID: "system-list-inbox" });
vm.runInContext(source, context);

test("day screens have distinct titles", () => {
  assert.equal(context.displayListTitle({ id: "system-list-today", kind: "today", title: "Сьогодні" }), "Сьогодні");
  assert.equal(context.displayListTitle({ id: "system-list-tomorrow", kind: "today", title: "Завтра" }), "Завтра");
});

const sourceList = { id: "source", kind: "regular", title: "Черга" };
const targetList = { id: "target", kind: "regular", title: "Проєкти" };
const archived = { id: "archived", kind: "regular", title: "АРХІВ", isListArchived: true };
const inbox = { id: "system-list-inbox", kind: "inbox", title: "Нові" };
const ownSection = { id: "own", listId: "source", title: "План" };

test("section conversion checks the selected placement and existing list titles", () => {
  const validate = context.validateListConversion;
  const request = { listId: sourceList.id, sectionId: ownSection.id };
  const records = [sourceList, targetList, archived, inbox];
  assert.equal(validate(records, [ownSection], request), ownSection);
  assert.throws(() => validate(records, [], request), /Вихідну секцію не знайдено/);
  assert.throws(() => validate(records, [{ ...ownSection, title: " архів " }], request), /Список із такою назвою/);
  assert.throws(() => validate(records, [{ ...ownSection, title: "Нові" }], request), /Список із такою назвою/);
});

test("list conversion requires a regular source without sections and an eligible destination", () => {
  const validate = context.validateListConversion;
  const records = [sourceList, targetList, archived, inbox];
  const request = { listId: sourceList.id, destinationId: targetList.id };
  const duplicate = { id: "duplicate", listId: targetList.id, title: "ЧЕРГА" };
  assert.equal(validate(records, [], request), sourceList);
  assert.throws(() => validate(records, [ownSection], request), /із власними секціями/);
  assert.throws(() => validate([sourceList, inbox], [], request), /Немає іншого звичайного/);
  assert.equal(validate([sourceList, archived, inbox], [], { ...request, destinationId: archived.id }), sourceList);
  assert.throws(() => validate(records, [], { ...request, destinationId: inbox.id }), /Список-призначення недоступний/);
  assert.throws(() => validate(records, [], { ...request, destinationId: sourceList.id }), /Список-призначення недоступний/);
  assert.throws(() => validate(records, [], { ...request, listId: inbox.id }), /звичайні списки/);
  assert.equal(validate(records, [], { ...request, listId: archived.id }), archived);
  const secondArchive = { ...targetList, isListArchived: true };
  assert.equal(validate([archived, secondArchive], [], { ...request, listId: archived.id }), archived);
  assert.throws(() => validate(records, [duplicate], request), /Секція з такою назвою/);
});
