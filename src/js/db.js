const DB_NAME = "dims-tasks-db";
const DB_VERSION = 4;
const STORE_NAMES = ["lists", "sections", "projects", "tasks", "settings", "trash"];
const INBOX_LIST_ID = "system-list-inbox";
const TODAY_LIST_ID = "system-list-today";
const TOMORROW_LIST_ID = "system-list-tomorrow";
const APPEARANCE_SETTINGS_ID = "appearance";
const TASK_DEFAULTS_SETTINGS_ID = "task-defaults";
const WORKFLOW_SETTINGS_ID = "workflow";
const BACKUP_NAMING_SETTINGS_ID = "backup-naming";
const NAVIGATION_SETTINGS_ID = "navigation";
const CALENDAR_RANGE_SETTINGS_ID = "calendar-range";
const CALENDAR_RANGE_MODES = ["month", "3-weeks", "2-weeks", "1-week"];
const TODAY_LAYOUT_SETTINGS_ID = "today-layout";
const START_SCREEN_IDS = ["today", "upcoming", "projects", "inbox", "overview"];

function ensureIndex(store, name, keyPath, options = {}) {
  if (!store.indexNames.contains(name)) store.createIndex(name, keyPath, options);
}

function configureStore(db, transaction, name) {
  const store = db.objectStoreNames.contains(name)
    ? transaction.objectStore(name)
    : db.createObjectStore(name, { keyPath: "id" });
  if (name === "lists") {
    ensureIndex(store, "by-kind", "kind");
    ensureIndex(store, "by-position", "position");
  }
  if (name === "sections") {
    ensureIndex(store, "by-list", "listId");
    ensureIndex(store, "by-list-position", ["listId", "position"]);
  }
  if (name === "projects") {
    ensureIndex(store, "by-status", "status");
    ensureIndex(store, "by-position", "position");
  }
  if (name === "tasks") {
    ensureIndex(store, "by-list", "listId");
    ensureIndex(store, "by-section", "sectionId");
    ensureIndex(store, "by-project", "projectId");
    ensureIndex(store, "by-status", "status");
    ensureIndex(store, "by-due-date", "dueDate");
    ensureIndex(store, "by-list-status", ["listId", "status"]);
    ensureIndex(store, "by-project-position", ["projectId", "projectPosition"]);
  }
  return store;
}

function migrateLegacyTasks(store) {
  const request = store.openCursor();
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor) return;
    const task = cursor.value;
    const completed = task.status === "completed" || task.done === true;
    cursor.update({
      ...task,
      entityVersion: task.entityVersion || 1,
      customFields: task.customFields || {},
      listId: task.listId || INBOX_LIST_ID,
      sectionId: task.sectionId ?? null,
      projectId: task.projectId ?? null,
      description: task.description || "",
      status: completed ? "completed" : "active",
      completedAt: completed ? (task.completedAt || null) : null,
      dueTime: task.dueTime ?? null,
      position: Number.isFinite(task.position) ? task.position : 0,
      projectPosition: Number.isFinite(task.projectPosition) ? task.projectPosition : null,
      returnedToInboxAt: task.returnedToInboxAt ?? null
    });
    cursor.continue();
  };
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = event => {
      const db = request.result;
      const transaction = request.transaction;
      const stores = Object.fromEntries(STORE_NAMES.map(name => [name, configureStore(db, transaction, name)]));
      if (event.oldVersion < 2) {
        const now = new Date().toISOString();
        stores.lists.put({ id: INBOX_LIST_ID, entityVersion: 1, title: "Інбокс", description: "", kind: "inbox", position: 0, customFields: {}, createdAt: now, updatedAt: now });
        migrateLegacyTasks(stores.tasks);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Оновлення бази заблоковане іншою вкладкою DimsTasks"));
  });
}

async function transact(storeNames, mode, action) {
  const names = Array.isArray(storeNames) ? storeNames : [storeNames];
  const op = mode === "readwrite" && typeof diagnostics !== "undefined" ? diagnostics.transaction(names) : null;
  if (mode === "readwrite" && typeof currentLocalDate !== "undefined" && localDateValue() !== currentLocalDate) {
    if (op) diagnostics.capture("operation.rejected", op);
    throw new Error("Настала нова доба");
  }
  const db = await openDatabase().catch(error => {
    if (op) diagnostics.error(op, error, "transaction");
    throw error;
  });
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(names, mode);
      if (mode === "readwrite" && typeof currentLocalDate !== "undefined" && localDateValue() !== currentLocalDate) {
        throw new Error("Настала нова доба");
      }
      action(tx, Object.fromEntries(names.map(name => [name, tx.objectStore(name)])));
    } catch (error) {
      tx?.abort();
      if (op) { diagnostics.error(op, error, "transaction");
        if (tx) diagnostics.capture("write.aborted", op, { stores: names }); }
      db.close();
      reject(error);
      return;
    }
    tx.oncomplete = () => {
      db.close();
      if (op) diagnostics.capture("write.committed", op, { stores: names });
      resolve();
    };
    tx.onabort = () => {
      db.close();
      const error = tx.error || new Error("Транзакцію скасовано");
      if (op) {
        diagnostics.capture("write.aborted", op, { stores: names });
        diagnostics.error(op, tx.error || new DOMException("", "AbortError"), "transaction");
      }
      reject(error);
    };
  });
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function placementInventory({ lists, sections }) {
  return JSON.stringify([lists.map(list => list.id).sort(),
    sections.map(section => [section.id, section.listId]).sort(([a], [b]) => a.localeCompare(b))]);
}

const appDb = {
  all: async storeName => {
    const db = await openDatabase();
    try { return await requestResult(db.transaction(storeName, "readonly").objectStore(storeName).getAll()); }
    finally { db.close(); }
  },
  get: async (storeName, id) => {
    const db = await openDatabase();
    try { return await requestResult(db.transaction(storeName, "readonly").objectStore(storeName).get(id)); }
    finally { db.close(); }
  },
  put: (storeName, record) => transact(storeName, "readwrite", (_tx, stores) => stores[storeName].put(record)),
  delete: (storeName, id) => transact(storeName, "readwrite", (_tx, stores) => stores[storeName].delete(id)),
  exportAll: async () => {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAMES, "readonly");
      const data = {};
      for (const name of STORE_NAMES) {
        tx.objectStore(name).getAll().onsuccess = event => { data[name] = event.target.result; };
      }
      tx.oncomplete = () => { db.close(); resolve(data); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error("Не вдалося прочитати дані")); };
    });
  },
  replaceAll: (data, expectedPlacements) => readwriteSnapshot(STORE_NAMES, (current, stores) => {
    if (expectedPlacements && placementInventory(current) !== expectedPlacements) {
      throw new Error("Списки або секції змінилися. Скасування більше недоступне");
    }
    for (const name of STORE_NAMES) {
      stores[name].clear();
      for (const record of data[name] || []) stores[name].put(record);
    }
    if (!(data.lists || []).some(list => list.id === INBOX_LIST_ID)) {
      const now = nowIso();
      stores.lists.put(createList({ id: INBOX_LIST_ID, title: "Інбокс", kind: "inbox", createdAt: now, updatedAt: now }));
    }
    return current;
  }),
  clearUserData: selection => readwriteSnapshot(STORE_NAMES, (data, stores) => {
    const now = nowIso();
    for (const task of data.tasks) {
      if (isTaskCompleted(task) ? selection.completed : selection.active) stores.tasks.delete(task.id);
      else if (selection.lists || selection.projects) {
        stores.tasks.put({ ...task,
          ...(selection.lists ? { listId: INBOX_LIST_ID, sectionId: null } : {}),
          ...(selection.projects ? { projectId: null, projectSectionId: null, showOutsideProject: false, projectPosition: null } : {}),
          updatedAt: now });
      }
    }
    if (selection.lists) {
      stores.sections.clear();
      stores.lists.clear();
      stores.lists.put(createList({ id: INBOX_LIST_ID, title: "Інбокс", kind: "inbox", createdAt: now, updatedAt: now }));
      stores.settings.delete(TASK_DEFAULTS_SETTINGS_ID);
    }
    if (selection.projects) {
      stores.projects.clear();
      stores.settings.delete(PROJECT_OVERVIEW_SECTIONS_ID);
    } else if (selection.lists) {
      for (const project of data.projects) {
        stores.projects.put({ ...project, lastListId: null, defaultListId: null, defaultListSectionId: null, updatedAt: now });
      }
    }
    if (selection.completed && selection.active && selection.lists && selection.projects && selection.settings) stores.trash.clear();
    if (selection.settings) stores.settings.clear();
    else if (selection.active) {
      for (const { id } of data.settings) {
        if (id === TODAY_LAYOUT_SETTINGS_ID || id.startsWith("day-plan:")) stores.settings.delete(id);
      }
    }
    return data;
  }),
  mergeAll: async (incoming, merge) => {
    const op = diagnostics.transaction(STORE_NAMES);
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAMES, "readwrite");
      const stores = Object.fromEntries(STORE_NAMES.map(name => [name, tx.objectStore(name)]));
      const local = {};
      let result;
      let failure;
      for (const name of STORE_NAMES) {
        stores[name].getAll().onsuccess = event => {
          local[name] = event.target.result;
          if (Object.keys(local).length !== STORE_NAMES.length) return;
          try {
            result = merge(local, incoming);
            for (const storeName of STORE_NAMES) {
              stores[storeName].clear();
              for (const record of result.data[storeName]) stores[storeName].put(record);
            }
          } catch (error) {
            failure = error;
            tx.abort();
          }
        };
      }
      tx.oncomplete = () => { db.close(); diagnostics.capture("write.committed", op, { stores: STORE_NAMES }); resolve({ ...result, previous: local }); };
      tx.onerror = () => { db.close(); reject(tx.error); };
      tx.onabort = () => {
        db.close();
        const error = failure || tx.error || new Error("Злиття скасовано");
        diagnostics.capture("write.aborted", op, { stores: STORE_NAMES });
        diagnostics.error(op, error, "transaction");
        reject(error);
      };
    });
  }
};

const TASK_PLACEMENT_STORES = ["tasks", "lists", "sections"];

function changedFields(before, next) {
  return Object.fromEntries(Object.entries(next).filter(([key, value]) =>
    value !== before[key] && JSON.stringify(value) !== JSON.stringify(before[key])));
}

function validateTaskPlacement(data, { listId, sectionId }) {
  if (!data.lists.some(list => list.id === listId)) {
    throw new Error("Список-призначення більше не існує. Виберіть інший список");
  }
  if (sectionId && !data.sections.some(section => section.id === sectionId && section.listId === listId)) {
    throw new Error("Секція-призначення більше не існує. Виберіть іншу секцію");
  }
}

function writeTaskEdits(data, store, records, originals, moveIds = [], { userEdited = true } = {}) {
  const previous = new Map(originals.map(task => [task.id, task]));
  const current = new Map(data.tasks.map(task => [task.id, task]));
  const moving = new Set(moveIds);
  for (const record of records) {
    const before = previous.get(record.id);
    const latest = current.get(record.id);
    if (!before || !latest) throw new Error("Завдання змінилося або його видалено. Відкрийте його знову");
    const changes = changedFields(before, record);
    const explicitMove = moving.has(record.id) || taskOrderScope(record) !== taskOrderScope(before);
    if (explicitMove) {
      validateTaskPlacement(data, record);
      Object.assign(changes, { listId: record.listId, sectionId: record.sectionId, position: record.position });
    } else if (taskOrderScope(latest) !== taskOrderScope(before)) {
      delete changes.position;
    }
    if (!Object.keys(changes).length) continue;
    const updated = { ...latest, ...changes };
    if (!updated.dueDate && (Object.hasOwn(changes, "dueDate") || Object.hasOwn(changes, "dueTime"))) updated.dueTime = null;
    store.put(userEdited ? stampMeaningfulEdit(latest, updated) : updated);
  }
}

const taskDb = {
  all: () => appDb.all("tasks"),
  put: task => appDb.put("tasks", task),
  addDuplicate: (task, sourceId) => readwriteSnapshot(TASK_PLACEMENT_STORES, (data, stores) => {
    validateTaskPlacement(data, task);
    const source = data.tasks.find(record => record.id === sourceId);
    if (!source) throw new Error("Вихідне завдання більше не існує");
    stores.tasks.add({ ...task, savedSteps: source.savedSteps || [], savedProjectLayout: source.savedProjectLayout || null });
  }),
  edit: (task, before) => taskDb.editMany([task], [before]),
  editMany: (records, originals, moveIds, options) => readwriteSnapshot(TASK_PLACEMENT_STORES, (data, stores) =>
    writeTaskEdits(data, stores.tasks, records, originals, moveIds, options)),
  moveToFront: (records, originals, fallbackTitle) => readwriteSnapshot(TASK_PLACEMENT_STORES, (data, stores) => {
    if (fallbackTitle && !keywordDestination(records[0], data)) {
      const { listId, sectionId, position } = originals[0];
      const fallback = { ...records[0], listId, sectionId, position, title: fallbackTitle };
      writeTaskEdits(data, stores.tasks, [fallback], originals);
      return fallback;
    }
    const movedIds = new Set(records.map(task => task.id));
    const scope = taskOrderScope(records[0]);
    const shifted = data.tasks.filter(task => !movedIds.has(task.id) && taskOrderScope(task) === scope);
    writeTaskEdits(data, stores.tasks, records, originals, movedIds);
    for (const task of shifted) {
      const position = (Number.isFinite(task.position) ? task.position : 0) + records.length;
      stores.tasks.put({ ...task, position, updatedAt: records[0].updatedAt });
    }
  }),
  delete: id => taskDb.deleteMany([id]),
  putMany: tasks => transact("tasks", "readwrite", (_tx, stores) => {
    for (const task of tasks) stores.tasks.put(task);
  }),
  setProjectStepVisibility: (projectId, ids, show) => transact(["tasks", "projects", "settings"], "readwrite", (_tx, stores) => {
    const project = stores.projects.get(projectId);
    project.onsuccess = () => {
      if (project.result?.status !== "active") return;
      const records = stores.tasks.getAll();
      records.onsuccess = () => {
        const selected = new Set(ids);
        const changed = records.result.filter(task => task.projectId === projectId && selected.has(task.id)
          && task.status === "active" && !isTaskCompleted(task) && (task.showOutsideProject === true) !== show);
        if (!changed.length) return;
        const updatedAt = nowIso();
        for (const task of changed) stores.tasks.put(stampMeaningfulEdit(task, { ...task, showOutsideProject: show, updatedAt }));
        if (show) return;
        const currentId = currentProjectTask(records.result, projectId, [project.result])?.id;
        const hiddenIds = new Set(changed.filter(task => task.id !== currentId).map(task => task.id));
        if (!hiddenIds.size) return;
        const cursor = stores.settings.openCursor();
        cursor.onsuccess = () => {
          const entry = cursor.result;
          if (!entry) return;
          const plan = entry.value;
          if (plan.id === dayPlanId(plan.date) && isValidDayPlanShape(plan) && plan.date >= localDateValue()) {
            const groups = plan.groups.map(group => ({ ...group, taskIds: group.taskIds.filter(id => !hiddenIds.has(id)) }))
              .filter(group => group.taskIds.length);
            const groupIds = new Set(groups.map(group => group.id));
            const items = plan.items.filter(item => item.type === "group" ? groupIds.has(item.id) : !hiddenIds.has(item.id));
            if (items.length !== plan.items.length || groups.some((group, index) => group.taskIds.length !== plan.groups[index].taskIds.length)) {
              if (items.length) entry.update({ ...plan, groups, items, updatedAt });
              else entry.delete();
            }
          }
          entry.continue();
        };
      };
    };
  }),
  insertBlock: (prepare, date = null) => readwriteSnapshot(date ? [...TASK_PLACEMENT_STORES, "settings"] : TASK_PLACEMENT_STORES, (data, stores) => {
    const previous = date ? data.settings.find(record => record.id === dayPlanId(date)) || null : null;
    const changes = prepare(data.tasks, previous, data);
    const ids = new Set(data.tasks.map(task => task.id));
    for (const task of changes.tasks) if (!ids.has(task.id)) validateTaskPlacement(data, task);
    if (changes.layout) {
      const now = new Date().toISOString();
      stores.settings.put({ id: dayPlanId(date), entityVersion: 1, date,
        groups: changes.layout.groups, items: changes.layout.items, createdAt: previous?.createdAt || now, updatedAt: now });
    }
    for (const task of changes.tasks) stores.tasks.put(stampMeaningfulEdit(data.tasks.find(record => record.id === task.id), task));
  }),
  restoreDetached: (originals, expected, projectId) => transact(["tasks", "projects"], "readwrite", (tx, stores) => {
    const request = stores.tasks.getAll();
    request.onsuccess = () => {
      const current = new Map(request.result.map(task => [task.id, task]));
      if (expected.some(task => current.get(task.id)?.updatedAt !== task.updatedAt
        || current.get(task.id)?.projectId !== task.projectId
        || taskOrderScope(current.get(task.id)) !== taskOrderScope(task))) { tx.abort(); return; }
      const projectRequest = stores.projects.get(projectId);
      projectRequest.onsuccess = () => {
        if (!projectRequest.result) { tx.abort(); return; }
        for (const task of originals) stores.tasks.put(task);
      };
    };
  }),
  deleteMany: ids => moveToTrash({ taskIds: ids }),
  replaceAll: tasks => transact("tasks", "readwrite", (_tx, stores) => {
    stores.tasks.clear();
    for (const task of tasks) stores.tasks.put(task);
  })
};

function writeExistingRecords(current, store, records, originals, message) {
  const latest = new Map(current.map(record => [record.id, record]));
  const before = new Map(originals.map(record => [record.id, record]));
  for (const record of records) {
    if (!latest.has(record.id) || !before.has(record.id)) throw new Error(message);
    const current = latest.get(record.id);
    const updated = { ...current, ...changedFields(before.get(record.id), record) };
    store.put(store.name === "sections" ? updated : stampMeaningfulEdit(current, updated));
  }
}

const listDb = {
  all: () => appDb.all("lists"),
  put: list => appDb.put("lists", list),
  putMany: lists => transact("lists", "readwrite", (_tx, stores) => {
    for (const list of lists) stores.lists.put(list);
  }),
  editMany: (records, originals) => readwriteSnapshot(["lists"], (data, stores) =>
    writeExistingRecords(data.lists, stores.lists, records, originals, "Список більше не існує")),
  reorder: (selectedIds, beforeId, placement) => readwriteSnapshot(["lists"], (data, stores) => {
    const ordered = reorderLists(data.lists, selectedIds, beforeId, placement);
    const originals = new Set(data.lists);
    const changed = ordered.filter(list => !originals.has(list));
    for (const list of changed) stores.lists.put(stampMeaningfulEdit(data.lists.find(item => item.id === list.id), list));
    return { ordered, changed, originals: data.lists };
  }),
  setAccentColor: (ids, color) => readwriteSnapshot(["lists"], (data, stores) => {
    const selected = data.lists.filter(list => ids.has(list.id) && list.kind === "regular");
    if (!selected.length || selected.length !== ids.size) throw new Error("Вибрані списки змінилися. Виберіть їх знову");
    if (color !== "" && !OPEN_PROPS_LIST_COLORS.has(color) && !TODAY_GROUP_COLORS.includes(color)) {
      throw new Error("Виберіть колір із палітри");
    }
    const updatedAt = nowIso();
    return selected.map(list => {
      const customFields = { ...list.customFields };
      if (color) customFields.accentColor = color;
      else delete customFields.accentColor;
      const updated = stampMeaningfulEdit(list, { ...list, customFields, updatedAt });
      stores.lists.put(updated);
      return updated;
    });
  }),
  deleteAndMoveTasksToInbox: (listId, updatedAt) => transact(["lists", "sections", "tasks"], "readwrite", (_tx, stores) => {
    const taskRequest = stores.tasks.index("by-list").openCursor(IDBKeyRange.only(listId));
    taskRequest.onsuccess = () => {
      const cursor = taskRequest.result;
      if (!cursor) {
        stores.lists.delete(listId);
        return;
      }
      cursor.update(stampMeaningfulEdit(cursor.value, { ...cursor.value, listId: INBOX_LIST_ID, sectionId: null, updatedAt }));
      cursor.continue();
    };
    const sectionRequest = stores.sections.index("by-list").openKeyCursor(IDBKeyRange.only(listId));
    sectionRequest.onsuccess = () => {
      const cursor = sectionRequest.result;
      if (!cursor) return;
      stores.sections.delete(cursor.primaryKey);
      cursor.continue();
    };
  }),
  deleteManyAndMoveTasksToInbox: (listIds, updatedAt) =>
    readwriteSnapshot(TASK_PLACEMENT_STORES, (data, stores) => {
      const ids = new Set(listIds);
      const lists = data.lists.filter(list => ids.has(list.id));
      if (lists.length !== ids.size) throw new Error("Один зі списків більше не існує");
      const sections = data.sections.filter(section => ids.has(section.listId));
      const tasks = data.tasks.filter(task => ids.has(task.listId));
      for (const list of lists) stores.lists.delete(list.id);
      for (const section of sections) stores.sections.delete(section.id);
      for (const task of tasks) stores.tasks.put(stampMeaningfulEdit(task, { ...task, listId: INBOX_LIST_ID, sectionId: null, updatedAt }));
      return { lists, sections, tasks, updatedAt };
    }),
  restoreDeleted: snapshot => readwriteSnapshot(TASK_PLACEMENT_STORES, (data, stores) => {
    if (snapshot.lists.some(list => data.lists.some(current => current.id === list.id || listTitleTaken([current], list.title)))) {
      throw new Error("Списки змінилися. Скасування більше недоступне");
    }
    for (const list of snapshot.lists) stores.lists.add(list);
    for (const section of snapshot.sections) stores.sections.add(section);
    const originalTasks = new Map(snapshot.tasks.map(task => [task.id, task]));
    for (const latest of data.tasks) {
      const before = originalTasks.get(latest.id);
      if (before && latest.listId === INBOX_LIST_ID && latest.sectionId == null && latest.updatedAt === snapshot.updatedAt) {
        stores.tasks.put(stampMeaningfulEdit(latest, { ...latest, listId: before.listId, sectionId: before.sectionId, position: before.position, updatedAt: nowIso() }));
      }
    }
  })
};

function convertListPlacement(request) {
  return readwriteSnapshot(STORE_NAMES, (data, stores) => {
    const { listId, sectionId, destinationId } = request;
    if (!sectionId && !destinationId) throw new Error("Виберіть список-призначення");
    const confirmation = listConversionConfirmation(data.lists, data.sections, data.tasks, request);
    if (!request.confirmation) throw new Error("Відкрийте підтвердження перетворення знову");
    if (JSON.stringify(confirmation.titles) !== JSON.stringify(request.confirmation.titles)) {
      throw new Error("Назва секції або списку змінилася. Відкрийте перетворення знову");
    }
    if (JSON.stringify(confirmation.taskIds) !== JSON.stringify(request.confirmation.taskIds)) {
      throw new Error("Набір завдань для перенесення змінився. Відкрийте перетворення знову");
    }
    if (confirmation.sourceArchived !== request.confirmation.sourceArchived) {
      throw new Error("Стан архіву вихідного списку змінився. Відкрийте перетворення знову");
    }
    const source = confirmation.source;
    const updatedAt = nowIso();
    const content = { title: source.title, description: source.description, customFields: source.customFields || {}, updatedAt };
    let result;
    if (sectionId) {
      const position = Math.max(-1, ...data.lists.filter(list => list.kind === "regular")
        .map(list => Number.isFinite(list.position) ? list.position : -1)) + 1;
      const list = createList({ ...content, position, isListArchived: confirmation.sourceArchived });
      stores.lists.add(list);
      stores.sections.delete(sectionId);
      result = { listId: list.id, sectionId: null };
    } else {
      const position = Math.max(-1, ...listSectionOrder(data.sections, destinationId).map(section => section.position)) + 1;
      const section = createSection({ ...content, listId: destinationId, position });
      stores.sections.add(section);
      stores.lists.delete(listId);
      result = { listId: destinationId, sectionId: section.id };
    }

    const matches = record => matchesListConversion(record, request);
    const moved = data.tasks.filter(matches).sort(compareTasks);
    const positions = new Map(moved.map((task, position) => [task.id, position]));
    const relocateTask = task => {
      const savedSteps = (task.savedSteps || []).map(step => matches(step) ? { ...step, ...result } : step);
      const changed = savedSteps.some((step, index) => step !== task.savedSteps[index]);
      return matches(task) || changed ? { ...task, ...(changed && { savedSteps }),
        ...(matches(task) && result), updatedAt } : task;
    };
    const relocateProject = project => {
      const fixed = matches({ listId: project.defaultListId, sectionId: project.defaultListSectionId });
      const last = !sectionId && project.lastListId === listId;
      return fixed || last ? { ...project, updatedAt,
        ...(fixed && { defaultListId: result.listId, defaultListSectionId: result.sectionId }),
        ...(last && { lastListId: result.listId }) } : project;
    };
    for (const task of data.tasks) {
      const updated = relocateTask(task);
      if (updated !== task) stores.tasks.put(stampMeaningfulEdit(task, positions.has(task.id)
        ? { ...updated, position: positions.get(task.id) } : updated));
    }
    for (const project of data.projects) {
      const updated = relocateProject(project);
      if (updated !== project) stores.projects.put(stampMeaningfulEdit(project, updated));
    }
    for (const entry of data.trash) {
      const entity = entry.type === "project" ? relocateProject(entry.entity) : relocateTask(entry.entity);
      const steps = entry.steps.map(relocateTask);
      if (entity !== entry.entity || steps.some((step, index) => step !== entry.steps[index])) {
        stores.trash.put({ ...entry, entity, steps });
      }
    }
    const defaults = data.settings.find(record => record.id === TASK_DEFAULTS_SETTINGS_ID);
    if (!sectionId && defaults?.todayListId === listId) {
      stores.settings.put({ ...defaults, todayListId: result.listId, updatedAt });
    }
    return result;
  });
}

const sectionDb = {
  applyChanges: ({ sections = [], tasks = [], deletedSectionIds = [], deletedTaskIds = [] }, originals) => {
    const update = (stores, _tx, data) => {
      if (!originals) {
        for (const section of sections) stores.sections.put(section);
        for (const task of tasks) stores.tasks.put(stampMeaningfulEdit(data.tasks.find(item => item.id === task.id), task));
        return;
      }
      const removed = new Set(deletedSectionIds);
      const memberIds = records => records.filter(task => removed.has(task.sectionId)).map(task => task.id).sort();
      if (deletedSectionIds.some(id => !data.sections.some(section => section.id === id))
        || JSON.stringify(memberIds(data.tasks)) !== JSON.stringify(memberIds(originals.tasks))) {
        throw new Error("Секції або їхні завдання змінилися. Відкрийте дію знову");
      }
      const existing = new Set(originals.sections.map(section => section.id));
      const added = sections.filter(section => !existing.has(section.id));
      for (const section of added) {
        validateTaskPlacement(data, section);
        validListSectionTitle(data.sections, section.listId, section.title);
        stores.sections.add(section);
      }
      writeExistingRecords(data.sections, stores.sections, sections.filter(section => existing.has(section.id)),
        originals.sections, "Секція більше не існує");
      writeTaskEdits({ ...data, sections: [...data.sections, ...added] }, stores.tasks, tasks, originals.tasks);
      for (const id of removed) stores.sections.delete(id);
    };
    return deletedTaskIds.length ? moveToTrash({ taskIds: deletedTaskIds, update })
      : readwriteSnapshot(TASK_PLACEMENT_STORES, (data, stores, tx) => update(stores, tx, data));
  },
  editMany: (records, originals) => readwriteSnapshot(["sections"], (data, stores) =>
    writeExistingRecords(data.sections, stores.sections, records, originals, "Секція більше не існує")),
  all: () => appDb.all("sections"),
  put: section => appDb.put("sections", section),
  putMany: sections => transact("sections", "readwrite", (_tx, stores) => {
    for (const section of sections) stores.sections.put(section);
  }),
  deleteAndUnassign: (sectionId, updatedAt) => transact(["sections", "tasks"], "readwrite", (_tx, stores) => {
    const request = stores.tasks.index("by-section").openCursor(IDBKeyRange.only(sectionId));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { stores.sections.delete(sectionId); return; }
      cursor.update(stampMeaningfulEdit(cursor.value, { ...cursor.value, sectionId: null, updatedAt }));
      cursor.continue();
    };
  })
};

const projectDb = {
  all: () => appDb.all("projects"),
  put: project => appDb.put("projects", project),
  edit: (project, before) => readwriteSnapshot(["projects", "lists", "sections"], (data, stores) => {
    const changes = changedFields(before, project);
    if (Object.hasOwn(changes, "lastListId") && project.lastListId) {
      validateTaskPlacement(data, { listId: project.lastListId });
    }
    if ((Object.hasOwn(changes, "defaultListId") || Object.hasOwn(changes, "defaultListSectionId")) && project.defaultListId) {
      validateTaskPlacement(data, { listId: project.defaultListId, sectionId: project.defaultListSectionId });
      Object.assign(changes, { defaultListId: project.defaultListId, defaultListSectionId: project.defaultListSectionId });
    }
    const latest = data.projects.find(record => record.id === project.id);
    if (!latest) throw new Error("Проєкт більше не існує");
    stores.projects.put(stampMeaningfulEdit(latest, { ...latest, ...changes }));
  }),
  editMany: (records, originals) => readwriteSnapshot(["projects"], (data, stores) =>
    writeExistingRecords(data.projects, stores.projects, records, originals, "Проєкт більше не існує")),
  putWithTasks: (project, changed, deletedTaskIds = [], originalProject, originalTasks) => {
    const update = (stores, _tx, data) => {
      if (!originalProject) {
        stores.projects.add(project);
        for (const task of changed) {
          validateTaskPlacement(data, task);
          stores.tasks.add(task);
        }
        return;
      }
      writeExistingRecords(data.projects, stores.projects, [project], [originalProject], "Проєкт більше не існує");
      writeTaskEdits(data, stores.tasks, changed, originalTasks);
    };
    return deletedTaskIds.length ? moveToTrash({ taskIds: deletedTaskIds, update })
      : readwriteSnapshot(["projects", ...TASK_PLACEMENT_STORES], (data, stores, tx) => update(stores, tx, data));
  },
  createFromSteps: (sourceProjectId, project, steps, originals) =>
    readwriteSnapshot(["projects", ...TASK_PLACEMENT_STORES], (data, stores) => {
      if (!data.projects.some(record => record.id === sourceProjectId && record.status === "active")
        || !steps.length || steps.some(step => !data.tasks.some(task => task.id === step.id && task.projectId === sourceProjectId))) {
        throw new Error("Вибрані кроки вже змінилися");
      }
      stores.projects.add(project);
      writeTaskEdits(data, stores.tasks, steps, originals);
    }),
  convertToTask: async (project, choice, updatedAt) => {
    const convert = (stores, data) => {
      if (!data.projects.some(current => current.id === project.id && current.status === "active")) {
        throw new Error("Проєкт уже змінено");
      }
      const plan = projectToTaskChanges(project, data.tasks, choice, updatedAt);
      stores.tasks.add(plan.task);
      for (const updated of plan.updates) stores.tasks.put(stampMeaningfulEdit(data.tasks.find(task => task.id === updated.id), updated));
      stores.projects.delete(project.id);
      return plan;
    };
    if (choice === "delete") {
      let plan;
      await moveToTrash({
        taskIds: records => records.filter(task => task.projectId === project.id).map(task => task.id),
        update: (stores, _tx, data) => { plan = convert(stores, data); }
      });
      return plan;
    }
    return readwriteSnapshot(["projects", "tasks"], (data, stores) => {
      const plan = convert(stores, data);
      for (const id of plan.deletedIds) stores.tasks.delete(id);
      return plan;
    });
  },
  convertTask: (taskId, project) => transact(["projects", "tasks", "lists", "sections"], "readwrite", (tx, stores) => {
    const request = stores.tasks.get(taskId);
    request.onsuccess = () => {
      const task = request.result;
      if (!task || task.status !== "active" || task.projectId) { tx.abort(); return; }
      const snapshot = task.savedSteps ?? [];
      if (!validSavedProjectContent(task)) { tx.abort(); return; }
      const requests = [stores.lists.getAll(), stores.sections.getAll(), stores.tasks.getAll()];
      let remaining = requests.length;
      for (const item of requests) item.onsuccess = () => {
        if (--remaining) return;
        try {
          const steps = restoredProjectSteps(snapshot, project.id, requests[0].result, requests[1].result, requests[2].result);
          stores.projects.add({ ...project, ...restoredProjectLayout(task) });
          for (const step of steps) stores.tasks.add(step);
          stores.tasks.delete(taskId);
        } catch (_error) { tx.abort(); }
      };
    };
  }),
  convertStep: (taskId, sourceProjectId, project, edits) => readwriteSnapshot(["projects", "tasks"], (data, stores) => {
    const step = data.tasks.find(task => task.id === taskId);
    if (!step || step.status !== "active" || step.projectId !== sourceProjectId
      || !data.projects.some(record => record.id === sourceProjectId)) {
      throw new Error("Крок проєкту вже змінився");
    }
    stores.projects.add(project);
    stores.tasks.delete(taskId);
    return { ...step, ...edits };
  }),
  undoConvertedStep: (project, step) => transact(["projects", ...TASK_PLACEMENT_STORES], "readwrite", (tx, stores) => {
    const projectRequest = stores.projects.get(project.id);
    projectRequest.onsuccess = () => {
      if (!projectRequest.result || projectRequest.result.updatedAt !== project.updatedAt) { tx.abort(); return; }
      const sourceRequest = stores.projects.get(step.projectId);
      sourceRequest.onsuccess = () => {
        if (!sourceRequest.result) { tx.abort(); return; }
        const listRequest = stores.lists.get(step.listId);
        const sectionRequest = step.sectionId ? stores.sections.get(step.sectionId) : null;
        const tasksRequest = stores.tasks.getAll();
        tasksRequest.onsuccess = () => {
          if (!listRequest.result || (sectionRequest && sectionRequest.result?.listId !== step.listId)
            || tasksRequest.result.some(task => task.id === step.id || task.projectId === project.id)) { tx.abort(); return; }
          stores.projects.delete(project.id);
          stores.tasks.add(step);
        };
      };
    };
  }),
  putMany: projects => transact("projects", "readwrite", (_tx, stores) => {
    for (const project of projects) stores.projects.put(project);
  }),
  completeManyWithTasks: (projectUpdates, updatedAt, completeTasks) => transact(["projects", "tasks"], "readwrite", (_tx, stores) => {
    const ids = new Set(projectUpdates.map(project => project.id));
    for (const id of ids) {
      const project = stores.projects.get(id);
      project.onsuccess = () => {
        if (project.result) stores.projects.put(stampMeaningfulEdit(project.result, { ...project.result, status: "completed", completedAt: updatedAt, updatedAt }));
      };
    }
    const request = stores.tasks.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const task = cursor.value;
      if (ids.has(task.projectId) && task.status === "active") {
        cursor.update(stampMeaningfulEdit(task, completeTasks
          ? { ...task, status: "completed", completedAt: updatedAt, updatedAt }
          : { ...task, projectId: null, projectSectionId: null, showOutsideProject: false, projectPosition: null, updatedAt }));
      }
      cursor.continue();
    };
  }),
  deleteManyWithTasks: (projectIds, updatedAt, detachTasks) => moveToTrash({ projectIds, detachTasks, deletedAt: updatedAt })
};

function updateAppearanceSettings(changes) {
  return transact("settings", "readwrite", (_tx, stores) => {
    const request = stores.settings.get(APPEARANCE_SETTINGS_ID);
    request.onsuccess = () => {
      const current = request.result;
      const now = new Date().toISOString();
      stores.settings.put({ id: APPEARANCE_SETTINGS_ID, entityVersion: 1, theme: "light", useSystemTheme: true,
        ...current, ...changes, createdAt: current?.createdAt || now, updatedAt: now });
    };
  });
}

function updateWorkflowSettings(changes) {
  return transact("settings", "readwrite", (_tx, stores) => {
    const request = stores.settings.get(WORKFLOW_SETTINGS_ID);
    request.onsuccess = () => {
      const current = request.result;
      const now = new Date().toISOString();
      stores.settings.put({ id: WORKFLOW_SETTINGS_ID, entityVersion: 1, returnOverdueToInbox: false,
        ...current, ...changes, createdAt: current?.createdAt || now, updatedAt: now });
    };
  });
}
const reminderDb = {
  // `change` gets the latest record and returns its new reminder, or undefined to leave the task as is.
  update: (ids, change, { userEdited = false } = {}) => readwriteSnapshot(["tasks"], (data, stores) => {
    const updatedAt = nowIso();
    return data.tasks.filter(task => ids.includes(task.id)).flatMap(task => {
      const reminder = change(task);
      if (reminder === undefined) return [];
      const updated = { ...task, reminder, updatedAt };
      const saved = userEdited ? stampMeaningfulEdit(task, updated) : updated;
      stores.tasks.put(saved);
      return [saved];
    });
  })
};

const settingsDb = {
  projectOverviewSections: () => appDb.get("settings", PROJECT_OVERVIEW_SECTIONS_ID),
  changeProjectOverviewSections: async transform => {
    let result;
    await transact(["settings", "projects"], "readwrite", (tx, stores) => {
      const layoutRequest = stores.settings.get(PROJECT_OVERVIEW_SECTIONS_ID);
      const projectsRequest = stores.projects.getAll();
      projectsRequest.onsuccess = () => {
        const current = layoutRequest.result;
        const projects = projectsRequest.result;
        const existing = validProjectOverviewSections(current?.sections) ? current.sections : [];
        const updated = transform(existing, projects);
        if (!validProjectOverviewSections(updated.sections)) { tx.abort(); return; }
        const keys = new Set(projects.map(project => project.id));
        const sections = updated.sections.map(section => ({
          ...section, projectIds: section.projectIds.filter(id => keys.has(id))
        }));
        const now = nowIso();
        stores.settings.put({ id: PROJECT_OVERVIEW_SECTIONS_ID, entityVersion: 1,
          sections, createdAt: current?.createdAt ?? now, updatedAt: now });
        updated.projects?.forEach((project, index) => {
          if (project !== projects[index]) stores.projects.put(project);
        });
        result = { sections, projects: updated.projects };
      };
    });
    return result;
  },
  todayLayout: date => appDb.get("settings", dayPlanId(date)),
  migrateTodayLayout: () => transact("settings", "readwrite", (_tx, stores) => {
    const request = stores.settings.get(TODAY_LAYOUT_SETTINGS_ID);
    request.onsuccess = () => {
      const legacy = request.result;
      if (!legacy) return;
      const target = dayPlanId(legacy.date);
      if (isValidTodayLayoutShape(legacy)) {
        const existing = stores.settings.get(target);
        existing.onsuccess = () => {
          if (!existing.result) stores.settings.put({ ...legacy, id: target });
          stores.settings.delete(TODAY_LAYOUT_SETTINGS_ID);
        };
      } else stores.settings.delete(TODAY_LAYOUT_SETTINGS_ID);
    };
  }),
  migrateTodayOrder: () => transact(["settings", "tasks"], "readwrite", (_tx, stores) => {
    const marker = stores.settings.get("day-plan-migration");
    marker.onsuccess = () => {
      if (marker.result) return;
      const date = localDateValue();
      const key = dayPlanId(date);
      const plan = stores.settings.get(key);
      plan.onsuccess = () => {
        const records = stores.tasks.getAll();
        records.onsuccess = () => {
          const now = new Date().toISOString();
          if (!plan.result) {
            const visible = visibleProjectTasks(records.result).filter(task => isTaskDueToday(task, date));
            if (visible.some(task => Number.isSafeInteger(task.todayPosition) && task.todayPosition >= 0)) {
              stores.settings.put({ id: key, entityVersion: 1, date, groups: [],
                items: visible.sort(compareTodayTasks).map(task => ({ type: "task", id: task.id })),
                createdAt: now, updatedAt: now });
            }
          }
          stores.settings.put({ id: "day-plan-migration", entityVersion: 1, createdAt: now, updatedAt: now });
        };
      };
    };
  }),
  changeTodayLayoutAndTasks: (expected, layout, date, taskChanges = [], originals = [], afterWrite = null) => {
    const removed = taskChanges.filter(change => change.remove).map(change => change.id);
    const edits = taskChanges.filter(change => !change.remove);
    const update = (stores, _tx, data) => {
      const current = data.settings.find(record => record.id === dayPlanId(date)) || null;
      if (!sameDayPlan(current, expected)) throw new Error("Денне компонування змінилося");
      writeDayPlan(stores.settings, current, layout, date);
      if (edits.length) writeTaskEdits(data, stores.tasks, edits, originals);
      afterWrite?.(data, stores);
    };
    return removed.length ? moveToTrash({ taskIds: removed, update })
      : readwriteSnapshot(edits.length || afterWrite ? [...TASK_PLACEMENT_STORES, "settings"] : ["settings"],
        (data, stores, tx) => update(stores, tx, data));
  },
  saveTodayLayout: (layout, date) => transact("settings", "readwrite", (tx, stores) => {
    if (localDateValue() !== currentLocalDate) throw new Error("Настала нова доба");
    if (layout && (layout.date !== date || !isValidDayPlanShape({ ...layout, id: dayPlanId(date) }))) {
      throw new Error("Денне компонування більше не актуальне");
    }
    const key = dayPlanId(date);
    const request = stores.settings.get(key);
    request.onsuccess = () => {
      if (localDateValue() !== currentLocalDate) { tx.abort(); return; }
      if (!layout) {
        if (request.result?.date === date) stores.settings.delete(key);
        return;
      }
      const now = new Date().toISOString();
      stores.settings.put({ id: key, entityVersion: 1,
        date, groups: layout.groups, items: layout.items,
        createdAt: request.result?.createdAt || now, updatedAt: now });
    };
  }),
  appearance: async () => {
    const settings = await appDb.get("settings", APPEARANCE_SETTINGS_ID);
    return {
      theme: settings?.theme === "dark" ? "dark" : "light",
      useSystemTheme: settings?.useSystemTheme !== false,
      accentPalette: ["open-color", "tailwind"].includes(settings?.accentPalette) ? settings.accentPalette : "classic",
      interfaceAccent: settings?.interfaceAccent
    };
  },
  theme: async () => {
    const settings = await appDb.get("settings", APPEARANCE_SETTINGS_ID);
    return settings?.theme === "dark" ? "dark" : "light";
  },
  setTheme: theme => updateAppearanceSettings({ theme: theme === "dark" ? "dark" : "light" }),
  setUseSystemTheme: useSystemTheme => updateAppearanceSettings({ useSystemTheme: useSystemTheme === true }),
  setInterfaceAccent: interfaceAccent => updateAppearanceSettings({ interfaceAccent }),
  todayListId: async () => {
    const settings = await appDb.get("settings", TASK_DEFAULTS_SETTINGS_ID);
    return typeof settings?.todayListId === "string" ? settings.todayListId : null;
  },
  setTodayListId: listId => readwriteSnapshot(["lists", "settings"], (data, stores) => {
    validateTaskPlacement(data, { listId });
    const current = data.settings.find(record => record.id === TASK_DEFAULTS_SETTINGS_ID);
    const now = nowIso();
    stores.settings.put({ ...current, id: TASK_DEFAULTS_SETTINGS_ID, entityVersion: 1,
      todayListId: listId, createdAt: current?.createdAt || now, updatedAt: now });
  }),
  returnOverdueToInbox: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return settings?.returnOverdueToInbox === true;
  },
  searchActiveListsFirst: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return settings?.searchActiveListsFirst !== false;
  },
  setSearchActiveListsFirst: enabled => updateWorkflowSettings({ searchActiveListsFirst: enabled }),
  showEarliestGroupTime: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return settings?.showEarliestGroupTime !== false;
  },
  setShowEarliestGroupTime: enabled => updateWorkflowSettings({ showEarliestGroupTime: enabled }),
  taskDescriptionExpanded: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return settings?.taskDescriptionExpanded !== false;
  },
  setTaskDescriptionExpanded: enabled => updateWorkflowSettings({ taskDescriptionExpanded: enabled }),
  inboxContinuousAdd: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return settings?.inboxContinuousAdd === true;
  },
  setInboxContinuousAdd: enabled => updateWorkflowSettings({ inboxContinuousAdd: enabled }),
  todayTaskCreationMode: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return TODAY_TASK_CREATION_MODES.includes(settings?.todayTaskCreationMode) ? settings.todayTaskCreationMode : "sun";
  },
  setTodayTaskCreationMode: mode => updateWorkflowSettings({ todayTaskCreationMode: mode }),
  reminderTime: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return normalizeReminderTime(settings?.reminderTime);
  },
  setReminderTime: time => readwriteSnapshot(["settings", "tasks"], (data, stores) => {
    const current = data.settings.find(record => record.id === WORKFLOW_SETTINGS_ID);
    const previous = normalizeReminderTime(current?.reminderTime);
    const updatedAt = nowIso();
    stores.settings.put({ id: WORKFLOW_SETTINGS_ID, entityVersion: 1, returnOverdueToInbox: false, ...current,
      reminderTime: time, createdAt: current?.createdAt || updatedAt, updatedAt });
    for (const task of data.tasks) {
      if (!task.reminder) continue;
      const reminder = rebasedReminder(task, previous, time, Date.now());
      if (reminder !== task.reminder) stores.tasks.put({ ...task, reminder, updatedAt });
    }
  }),
  projectPreview: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return settings?.projectPreview === true;
  },
  setProjectPreview: enabled => updateWorkflowSettings({ projectPreview: enabled === true }),
  showCompletedProjects: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return settings?.showCompletedProjects === true;
  },
  setShowCompletedProjects: enabled => updateWorkflowSettings({ showCompletedProjects: enabled === true }),
  listArchiveExpansion: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return {
      mainMenu: settings?.mainMenuArchiveExpanded === true,
      allLists: settings?.allListsArchiveExpanded === true,
      listPicker: settings?.listPickerArchiveExpanded === true
    };
  },
  allListsColumns: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return [1, 2, 3, 4, 5].includes(settings?.allListsColumns) ? settings.allListsColumns : 0;
  },
  setAllListsColumns: count => updateWorkflowSettings({ allListsColumns: count }),
  allListsView: async () => {
    const settings = await appDb.get("settings", WORKFLOW_SETTINGS_ID);
    return settings?.allListsView === "active-left" ? "active-left" : "stacked";
  },
  setAllListsView: view => updateWorkflowSettings({ allListsView: view }),
  setListArchiveExpansion: (field, expanded) => updateWorkflowSettings({ [field]: expanded }),
  setReturnOverdueToInbox: enabled => updateWorkflowSettings({ returnOverdueToInbox: enabled === true }),
  startScreen: async () => {
    const settings = await appDb.get("settings", NAVIGATION_SETTINGS_ID);
    return START_SCREEN_IDS.includes(settings?.startScreen) ? settings.startScreen : "inbox";
  },
  calendarRange: async () => {
    const settings = await appDb.get("settings", CALENDAR_RANGE_SETTINGS_ID);
    return CALENDAR_RANGE_MODES.includes(settings?.mode) ? settings.mode : "month";
  },
  setCalendarRange: async mode => {
    const diagnosticOp = typeof diagnostics === "undefined" ? null : diagnostics.context();
    const current = await appDb.get("settings", CALENDAR_RANGE_SETTINGS_ID);
    const put = diagnosticOp ? diagnostics.bind(diagnosticOp, appDb.put) : appDb.put;
    const now = new Date().toISOString();
    await put("settings", { id: CALENDAR_RANGE_SETTINGS_ID, entityVersion: 1,
      mode: CALENDAR_RANGE_MODES.includes(mode) ? mode : "month",
      createdAt: current?.createdAt || now, updatedAt: now });
  },
  setStartScreen: async startScreen => {
    const diagnosticOp = typeof diagnostics === "undefined" ? null : diagnostics.context();
    const current = await appDb.get("settings", NAVIGATION_SETTINGS_ID);
    const put = diagnosticOp ? diagnostics.bind(diagnosticOp, appDb.put) : appDb.put;
    const now = new Date().toISOString();
    await put("settings", {
      id: NAVIGATION_SETTINGS_ID,
      entityVersion: 1,
      startScreen: START_SCREEN_IDS.includes(startScreen) ? startScreen : "inbox",
      createdAt: current?.createdAt || now,
      updatedAt: now
    });
  },
  backupNaming: async () => {
    const settings = await appDb.get("settings", BACKUP_NAMING_SETTINGS_ID);
    return {
      prefix: typeof settings?.prefix === "string" && settings.prefix.trim() ? settings.prefix : "Dimstasks",
      nextVersion: Number.isSafeInteger(settings?.nextVersion) && settings.nextVersion > 0 ? settings.nextVersion : 1
    };
  },
  setBackupNaming: async (prefix, nextVersion) => {
    const diagnosticOp = typeof diagnostics === "undefined" ? null : diagnostics.context();
    const current = await appDb.get("settings", BACKUP_NAMING_SETTINGS_ID);
    const put = diagnosticOp ? diagnostics.bind(diagnosticOp, appDb.put) : appDb.put;
    const now = new Date().toISOString();
    await put("settings", {
      id: BACKUP_NAMING_SETTINGS_ID,
      entityVersion: 1,
      prefix: typeof prefix === "string" && prefix.trim() ? prefix : "Dimstasks",
      nextVersion: Number.isSafeInteger(nextVersion) && nextVersion > 0 ? nextVersion : 1,
      createdAt: current?.createdAt || now,
      updatedAt: now
    });
  }
};


function sameDayPlan(first, second) {
  const shape = value => value ? JSON.stringify({ date: value.date, groups: value.groups, items: value.items }) : null;
  return shape(first) === shape(second);
}

function writeDayPlan(store, current, layout, date) {
  if (localDateValue() !== currentLocalDate) throw new Error("Настала нова доба");
  const id = dayPlanId(date);
  if (!layout) {
    if (current) store.delete(id);
    return null;
  }
  if (layout.date !== date || !isValidDayPlanShape({ ...layout, id })) {
    throw new Error("Денне компонування більше не актуальне");
  }
  const now = new Date().toISOString();
  const record = { id, entityVersion: 1, date, groups: layout.groups, items: layout.items,
    createdAt: current?.createdAt || now, updatedAt: now };
  store.put(record);
  return record;
}

async function readwriteSnapshot(names, action, readNames = names) {
  let result, failure;
  try {
    await transact(names, "readwrite", (tx, stores) => {
      const data = {};
      let pending = readNames.length;
      for (const name of readNames) {
        const request = stores[name].getAll();
        request.onsuccess = () => {
          data[name] = request.result;
          if (--pending) return;
          try { result = action(data, stores, tx); }
          catch (error) { failure = error; tx.abort(); }
        };
      }
    });
  } catch (error) { throw failure || error; }
  return result;
}

function moveToTrash({ taskIds = [], projectIds = [], detachTasks = false, deletedAt = nowIso(), update }) {
  const selectedProjects = new Set(projectIds);
  return readwriteSnapshot(STORE_NAMES, (data, stores, tx) => {
    const selectedTasks = new Set(typeof taskIds === "function" ? taskIds(data.tasks) : taskIds);
    const deletedProjects = data.projects.filter(project => selectedProjects.has(project.id));
    const projectIds = new Set(deletedProjects.map(project => project.id));
    const deletedTasks = data.tasks.filter(task => selectedTasks.has(task.id) || !detachTasks && projectIds.has(task.projectId));
    const removedIds = new Set(deletedTasks.map(task => task.id));
    const plans = data.settings.filter(record => record.id.startsWith("day-plan:") && isValidDayPlanShape(record));
    const overview = data.settings.find(record => record.id === PROJECT_OVERVIEW_SECTIONS_ID);
    const makeEntry = (type, entity, steps = []) => {
      const ids = new Set(type === "project" ? steps.map(step => step.id) : [entity.id]);
      const dayPlacements = plans.flatMap(plan => {
        const groups = plan.groups.filter(group => group.taskIds.some(id => ids.has(id)))
          .map(group => ({ ...group, taskIds: group.taskIds.filter(id => ids.has(id)),
            removed: group.taskIds.every(id => removedIds.has(id)) }));
        const groupIds = new Set(groups.map(group => group.id));
        const items = plan.items.flatMap((item, index) =>
          (item.type === "group" ? groupIds.has(item.id) : ids.has(item.id)) ? [{ ...item, index }] : []);
        return items.length ? [{ date: plan.date, groups, items }] : [];
      });
      const projectSection = type === "project" ? overview?.sections.find(section => section.projectIds.includes(entity.id)) : null;
      const sourceTitle = type === "step" ? data.projects.find(project => project.id === entity.projectId)?.title
        : entity.listId === INBOX_LIST_ID ? "Нові" : data.lists.find(list => list.id === entity.listId)?.title;
      return { id: crypto.randomUUID(), type, entity, steps, sourceTitle: sourceTitle || "",
        createdAt: deletedAt, updatedAt: deletedAt, dayPlacements, overviewSectionId: projectSection?.id ?? null };
    };
    const entries = deletedProjects.map(project => makeEntry("project", project, deletedTasks.filter(task => task.projectId === project.id)));
    for (const task of deletedTasks) {
      if (!projectIds.has(task.projectId)) entries.push(makeEntry(task.projectId ? "step" : "task", task));
    }
    update?.(stores, tx, data);
    for (const entry of entries) stores.trash.add(entry);
    for (const task of deletedTasks) stores.tasks.delete(task.id);
    for (const project of deletedProjects) stores.projects.delete(project.id);
    if (detachTasks) for (const task of data.tasks) {
      if (projectIds.has(task.projectId) && !removedIds.has(task.id)) stores.tasks.put(stampMeaningfulEdit(task, { ...detachTrashStep(task), updatedAt: deletedAt }));
    }
    for (const plan of plans) {
      const groups = plan.groups.map(group => ({ ...group, taskIds: group.taskIds.filter(id => !removedIds.has(id)) }))
        .filter(group => group.taskIds.length);
      const groupIds = new Set(groups.map(group => group.id));
      const items = plan.items.filter(item => item.type === "group" ? groupIds.has(item.id) : !removedIds.has(item.id));
      if (items.length !== plan.items.length || groups.some((group, index) => group.taskIds.length !== plan.groups[index]?.taskIds.length)) {
        if (items.length) stores.settings.put({ ...plan, groups, items, updatedAt: deletedAt });
        else stores.settings.delete(plan.id);
      }
    }
    if (overview?.sections.some(section => section.projectIds.some(id => projectIds.has(id)))) {
      const sections = overview.sections.map(section => ({ ...section, projectIds: section.projectIds.filter(id => !projectIds.has(id)) }));
      stores.settings.put({ ...overview, sections, updatedAt: deletedAt });
    }
    return entries.map(entry => entry.id);
  }, ["tasks", "projects", "settings", "lists", "sections"]);
}

function restoreTrashPlacements(entries, data, stores, restoredTasks, projects, { toGroup, recreateGroups }) {
  const now = nowIso();
  const current = new Map(data.settings.map(record => [record.id, record]));
  const visible = visibleProjectTasks([...data.tasks, ...restoredTasks], projects);
  for (const date of new Set(entries.flatMap(entry => entry.dayPlacements.map(placement => placement.date)))) {
    const id = dayPlanId(date);
    const plan = current.get(id);
    const groups = (plan?.groups || []).map(group => ({ ...group, taskIds: [...group.taskIds] }));
    const items = [...(plan?.items || [])];
    const placements = entries.flatMap(entry => entry.dayPlacements.filter(placement => placement.date === date));
    const eligible = new Set(visible.filter(task => isTaskInDayPlan(task, date, localDateValue())).map(task => task.id));
    for (const placement of placements) for (const item of placement.items) {
      const itemToInsert = { type: item.type, id: item.id };
      if (item.type === "group") {
        const original = placement.groups.find(group => group.id === item.id);
        const ids = original.taskIds.filter(id => eligible.has(id));
        if (!ids.length) continue;
        const existing = toGroup && groups.find(group => group.id === item.id);
        if (existing) { existing.taskIds.push(...ids.filter(id => !existing.taskIds.includes(id))); continue; }
        const colorTaken = groups.some(group => group.color === original.color);
        if (toGroup && recreateGroups && original.removed && !colorTaken) {
          const { removed, ...group } = original;
          groups.push({ ...group, taskIds: ids });
        } else {
          for (const taskId of ids.filter(id => !items.some(item => item.type === "task" && item.id === id))) {
            items.push({ type: "task", id: taskId });
          }
          continue;
        }
      }
      if (itemToInsert.type === "task" && !eligible.has(itemToInsert.id)) continue;
      if (!items.some(item => item.type === itemToInsert.type && item.id === itemToInsert.id)) {
        items.splice(Math.min(item.index, items.length), 0, itemToInsert);
      }
    }
    if (items.length) stores.settings.put({ id, date, entityVersion: 1, groups, items,
      createdAt: plan?.createdAt || now, updatedAt: now });
  }
  const overview = current.get(PROJECT_OVERVIEW_SECTIONS_ID);
  const membership = entries.filter(entry => entry.type === "project" && entry.overviewSectionId);
  if (overview && membership.length) {
    const assigned = new Set(overview.sections.flatMap(section => section.projectIds));
    const sections = overview.sections.map(section => ({ ...section, projectIds: [...section.projectIds,
      ...membership.filter(entry => entry.overviewSectionId === section.id && !assigned.has(entry.entity.id)).map(entry => entry.entity.id)] }));
    stores.settings.put({ ...overview, sections, updatedAt: now });
  }
}

const trashDb = {
  restore: (ids, { standalone = false, toGroup = true, recreateGroups = false } = {}) =>
    readwriteSnapshot(STORE_NAMES, (data, stores) => {
      const { entries, restoredProjects, restoredTasks, projects } = planTrashRestore(data, ids, { standalone });
      for (const project of restoredProjects) stores.projects.add(project);
      for (const task of restoredTasks) stores.tasks.add(task);
      restoreTrashPlacements(entries, data, stores, restoredTasks, projects, { toGroup, recreateGroups });
      for (const entry of entries) stores.trash.delete(entry.id);
    }),
  inspect: () => readwriteSnapshot(["settings", "trash"], (data, stores) => {
    const days = trashRetention(data.settings);
    const now = Date.now();
    const entries = data.trash.filter(entry => {
      if (trashExpiresAt(entry, days) > now) return true;
      stores.trash.delete(entry.id);
      return false;
    }).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return { days, entries };
  }),
  remove: ids => transact("trash", "readwrite", (_tx, stores) => {
    for (const id of ids) stores.trash.delete(id);
  }),
  setRetention: (days, confirmedIds = []) => readwriteSnapshot(["settings", "trash"], (data, stores) => {
    if (!TRASH_RETENTION_DAYS.includes(days)) throw new Error("Некоректний строк зберігання");
    const now = Date.now();
    const previous = trashRetention(data.settings);
    const expired = data.trash.filter(entry => trashExpiresAt(entry, previous) <= now);
    const removed = data.trash.filter(entry => trashExpiresAt(entry, previous) > now && trashExpiresAt(entry, days) <= now);
    const confirmed = new Set(confirmedIds);
    if (removed.some(entry => !confirmed.has(entry.id))) return removed.map(entry => entry.id);
    for (const entry of [...expired, ...removed]) stores.trash.delete(entry.id);
    const updatedAt = new Date(now).toISOString();
    const record = data.settings.find(record => record.id === TRASH_RETENTION_ID);
    stores.settings.put({ id: TRASH_RETENTION_ID, entityVersion: 1, days, createdAt: record?.createdAt || updatedAt, updatedAt });
    return [];
  })
};
