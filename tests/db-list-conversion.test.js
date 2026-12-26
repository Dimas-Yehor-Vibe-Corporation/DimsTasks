const assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function fixture() {
  let records = { lists: [], sections: [], tasks: [], projects: [], settings: [], trash: [] };
  let abortStore;
  const context = vm.createContext({ crypto: webcrypto,
    async transaction(names, mode, action) {
      assert.equal(mode, "readwrite");
      const pending = structuredClone(records);
      const reads = [];
      let aborted = false;
      const tx = { abort() { aborted = true; } };
      const stores = Object.fromEntries(Array.from(names, name => [name, {
        getAll() {
          const read = { result: structuredClone(pending[name]) };
          reads.push(read);
          return read;
        },
        add(record) {
          assert.ok(!pending[name].some(current => current.id === record.id));
          pending[name].push(structuredClone(record));
          if (abortStore === name) tx.abort();
        },
        put(record) {
          this.delete(record.id);
          pending[name].push(structuredClone(record));
        },
        delete(id) {
          pending[name] = pending[name].filter(record => record.id !== id);
        }
      }]));
      action(tx, stores);
      for (const read of reads) read.onsuccess();
      if (aborted) throw new Error("Транзакцію скасовано");
      records = pending;
    }
  });
  for (const name of ["db", "model", "reminder-model", "attention-model", "import-export"]) {
    vm.runInContext(readFileSync(path.join(__dirname, "../src/js", name + ".js"), "utf8"), context);
  }
  const api = vm.runInContext(`transact = transaction;
    ({ createList, createSection, createTask, createProject, convertListPlacement, listConversionConfirmation,
      taskDb, listDb, sectionDb, validateBackupData })`, context);
  return { ...api, get records() { return records; }, abortNextAddIn(store) { abortStore = store; } };
}

const metadata = { description: "Опис **розміщення**", customFields: { accentColor: "green", extra: { label: "Значення" } } };

for (const direction of ["section", "list"]) {
  test(`перетворення ${direction}: актуальність, відкат, метадані й застарілий запис`, async () => {
    const db = fixture();
    const fromSection = direction === "section";
    const sectionId = fromSection ? "source-section" : null;
    const request = fromSection ? { listId: "source", sectionId } : { listId: "source", destinationId: "target" };
    const source = db.createList({ id: "source", title: fromSection ? "Батьківський" : "Черга",
      ...(!fromSection && metadata) });
    const target = db.createList({ id: "target", title: "Призначення" });
    db.records.lists.push(db.createList({ id: "system-list-inbox", kind: "inbox", title: "Нові" }), source, target);
    if (fromSection) db.records.sections.push(db.createSection({ id: sectionId, listId: source.id, title: "Черга", collapsed: true, ...metadata }));
    const task = db.createTask({ id: "task", listId: source.id, sectionId, title: "Крок", position: 7, dueDate: "2027-03-01" });
    const other = db.createTask({ id: "other", listId: target.id, title: "Знімок",
      savedSteps: [{ title: "Крок", description: "", status: "active", listId: source.id, sectionId }] });
    db.records.tasks.push(task, other);
    const fixedProject = db.createProject({ id: "project", title: "Проєкт", lastListId: source.id,
      defaultListId: source.id, defaultListSectionId: sectionId });
    db.records.projects.push(fixedProject);
    const dayPlan = { id: "day-plan:2027-03-01", entityVersion: 1, date: "2027-03-01",
      groups: [], items: [{ type: "task", id: task.id }], createdAt: task.createdAt, updatedAt: task.updatedAt };
    db.records.settings.push(dayPlan);
    const trash = { id: "trash", type: "task", entity: { ...task, id: "trashed" }, steps: [],
      createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", sourceTitle: "Черга",
      overviewSectionId: null, dayPlacements: [] };
    db.records.trash.push(trash);
    const confirm = () => {
      const { lists, sections, tasks } = db.records;
      const { titles, taskIds, sourceArchived } = db.listConversionConfirmation(lists, sections, tasks, request);
      return { ...request, confirmation: { titles, taskIds, sourceArchived } };
    };
    const unchangedOnReject = async (operation, message) => {
      const before = structuredClone(db.records);
      await assert.rejects(operation, message);
      assert.deepEqual(structuredClone(db.records), before);
    };
    const stale = confirm();
    const renamed = fromSection ? db.records.sections[0] : target;
    renamed.title += " нова";
    await unchangedOnReject(() => db.convertListPlacement(stale), /Назва .* змінилася/);
    const extra = db.createTask({ id: "extra", listId: source.id, sectionId, title: "Новий крок" });
    const beforeMembership = confirm();
    db.records.tasks.push(extra);
    await unchangedOnReject(() => db.convertListPlacement(beforeMembership), /Набір завдань .* змінився/);
    db.records.tasks.pop();

    const accepted = confirm();
    source.isListArchived = true;
    await unchangedOnReject(() => db.convertListPlacement(accepted), /Стан архіву .* змінився/);
    source.isListArchived = false;
    if (!fromSection) {
      await unchangedOnReject(() => db.convertListPlacement({ ...accepted, destinationId: source.id }), /Список-призначення недоступний/);
    }
    await db.taskDb.edit({ ...task, description: "- [x] Пункт", updatedAt: "2027-01-01T01:00:00.000Z" }, task);
    db.abortNextAddIn(fromSection ? "lists" : "sections");
    await unchangedOnReject(() => db.convertListPlacement(accepted), /Транзакцію скасовано/);
    db.abortNextAddIn();
    const placement = await db.convertListPlacement(accepted);
    const destination = fromSection ? db.records.lists.find(list => list.id === placement.listId)
      : db.records.sections.find(section => section.id === placement.sectionId);
    if (fromSection) assert.equal(destination.isListArchived, false);
    assert.equal(destination.description, metadata.description);
    assert.deepEqual(destination.customFields, metadata.customFields);
    assert.equal(fromSection ? destination.collapsed : destination.isListArchived, undefined);
    await unchangedOnReject(() => db.convertListPlacement(accepted), /не знайдено|більше не існує/);
    if (fromSection) {
      await unchangedOnReject(() => db.sectionDb.editMany([{ ...renamed, collapsed: false }], [renamed]), /Секція більше не існує/);
    } else {
      await unchangedOnReject(() => db.listDb.editMany([{ ...source, title: "Повернути" }], [source]), /Список більше не існує/);
      await unchangedOnReject(() => db.listDb.deleteManyAndMoveTasksToInbox([source.id], task.updatedAt), /більше не існує/);
    }
    await unchangedOnReject(() => db.taskDb.editMany([{ ...task, title: "Хибне переміщення" }], [task], [task.id]), /більше не існує/);
    await db.taskDb.edit({ ...task, title: "Назва зі старої вкладки", status: "completed",
      completedAt: "2027-01-01T02:00:00.000Z" }, task);
    const moved = db.records.tasks.find(record => record.id === task.id);
    assert.deepEqual([moved.listId, moved.sectionId, moved.position, moved.description, moved.status, moved.dueDate],
      [placement.listId, placement.sectionId, 0, "- [x] Пункт", "completed", task.dueDate]);
    assert.equal(moved.title, "Назва зі старої вкладки");
    assert.equal(db.records.tasks.filter(record => record.id === task.id).length, 1);
    const savedStep = db.records.tasks.find(record => record.id === other.id).savedSteps[0];
    assert.deepEqual([savedStep.listId, savedStep.sectionId], [placement.listId, placement.sectionId]);
    const project = db.records.projects[0];
    assert.deepEqual([project.defaultListId, project.defaultListSectionId], [placement.listId, placement.sectionId]);
    assert.deepEqual(db.records.settings[0], dayPlan);
    const entry = db.records.trash[0];
    assert.deepEqual([entry.entity.listId, entry.entity.sectionId, entry.updatedAt],
      [placement.listId, placement.sectionId, trash.updatedAt]);
    db.validateBackupData(db.records);
    const reverse = fromSection ? { listId: placement.listId, destinationId: "target" }
      : { listId: placement.listId, sectionId: placement.sectionId };
    const { titles, taskIds, sourceArchived } = db.listConversionConfirmation(db.records.lists, db.records.sections, db.records.tasks, reverse);
    const roundTrip = await db.convertListPlacement({ ...reverse, confirmation: { titles, taskIds, sourceArchived } });
    const restored = fromSection ? db.records.sections.find(record => record.id === roundTrip.sectionId)
      : db.records.lists.find(record => record.id === roundTrip.listId);
    assert.equal(restored.description, metadata.description);
    assert.deepEqual(restored.customFields, metadata.customFields);
    db.validateBackupData(db.records);
  });
}

test("секція архівованого списку стає архівованим списком", async () => {
  const db = fixture();
  db.records.lists.push(db.createList({ id: "archive", title: "Архів", isListArchived: true }));
  db.records.sections.push(db.createSection({ id: "section", listId: "archive", title: "Черга" }));
  db.records.tasks.push(db.createTask({ id: "task", listId: "archive", sectionId: "section", title: "Крок" }));
  const request = { listId: "archive", sectionId: "section" };
  const { lists, sections, tasks } = db.records;
  const { titles, taskIds, sourceArchived } = db.listConversionConfirmation(lists, sections, tasks, request);
  assert.equal(sourceArchived, true);
  const placement = await db.convertListPlacement({ ...request, confirmation: { titles, taskIds, sourceArchived } });
  const destination = db.records.lists.find(list => list.id === placement.listId);
  assert.equal(destination.isListArchived, true);
  assert.equal(db.records.lists.find(list => list.id === "archive").isListArchived, true);
  assert.equal(db.records.sections.length, 0);
  assert.deepEqual([db.records.tasks[0].id, db.records.tasks[0].listId, db.records.tasks[0].sectionId],
    ["task", destination.id, null]);
});

test("масовий колір змінює лише вибрані списки", async () => {
  const db = fixture();
  db.records.lists.push(
    db.createList({ id: "one", title: "Один", customFields: { extra: 1 } }),
    db.createList({ id: "two", title: "Два", isListArchived: true, customFields: { accentColor: "green" } }),
    db.createList({ id: "other", title: "Інший", customFields: { accentColor: "purple" } })
  );
  const ids = new Set(["one", "two"]);
  const before = structuredClone(db.records);
  await assert.rejects(() => db.listDb.setAccentColor(new Set(["one", "missing"]), "blue"), /Вибрані списки змінилися/);
  await assert.rejects(() => db.listDb.setAccentColor(ids, "invalid"), /Виберіть колір/);
  assert.deepEqual(structuredClone(db.records), before);
  await db.listDb.setAccentColor(ids, "#3A7BD5");
  const byId = id => db.records.lists.find(list => list.id === id);
  assert.deepEqual(byId("one").customFields, { extra: 1, accentColor: "#3A7BD5" });
  assert.equal(byId("two").customFields.accentColor, "#3A7BD5");
  assert.equal(byId("two").isListArchived, true);
  assert.deepEqual(structuredClone(byId("other")), before.lists.find(list => list.id === "other"));
  await db.listDb.setAccentColor(ids, "");
  assert.deepEqual(byId("one").customFields, { extra: 1 });
  assert.deepEqual(byId("two").customFields, {});
});

for (const isListArchived of [false, true]) {
  test(`архівований список стає секцією, стан архіву призначення: ${isListArchived}`, async () => {
    const db = fixture();
    const source = db.createList({ id: "source", title: "Черга", isListArchived: true });
    const target = db.createList({ id: "target", title: "Призначення", isListArchived });
    db.records.lists.push(source, target);
    db.records.tasks.push(db.createTask({ id: "task", listId: source.id, title: "Крок" }));
    const request = { listId: source.id, destinationId: target.id };
    const { lists, sections, tasks } = db.records;
    const { titles, taskIds, sourceArchived } = db.listConversionConfirmation(lists, sections, tasks, request);
    const placement = await db.convertListPlacement({ ...request, confirmation: { titles, taskIds, sourceArchived } });
    assert.deepEqual(db.records.lists, [structuredClone(target)]);
    assert.equal(db.records.sections[0].listId, target.id);
    assert.equal(db.records.sections[0].title, source.title);
    assert.deepEqual([db.records.tasks[0].listId, db.records.tasks[0].sectionId],
      [target.id, placement.sectionId]);
  });
}
