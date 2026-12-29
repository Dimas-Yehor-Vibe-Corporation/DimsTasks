const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const model = ["model.js", "reminder-model.js", "recurrence.js", "attention-model.js"]
  .map(name => fs.readFileSync(path.join(__dirname, "..", "src", "js", name), "utf8")).join("\n");
const importExport = fs.readFileSync(path.join(__dirname, "..", "src", "js", "import-export.js"), "utf8");
const context = vm.createContext({
  crypto: { randomUUID: () => "generated-id" },
  INBOX_LIST_ID: "inbox",
  DB_VERSION: 4,
  CALENDAR_RANGE_MODES: ["month", "3-weeks", "2-weeks", "1-week"],
  STORE_NAMES: ["lists", "sections", "projects", "tasks", "settings", "trash"],
  appDb: {},
  Blob,
  URL: { createObjectURL: () => "blob:test", revokeObjectURL: () => {} },
  document: { createElement: () => ({ click() {} }) }
});
vm.runInContext(`${model}\n${importExport}\nthis.backup = { parseBackup, readBackup, validateBackupData, mergeBackupData, completeBackupFields, backupFileName, withBackupNaming, preserveBackupNaming, normalizeBackupTodayLayout, prepareBackup, BACKUP_FORMAT_VERSION };`, context);
const { parseBackup, readBackup, validateBackupData, mergeBackupData, completeBackupFields, backupFileName, withBackupNaming, preserveBackupNaming, normalizeBackupTodayLayout, prepareBackup, BACKUP_FORMAT_VERSION } = context.backup;
const { assignProjectsToOverviewSection } = vm.runInContext("({ assignProjectsToOverviewSection })", context);
const file = (value, name) => ({ name, text: async () => JSON.stringify(value) });
const stamp = "2026-01-01T00:00:00.000Z";
const base = id => ({ id, entityVersion: 1, createdAt: stamp, updatedAt: stamp, customFields: {} });
test("list and day-plan accent IDs survive backup export and import", async () => {
  const colors = ["brown", "sand", "blue"];
  const data = {
    lists: [
      { ...base("inbox"), title: "Нові", kind: "inbox", isListArchived: false, position: 0 },
      ...colors.map((accentColor, position) => ({
        ...base(accentColor), title: accentColor, kind: "regular", isListArchived: false, position: position + 1,
        customFields: { accentColor }
      }))
    ],
    sections: [], projects: [], tasks: [], settings: [], trash: []
  };
  const isolated = vm.createContext({
    ...context, appDb: { exportAll: async () => data }
  });
  const plans = vm.runInContext(`${model}\n${importExport}\n
    [backupLocalDate(), nextLocalDate()].map(date => {
      const records = ["gray", "sand"].map(id => createTask({ id: id + date, title: id, dueDate: date }));
      const gray = createTodayGroup(null, records, date, "#607D8B", [records[0].id], "gray");
      const plan = createTodayGroup(gray, records, date, "sand", [records[1].id], "sand");
      return { records, plan };
    })
  `, isolated);
  for (const { records, plan } of plans) {
    data.tasks.push(...records);
    data.settings.push({ ...base(`day-plan:${plan.date}`), ...plan });
  }
  const restored = await vm.runInContext(
    "prepareBackup().then(({ blob }) => parseBackup(blob))", isolated
  );
  assert.deepEqual(Array.from(restored.lists.filter(list => list.kind === "regular"),
    list => list.customFields.accentColor), colors);
  const restoredPlans = restored.settings.filter(record => record.id.startsWith("day-plan:"));
  assert.equal(restoredPlans.length, 2);
  for (const plan of restoredPlans) {
    assert.deepEqual(Array.from(plan.groups, group => group.color), ["#607D8B", "sand"]);
  }
});

test("overview section assignments are exclusive, support moving to the root, and expand the target", () => {
  const one = { id: "one", title: "Один", collapsed: false, projectIds: ["a", "b"] };
  const two = { id: "two", title: "Два", collapsed: true, projectIds: ["c"] };
  const initial = [one, two];
  const moved = assignProjectsToOverviewSection(initial, new Set(["b", "c"]), "two");
  assert.equal(JSON.stringify(moved), JSON.stringify([
    { ...one, projectIds: ["a"] }, { ...two, collapsed: false, projectIds: ["c", "b"] }
  ]));
  const root = assignProjectsToOverviewSection(moved, new Set(["b"]), null);
  assert.equal(JSON.stringify(root[1].projectIds), '["c"]');
  assert.equal(assignProjectsToOverviewSection(initial, new Set(["a"]), "missing"), initial);
});

test("overview section backup retains grouping and rejects duplicate memberships", async () => {
  const sections = [{ id: "work", title: "Робота", collapsed: true, projectIds: ["p"], accentColor: "blue" }];
  const record = { ...base("project-overview-sections"), sections };
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks",
    formatVersion: BACKUP_FORMAT_VERSION, data: { ...data, settings: [...data.settings, record] } };
  const restored = await parseBackup(file(payload));
  assert.equal(JSON.stringify(restored.settings.at(-1).sections), JSON.stringify(sections));
  const legacySection = { ...sections[0] };
  delete legacySection.accentColor;
  const legacy = await parseBackup(file({ ...payload, formatVersion: 36, data: {
    ...payload.data, settings: [...data.settings, { ...record, sections: [legacySection] }]
  } }));
  assert.deepEqual(JSON.parse(JSON.stringify(legacy.settings.at(-1).sections)), [legacySection]);
  const clearedSection = { ...sections[0], accentColor: null };
  const cleared = await parseBackup(file({ ...payload, data: {
    ...payload.data, settings: [...data.settings, { ...record, sections: [clearedSection] }]
  } }));
  assert.deepEqual(JSON.parse(JSON.stringify(cleared.settings.at(-1).sections)), [clearedSection]);
  sections.push({ id: "other", title: "Інше", collapsed: false, projectIds: ["p"] });
  await assert.rejects(parseBackup(file(payload)), /Некоректні секції/);
});

const data = {
  trash: [],
  lists: [{ ...base("inbox"), title: "Інбокс", description: "", kind: "inbox", isListArchived: false, position: 0 }],
  sections: [], projects: [],
  tasks: [{ ...base("late"), listId: "inbox", sectionId: null, projectId: null, title: "Пізно", description: "", status: "active", completedAt: null, dueDate: null, dueTime: null, position: 0, todayPosition: 2, projectPosition: null, returnedToInboxAt: "2026-01-02T00:00:00.000Z" }],
  settings: [{ ...base("appearance"), theme: "dark", useSystemTheme: false }, { ...base("workflow"), returnOverdueToInbox: true }, { ...base("navigation"), startScreen: "projects" }]
};

test("backup retains project step visibility and accepts older backups without the flag", async () => {
  const { createProject, createTask } = vm.runInContext("({ createProject, createTask })", context);
  const project = createProject({ id: "project", title: "Проєкт" });
  const step = createTask({ id: "step", projectId: project.id, projectPosition: 0, title: "Крок", showOutsideProject: true });
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION,
    data: { ...structuredClone(data), projects: [project], tasks: [step] } };
  assert.equal((await parseBackup(file(payload))).tasks[0].showOutsideProject, true);
  step.showOutsideProject = 1;
  await assert.rejects(parseBackup(file(payload)), /Некоректне завдання/);
  delete step.showOutsideProject;
  const legacy = await parseBackup(file({ ...payload, formatVersion: 29 }));
  assert.equal(createTask(legacy.tasks[0]).showOutsideProject, false);
});

test("backup preserves saved project sections and rejects invalid section references", async () => {
  const current = completeBackupFields(structuredClone(data));
  const task = current.tasks[0];
  task.savedProjectLayout = { projectSections: [{ id: "work", title: "Робота", collapsed: true }],
    unsectionedPosition: 1, unsectionedCollapsed: false, unsectionedHidden: false };
  task.savedSteps = [{ title: "Крок", description: "", status: "active", listId: "inbox",
    sectionId: null, projectSectionId: "work", showOutsideProject: true }];
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current };
  const restored = (await parseBackup(file(payload))).tasks[0];
  assert.deepEqual(JSON.parse(JSON.stringify(restored.savedProjectLayout)), task.savedProjectLayout);
  assert.deepEqual(JSON.parse(JSON.stringify(restored.savedSteps)), task.savedSteps);
  task.savedSteps[0].showOutsideProject = "true";
  await assert.rejects(parseBackup(file(payload)), /Некоректне завдання/);
  task.savedSteps[0].showOutsideProject = true;
  task.savedSteps[0].projectSectionId = "missing";
  await assert.rejects(parseBackup(file(payload)), /Некоректне завдання/);
  delete task.savedSteps[0].projectSectionId;
  task.savedProjectLayout.projectSections.push({ ...task.savedProjectLayout.projectSections[0] });
  await assert.rejects(parseBackup(file(payload)), /Некоректне завдання/);
  delete task.savedProjectLayout;
  const legacy = (await parseBackup(file({ ...payload, formatVersion: 26 }))).tasks[0];
  assert.equal(legacy.savedProjectLayout ?? null, null);
  assert.equal(legacy.savedSteps[0].title, "Крок");
});

test("manual Today date survives backup and older format defaults safely", async () => {
  const current = structuredClone(data);
  current.tasks[0].addedToTodayDate = "2026-11-16";
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current };
  assert.equal((await parseBackup(file(payload))).tasks[0].addedToTodayDate, "2026-11-16");
  current.tasks[0].addedToTodayDate = "bad-date";
  await assert.rejects(parseBackup(file(payload)), /Некоректне завдання/);
  delete current.tasks[0].addedToTodayDate;
  assert.equal((await parseBackup(file({ ...payload, formatVersion: 23 }))).tasks[0].addedToTodayDate, null);
});

test("project root visibility survives backup and older backups default to visible", async () => {
  const current = structuredClone(data);
  current.projects.push({ ...base("project"), title: "Проєкт", goal: "", description: "", status: "active", dueDate: null, dueTime: null, showCountdown: false, lastListId: null, defaultListId: null, addNewTasksFirst: false, unsectionedCollapsed: false, unsectionedHidden: true, unsectionedPosition: 0, projectSections: [], completedAt: null, position: 0 });
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current };
  assert.equal((await parseBackup(file(payload))).projects[0].unsectionedHidden, true);
  current.projects[0].unsectionedPosition = 2;
  assert.equal((await parseBackup(file(payload))).projects[0].unsectionedPosition, 2);
  current.projects[0].unsectionedPosition = -1;
  await assert.rejects(parseBackup(file(payload)), /Некоректний проєкт/);
  current.projects[0].unsectionedPosition = 0;
  const olderPosition = await parseBackup(file({ ...payload, formatVersion: 24,
    data: { ...current, projects: current.projects.map(({ unsectionedPosition, ...project }) => project) } }));
  assert.equal(olderPosition.projects[0].unsectionedPosition, 0);
  current.projects[0].unsectionedHidden = "true";
  await assert.rejects(parseBackup(file(payload)), /Некоректний проєкт/);
  delete current.projects[0].unsectionedHidden;
  assert.equal((await parseBackup(file({ ...payload, formatVersion: 22 }))).projects[0].unsectionedHidden, false);
});

test("section collapse survives backup and older sections default to expanded", async () => {
  const current = structuredClone(data);
  current.lists.push({ ...base("work"), title: "Робота", description: "", kind: "regular", isListArchived: false, position: 1 });
  current.sections.push({ ...base("section"), listId: "work", title: "План", description: "", position: 0, collapsed: true });
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current };
  assert.equal((await parseBackup(file(payload))).sections[0].collapsed, true);
  current.sections[0].collapsed = "true";
  await assert.rejects(parseBackup(file(payload)), /Некоректна секція/);
  delete current.sections[0].collapsed;
  assert.equal((await parseBackup(file({ ...payload, formatVersion: 19 }))).sections[0].collapsed, false);
});

test("project sections survive backup and broken step references are rejected", async () => {
  const current = structuredClone(data);
  current.projects.push({ ...base("project"), title: "Проєкт", goal: "", description: "", status: "active", dueDate: null, dueTime: null, showCountdown: false, lastListId: null, defaultListId: null, addNewTasksFirst: false, unsectionedHidden: false, unsectionedPosition: 0, projectSections: [{ id: "phase", title: "Етап", collapsed: true }], completedAt: null, position: 0 });
  current.tasks[0].projectId = "project";
  current.tasks[0].projectSectionId = "phase";
  current.tasks[0].projectPosition = 0;
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current };
  assert.equal((await parseBackup(file(payload))).tasks[0].projectSectionId, "phase");
  current.tasks[0].projectSectionId = "missing";
  await assert.rejects(parseBackup(file(payload)), /Порушений зв’язок завдання/);
  current.tasks[0].projectSectionId = "phase";
  const old = await parseBackup(file({ ...payload, formatVersion: 20, data: { ...current, projects: current.projects.map(({ projectSections, ...project }) => project), tasks: current.tasks.map(({ projectSectionId, ...task }) => task) } }));
  assert.equal(old.projects[0].projectSections.length, 0);
  assert.equal(old.tasks[0].projectSectionId, null);
});

test("calendar range survives backup and invalid modes are rejected", async () => {
  const current = structuredClone(data);
  current.settings.push({ ...base("calendar-range"), mode: "2-weeks" });
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current };
  const restored = await parseBackup(file(payload));
  assert.equal(restored.settings.find(record => record.id === "calendar-range")?.mode, "2-weeks");
  current.settings.at(-1).mode = "bad";
  await assert.rejects(parseBackup(file(payload)), /Некоректне налаштування/);
  const older = await parseBackup(file({ ...payload, formatVersion: 18, data }));
  assert.equal(older.settings.some(record => record.id === "calendar-range"), false);
});

test("backup preserves saved steps and rejects malformed snapshots", async () => {
  const snapshot = [{ title: "Крок", description: "Увесь\nопис", status: "active", listId: "deleted-list", sectionId: "deleted-section" }];
  const current = structuredClone(data);
  current.tasks[0].savedSteps = snapshot;
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current }));
  assert.deepEqual(JSON.parse(JSON.stringify(restored.tasks[0].savedSteps)), snapshot);
  current.tasks[0].savedSteps = [{ ...snapshot[0], description: 42 }];
  await assert.rejects(parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current })), /Некоректне завдання/);
  const legacy = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 17, data }));
  assert.deepEqual(Array.from(legacy.tasks[0].savedSteps), []);
});

test("backup preserves the inbox continuous-add preference and validates its type", async () => {
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION };
  const withPreference = inboxContinuousAdd => {
    const settings = data.settings.map(record => record.id === "workflow" ? { ...record, inboxContinuousAdd } : record);
    return { ...payload, data: { ...data, settings } };
  };
  for (const enabled of [true, false]) {
    const restored = await parseBackup(file(withPreference(enabled)));
    assert.equal(restored.settings.find(record => record.id === "workflow").inboxContinuousAdd, enabled);
  }
  await assert.rejects(parseBackup(file(withPreference("true"))), /workflow/);
});

test("current backup round-trip parser preserves appearance, workflow, and return marker", async () => {
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data }));
  assert.equal(restored.settings[0].useSystemTheme, false);
  assert.equal(restored.settings[1].returnOverdueToInbox, true);
  assert.equal(restored.settings[2].startScreen, "projects");
  assert.equal(restored.tasks[0].returnedToInboxAt, data.tasks[0].returnedToInboxAt);
  assert.equal(restored.tasks[0].todayPosition, 2);
});

test("project fixed list survives format 14 and format 13 defaults to automatic", async () => {
  const current = structuredClone(data);
  current.lists.push({ ...base("work"), title: "Робота", description: "", kind: "regular", isListArchived: false, position: 1 });
  current.projects.push({ ...base("project"), title: "Проєкт", goal: "", description: "", status: "active", dueDate: null, dueTime: null, showCountdown: false, lastListId: "inbox", defaultListId: "work", addNewTasksFirst: true, unsectionedHidden: false, unsectionedPosition: 0, completedAt: null, position: 0 });
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current }));
  assert.equal(restored.projects[0].defaultListId, "work");
  delete current.projects[0].defaultListId;
  const older = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 13, data: current }));
  assert.equal(older.projects[0].defaultListId, null);
});

test("format 14 remains importable without a daily layout", async () => {
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 14, data }));
  assert.equal(restored.settings.some(record => record.id.startsWith("day-plan:")), false);
});

test("format 15 keeps its daily groups on their original date", async () => {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const old = structuredClone(data);
  old.tasks[0].dueDate = date;
  old.settings.push({ ...base("today-layout"), date,
    groups: [{ id: "green", color: "#2D9E6B", collapsed: true, taskIds: ["late"] }],
    items: [{ type: "group", id: "green" }] });
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 15, data: old }));
  assert.equal(restored.settings.find(record => record.id === `day-plan:${date}`).groups[0].title, null);
});

test("format 17 preserves separate ungrouped plans for two dates", async () => {
  const current = structuredClone(data);
  current.tasks[0].dueDate = "2026-10-27";
  current.settings.push({ ...base("day-plan:2026-10-26"), date: "2026-10-26", groups: [], items: [] });
  current.settings.push({ ...base("day-plan:2026-10-27"), date: "2026-10-27", groups: [], items: [{ type: "task", id: "late" }] });
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current }));
  assert.equal(restored.settings.filter(record => record.id.startsWith("day-plan:")).length, 2);
  assert.deepEqual(Array.from(restored.settings.find(record => record.id === "day-plan:2026-10-27").items, item => item.id), ["late"]);
});

test("a dragged day plan retains both orders through backup parsing for each date", async () => {
  const { moveDayPlanTaskBlock } = vm.runInContext("({ moveDayPlanTaskBlock })", context);
  const current = structuredClone(data);
  const dates = ["2026-10-26", "2026-10-27"];
  const expected = dates.map((date, index) => {
    const visible = ["a", "b", "c", "d"].map((letter, position) => ({
      ...current.tasks[0], id: letter + index, dueDate: date, position, todayPosition: null
    }));
    current.tasks.push(...visible);
    const group = { id: "blue", title: "Робота", color: "#3A7BD5", collapsed: false, taskIds: ["b" + index, "d" + index] };
    const plan = { date, groups: [group], items: [
      { type: "task", id: "c" + index }, { type: "group", id: "blue" }, { type: "task", id: "a" + index }
    ] };
    return { ...base(`day-plan:${date}`), ...moveDayPlanTaskBlock(plan, visible, date, ["a" + index], "blue", "task", "d" + index) };
  });
  current.settings.push(...expected);
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current }));
  for (const plan of expected) {
    const actual = restored.settings.find(record => record.id === plan.id);
    assert.equal(JSON.stringify(actual.items), JSON.stringify(plan.items));
    assert.equal(JSON.stringify(actual.groups), JSON.stringify(plan.groups));
  }
});

test("current plan keeps its date and loses missing or invisible references", async () => {
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const current = structuredClone(data);
  current.tasks[0].dueDate = date;
  current.tasks.push({ ...current.tasks[0], id: "hidden", status: "completed" });
  current.settings.push({ ...base(`day-plan:${date}`), date,
    groups: [{ id: "green", color: "#2D9E6B", title: "Мої справи", collapsed: false, taskIds: ["late", "hidden", "missing"] }],
    items: [{ type: "group", id: "green" }, { type: "task", id: "lost-outside" }] });
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current };
  const restored = await parseBackup(file(payload));
  const layout = restored.settings.find(record => record.id === `day-plan:${date}`);
  assert.deepEqual(Array.from(layout.groups[0].taskIds), ["late"]);
  assert.equal(layout.groups[0].title, "Мої справи");
  assert.deepEqual(Array.from(layout.items, item => item.type), ["group"]);
  assert.equal(normalizeBackupTodayLayout(restored, "2000-01-01").settings.some(record => record.id === `day-plan:${date}`), true);
});

test("malformed current plan is rejected before import and merge keeps one whole record", async () => {
  const current = structuredClone(data);
  current.settings.push({ ...base("day-plan:2026-01-01"), date: "2026-01-02", groups: [], items: [] });
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current };
  await assert.rejects(parseBackup(file(payload)), /денний план/);
  const local = structuredClone(data);
  local.settings.push({ ...base("day-plan:2026-01-01"), date: "2026-01-01", groups: [{ id: "g", color: "#2D9E6B", collapsed: false, taskIds: [] }], items: [{ type: "group", id: "g" }] });
  const incoming = structuredClone(local);
  incoming.settings.find(record => record.id === "day-plan:2026-01-01").groups = [{ id: "b", color: "#3A7BD5", collapsed: true, taskIds: [] }];
  incoming.settings.find(record => record.id === "day-plan:2026-01-01").items = [{ type: "group", id: "b" }];
  incoming.settings.find(record => record.id === "day-plan:2026-01-01").updatedAt = "2099-01-01T00:00:00.000Z";
  const merged = mergeBackupData(local, incoming);
  assert.deepEqual(Array.from(merged.data.settings.find(record => record.id === "day-plan:2026-01-01").groups), []);
  const sameDay = new Date();
  const date = `${sameDay.getFullYear()}-${String(sameDay.getMonth() + 1).padStart(2, "0")}-${String(sameDay.getDate()).padStart(2, "0")}`;
  local.settings.find(record => record.id.startsWith("day-plan:")).date = date;
  incoming.settings.find(record => record.id.startsWith("day-plan:")).date = date;
  local.settings.find(record => record.id.startsWith("day-plan:")).id = `day-plan:${date}`;
  incoming.settings.find(record => record.id.startsWith("day-plan:")).id = `day-plan:${date}`;
  local.tasks[0].dueDate = date;
  incoming.tasks[0].dueDate = date;
  local.settings.find(record => record.id === `day-plan:${date}`).groups[0].taskIds = ["late"];
  incoming.settings.find(record => record.id === `day-plan:${date}`).groups[0].taskIds = ["late"];
  const selected = mergeBackupData(local, incoming).data.settings.find(record => record.id === `day-plan:${date}`);
  assert.deepEqual(Array.from(selected.groups, group => group.id), ["b"]);
  assert.deepEqual(Array.from(selected.items, item => item.id), ["b"]);
});

test("format 9 remains importable without today positions", async () => {
  const old = structuredClone(data);
  delete old.tasks[0].todayPosition;
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 9, data: old }));
  assert.equal(restored.tasks[0].todayPosition, null);
});

test("format 10 remains importable without backup naming settings", async () => {
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 10, data }));
  assert.equal(restored.settings.some(record => record.id === "backup-naming"), false);
});

test("format 11 remains importable without navigation settings", async () => {
  const old = structuredClone(data);
  old.settings = old.settings.filter(record => record.id !== "navigation");
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 11, data: old }));
  assert.equal(restored.settings.some(record => record.id === "navigation"), false);
});

test("format 12 appearance defaults to the system theme", async () => {
  const old = structuredClone(data);
  delete old.settings.find(record => record.id === "appearance").useSystemTheme;
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 12, data: old }));
  assert.equal(restored.settings.find(record => record.id === "appearance").useSystemTheme, true);
});

test("export normalizes a legacy local appearance record", () => {
  const local = structuredClone(data);
  delete local.settings.find(record => record.id === "appearance").useSystemTheme;
  const completed = completeBackupFields(local);
  assert.equal(completed.settings.find(record => record.id === "appearance").useSystemTheme, true);
  assert.doesNotThrow(() => validateBackupData(completed));
});

test("backup filename uses a safe prefix, sequence number, and readable date", () => {
  assert.equal(backupFileName("Dimstasks", 1, new Date(2026, 9, 18)), "Dimstasks-1---18-Oct-2026.json");
  assert.equal(backupFileName(" Мої/справи ", 3, new Date(2026, 0, 2)), "Мої-справи-3---02-Jan-2026.json");
});

test("an exported backup carries the next version to another device", () => {
  const exported = withBackupNaming(structuredClone(data), "Робота", 4);
  assert.equal(exported.settings.find(record => record.id === "backup-naming").nextVersion, 4);
  assert.equal(exported.settings.find(record => record.id === "backup-naming").prefix, "Робота");
  assert.doesNotThrow(() => validateBackupData(exported));
});

test("import continues after the version in an older backup filename", async () => {
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 10, data };
  const restored = await parseBackup(file(payload, "Dimstasks-3---18-Oct-2026.json"));
  assert.equal(restored.settings.find(record => record.id === "backup-naming").nextVersion, 4);
});

test("filename and JSON keep the higher next version", async () => {
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION,
    data: withBackupNaming(structuredClone(data), "Робота", 7) };
  const restored = await parseBackup(file(payload, "Робота-3---18-Oct-2026.json"));
  assert.equal(restored.settings.find(record => record.id === "backup-naming").nextVersion, 7);
  const stale = await parseBackup(file({ ...payload, data: withBackupNaming(structuredClone(data), "Робота", 3) }, "Робота-3---18-Oct-2026.json"));
  assert.equal(stale.settings.find(record => record.id === "backup-naming").nextVersion, 4);
});

test("replacing from an older backup retains the highest local version", () => {
  const older = withBackupNaming(structuredClone(data), "Із файлу", 3);
  const local = withBackupNaming(structuredClone(data), "Локально", 8).settings.find(record => record.id === "backup-naming");
  const replaced = preserveBackupNaming(older, local);
  assert.equal(replaced.settings.find(record => record.id === "backup-naming").nextVersion, 8);
  assert.equal(replaced.settings.find(record => record.id === "backup-naming").prefix, "Із файлу");
  assert.equal(preserveBackupNaming(structuredClone(data), local).settings.find(record => record.id === "backup-naming").nextVersion, 8);
});

test("merging devices retains the highest version despite a newer timestamp on the lower one", () => {
  const local = withBackupNaming(structuredClone(data), "Локально", 8);
  const incoming = withBackupNaming(structuredClone(data), "Із файлу", 3);
  incoming.settings.find(record => record.id === "backup-naming").updatedAt = "2099-01-01T00:00:00.000Z";
  const merged = mergeBackupData(local, incoming).data;
  assert.equal(merged.settings.find(record => record.id === "backup-naming").nextVersion, 8);
});

test("format 4 remains importable and invalid backup is rejected before writing", async () => {
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 4, data }));
  assert.equal(restored.tasks.length, 1);
  await assert.rejects(parseBackup(file({ format: "foreign", appId: "dims-tasks", formatVersion: 5, data })), /не резервна копія/);
});

test("format 5 remains importable after project countdown is added", async () => {
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 5, data }));
  assert.equal(restored.tasks.length, 1);
});

test("format 6 remains importable after project list memory is added", async () => {
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 6, data }));
  assert.equal(restored.tasks.length, 1);
});

test("format 7 remains importable after project step placement is added", async () => {
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 7, data }));
  assert.equal(restored.tasks.length, 1);
});

test("format 8 remains importable and receives safe defaults", async () => {
  const old = structuredClone(data);
  delete old.tasks[0].projectPosition;
  const restored = await parseBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 8, data: old }));
  assert.equal(restored.tasks[0].projectPosition, null);
  assert.equal(restored.tasks[0].returnedToInboxAt, data.tasks[0].returnedToInboxAt);
});

test("current backup rejects duplicate IDs and broken references", async () => {
  const duplicate = structuredClone(data);
  duplicate.tasks.push({ ...duplicate.tasks[0] });
  assert.throws(() => validateBackupData(duplicate), /Повторний id/);
  const broken = structuredClone(data);
  broken.tasks[0].projectId = "missing";
  assert.throws(() => validateBackupData(broken), /Порушений зв’язок/);
  const invalidPosition = structuredClone(data);
  invalidPosition.tasks[0].todayPosition = -1;
  assert.throws(() => validateBackupData(invalidPosition), /Некоректне завдання/);
});

test("merge keeps local on equal time, uses newer records, and retains unique records", () => {
  const local = structuredClone(data);
  local.tasks[0].title = "Локально";
  const incoming = structuredClone(data);
  incoming.tasks[0].title = "Із файлу";
  incoming.lists.push({ ...base("other"), title: "Інший", description: "", kind: "regular", isListArchived: false, position: 1 });
  let merged = mergeBackupData(local, incoming);
  assert.equal(merged.data.tasks[0].title, "Локально");
  assert.equal(merged.data.lists.length, 2);
  incoming.tasks[0].updatedAt = "2026-01-02T00:00:00.000Z";
  merged = mergeBackupData(local, incoming);
  assert.equal(merged.data.tasks[0].title, "Із файлу");
  assert.deepEqual({ ...merged.changes }, { added: 1, updated: 1, kept: 4 });
});

test("future and malformed files are rejected before restoration", async () => {
  await assert.rejects(readBackup(file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION + 1, data })), /ще не підтримано/);
  await assert.rejects(readBackup({ text: async () => "{" }), /JSON-файл/);
});

test("Today creation modes apply the selected default date and sun fields", () => {
  const date = "2026-01-01";
  for (const [mode, dueDate, addedToTodayDate] of [
    ["sun", null, date], ["date", date, null], ["both", date, date]
  ]) {
    const fields = vm.runInContext(`todayTaskDates("${date}", "${mode}")`, context);
    assert.deepEqual({ ...fields }, { dueDate, addedToTodayDate });
  }
});

test("Today selection switches between a sun and today's due date", () => {
  const date = "2026-01-01";
  const otherDate = "2026-01-02";
  const toggle = vm.runInContext("toggleTodayTaskDates", context);
  const sun = { addedToTodayDate: date, dueDate: null, dueTime: null };
  const other = { ...sun, dueDate: otherDate, dueTime: "12:00" };
  const due = { addedToTodayDate: null, dueDate: date, dueTime: null };
  const fields = tasks => Array.from(tasks, ({ updatedAt, ...task }) => task);
  assert.deepEqual(fields(toggle([sun, other], date, "now")), [due, due]);
  assert.deepEqual(fields(toggle([due, { ...due, dueTime: "09:00" }], date, "now")), [sun, sun]);
  assert.deepEqual(fields(toggle([sun, due, other, { ...due, addedToTodayDate: date }], date, "now")),
    [sun, sun, other, sun]);
});

test("backup preserves the Today creation mode and accepts previous workflow settings", async () => {
  const workflow = { ...base("workflow"), returnOverdueToInbox: false };
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data };
  const withMode = todayTaskCreationMode => ({ ...payload, data: { ...data, settings: [{ ...workflow, todayTaskCreationMode }] } });
  assert.equal((await parseBackup(file(withMode("both")))).settings[0].todayTaskCreationMode, "both");
  await assert.rejects(parseBackup(file(withMode("invalid"))), /Некоректне налаштування/);
  const legacy = { ...payload, formatVersion: 25, data: { ...data, settings: [{ ...workflow, groupTasksWithoutDueDate: false }] } };
  assert.equal((await parseBackup(file(legacy))).settings[0].todayTaskCreationMode, undefined);
});

test("backup 31 round-trips valid project list sections and safely reads older projects", async t => {
  const current = completeBackupFields(structuredClone(data));
  current.lists.push({ ...base("work"), title: "Робота", description: "", kind: "regular", isListArchived: false, position: 1 });
  current.sections.push({ ...base("prep"), listId: "work", title: "Підготовка", description: "", position: 0 });
  current.projects.push({ ...base("project"), title: "Проєкт", goal: "", description: "", status: "active",
    dueDate: null, dueTime: null, showCountdown: false, lastListId: null, defaultListId: "work",
    defaultListSectionId: "prep", addNewTasksFirst: false, unsectionedHidden: false,
    unsectionedPosition: 0, completedAt: null, position: 0 });
  context.appDb.exportAll = async () => current;
  t.after(() => { delete context.appDb.exportAll; });
  const payload = JSON.parse(await (await prepareBackup()).blob.text());
  assert.equal(payload.formatVersion, 40);
  assert.equal(payload.data.projects[0].defaultListSectionId, "prep");
  const imported = await parseBackup(file(payload));
  assert.equal(imported.projects[0].defaultListSectionId, "prep");

  const legacy = structuredClone(payload);
  legacy.formatVersion = 30;
  delete legacy.data.projects[0].defaultListSectionId;
  assert.equal((await parseBackup(file(legacy))).projects[0].defaultListSectionId, null);

  const missing = structuredClone(payload);
  missing.data.sections = [];
  assert.equal((await parseBackup(file(missing))).projects[0].defaultListSectionId, null);
  const wrongList = structuredClone(payload);
  wrongList.data.projects[0].defaultListId = "inbox";
  assert.equal((await parseBackup(file(wrongList))).projects[0].defaultListSectionId, null);
  const malformed = structuredClone(payload);
  malformed.data.projects[0].defaultListSectionId = 2;
  await assert.rejects(parseBackup(file(malformed)), /Некоректний проєкт/);
});

test("list archive flags survive export, replacement data and merge", async () => {
  const snapshot = { ...structuredClone(data), lists: [...data.lists,
    { ...base("archive"), title: "Ідеї", description: "", kind: "regular", isListArchived: true, position: 1 }] };
  const previousExport = context.appDb.exportAll;
  context.appDb.exportAll = async () => snapshot;
  try {
    const { blob } = await prepareBackup();
    const payload = JSON.parse(await blob.text());
    assert.deepEqual(payload.data.lists.map(list => list.isListArchived), [false, true]);
    const incoming = await parseBackup(file(payload));
    assert.equal(incoming.lists.find(list => list.id === "archive").isListArchived, true);
    assert.equal(mergeBackupData(data, incoming).data.lists.find(list => list.id === "archive").isListArchived, true);
    const legacy = await parseBackup(file({ ...payload, formatVersion: 31 }));
    assert.equal(legacy.lists.find(list => list.id === "archive").isListArchived, false);
    for (const invalid of [undefined, "true", null]) {
      const broken = structuredClone(payload);
      broken.data.lists[1].isListArchived = invalid;
      await assert.rejects(parseBackup(file(broken)), /Некоректний стан архівації/);
    }
    payload.data.lists[0].isListArchived = true;
    await assert.rejects(parseBackup(file(payload)), /Некоректний стан архівації/);
  } finally {
    context.appDb.exportAll = previousExport;
  }
});

test("list archive defaults and reordering keep each group independent", () => {
  const { createList, isListArchived, reorderLists } = vm.runInContext("({ createList, isListArchived, reorderLists })", context);
  const active = createList({ id: "active", position: 0 });
  const legacy = { ...createList({ id: "legacy", position: 2 }) };
  delete legacy.isListArchived;
  const first = createList({ id: "first", position: 1, isListArchived: true });
  const last = createList({ id: "last", position: 3, isListArchived: true });
  const records = [active, first, legacy, last];
  assert.equal(active.isListArchived, false);
  assert.equal(isListArchived(legacy), false);
  assert.equal(createList({ kind: "inbox", isListArchived: true }).isListArchived, false);
  assert.equal(reorderLists(records, new Set(["last"]), "active"), records);
  assert.equal(reorderLists(records, new Set(["first", "legacy"]), null), records);
  const archiveOrder = reorderLists(records, new Set(["first"]), null);
  assert.deepEqual(Array.from(archiveOrder.filter(isListArchived), list => [list.id, list.position]), [["last", 0], ["first", 1]]);
  assert.equal(archiveOrder.find(list => list.id === "active"), active);
  assert.equal(archiveOrder.find(list => list.id === "legacy"), legacy);
  const activeOrder = reorderLists(archiveOrder, new Set(["legacy"]), "active");
  assert.deepEqual(Array.from(activeOrder.filter(list => !isListArchived(list)), list => list.id), ["legacy", "active"]);
  assert.deepEqual(Array.from(activeOrder.filter(isListArchived)), Array.from(archiveOrder.filter(isListArchived)));
  assert.equal(reorderLists(activeOrder, new Set(["first"]), "active"), activeOrder);
});

test("backup preserves task and project favorites and defaults legacy records to false", async t => {
  const current = completeBackupFields(structuredClone(data));
  current.tasks[0].isFavorite = true;
  current.projects.push(vm.runInContext('createProject({ title: "Подорож", isFavorite: true })', context));
  context.appDb.exportAll = async () => current;
  t.after(() => { delete context.appDb.exportAll; });
  const payload = JSON.parse(await (await prepareBackup()).blob.text());
  const restored = await parseBackup(file(payload));
  assert.equal(restored.tasks[0].isFavorite, true);
  assert.equal(restored.projects[0].isFavorite, true);

  const legacy = structuredClone(payload);
  legacy.formatVersion = 32;
  delete legacy.data.tasks[0].isFavorite;
  delete legacy.data.projects[0].isFavorite;
  const older = await parseBackup(file(legacy));
  assert.equal(older.tasks[0].isFavorite, false);
  assert.equal(older.projects[0].isFavorite, false);

  payload.data.tasks[0].isFavorite = "true";
  await assert.rejects(parseBackup(file(payload)), /Некоректна позначка улюбленого/);
});

test("backup 34 validates trash snapshots and preserves original deletion time", async () => {
  const { createTask, createProject, trashRetention, trashExpiresAt } = vm.runInContext(
    "({ createTask, createProject, trashRetention, trashExpiresAt })", context);
  const deletion = new Date(Date.now() - 86400000).toISOString();
  const old = new Date(Date.now() - 3 * 86400000).toISOString();
  const makeEntry = (id, createdAt) => ({
    id, type: "project", createdAt, updatedAt: createdAt,
    entity: createProject({ id: `project-${id}`, title: "План" }),
    steps: [createTask({ id: `step-${id}`, listId: "removed-list", projectId: `project-${id}`, title: "Крок" })],
    sourceTitle: "", dayPlacements: [], overviewSectionId: null
  });
  const current = completeBackupFields(structuredClone(data));
  current.trash = [makeEntry("fresh", deletion), makeEntry("expired", old)];
  current.settings.push({ ...base("trash-retention"), days: 2 });
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: 34, data: current };
  const parsed = await parseBackup(file(payload));
  assert.equal(trashRetention(parsed.settings), 2);
  assert.equal(parsed.trash.length, 1);
  assert.equal(parsed.trash[0].createdAt, deletion);
  assert.equal(parsed.trash[0].steps[0].listId, "removed-list");
  assert.equal(trashExpiresAt(parsed.trash[0], 2), Date.parse(deletion) + 2 * 86400000);
  const legacy = await parseBackup(file({ ...payload, formatVersion: 33 }));
  assert.equal(legacy.trash.length, 0);
  assert.equal(trashRetention(legacy.settings), 7);
  current.trash[0].steps[0].projectId = "wrong-parent";
  await assert.rejects(parseBackup(file(payload)), /Некоректний запис кошика/);
});

test("list drops move a block into or out of the archive at the destination position", () => {
  const { createList, isListArchived, reorderLists } = vm.runInContext("({ createList, isListArchived, reorderLists })", context);
  const active = createList({ id: "active", position: 1 });
  const first = createList({ id: "first", position: 2, isListArchived: true });
  const last = createList({ id: "last", position: 3, isListArchived: true });
  const inbox = createList({ id: "inbox", kind: "inbox" });
  const ids = new Set(["first", "last"]);
  const records = [inbox, active, first, last];
  const restored = reorderLists(records, ids, "active", { sourceArchived: true, destinationArchived: false });
  assert.deepEqual(Array.from(restored, list => [list.id, isListArchived(list), list.position]),
    [["inbox", false, 0], ["first", false, 0], ["last", false, 1], ["active", false, 2]]);
  const archived = reorderLists(restored, ids, null, { sourceArchived: false, destinationArchived: true });
  assert.deepEqual(Array.from(archived.filter(isListArchived), list => [list.id, list.position]),
    [["first", 0], ["last", 1]]);
  assert.equal(archived.find(list => list.id === "active"), restored.find(list => list.id === "active"));
  assert.equal(reorderLists(archived, ids, null, { sourceArchived: false, destinationArchived: true }), archived);
  assert.equal(reorderLists(archived, new Set(["first", "inbox"]), null,
    { sourceArchived: true, destinationArchived: false }), archived);
  assert.equal(reorderLists(archived, ids, "missing",
    { sourceArchived: true, destinationArchived: false }), archived);
});

test("existing list keyword records round-trip with root and section destinations", async () => {
  const record = {
    id: "list-keywords", entityVersion: 1, createdAt: stamp, updatedAt: stamp,
    rules: [
      { phrase: "офіс", listId: "work", sectionId: null },
      { phrase: "на роботі", listId: "work", sectionId: null },
      { phrase: "робочі дзвінки", listId: "work", sectionId: "calls" }
    ]
  };
  const snapshot = {
    ...data,
    lists: [...data.lists, {
      ...base("work"), title: "Робота", kind: "regular", isListArchived: false, position: 1
    }],
    sections: [{ ...base("calls"), title: "Дзвінки", listId: "work", position: 0, collapsed: false }],
    settings: [...data.settings, record]
  };
  const isolated = vm.createContext({ ...context, appDb: { exportAll: async () => snapshot } });
  vm.runInContext(`${model}\n${importExport}`, isolated);
  const { blob } = await vm.runInContext("prepareBackup()", isolated);
  const payload = JSON.parse(await blob.text());
  const keywordRecord = settings => settings.find(item => item.id === record.id);
  assert.deepEqual(keywordRecord(payload.data.settings), record);

  const restored = await parseBackup(file(payload));
  assert.deepEqual(structuredClone(keywordRecord(restored.settings)), record);
  assert.equal(restored.sections.find(section => section.id === "calls").listId, "work");

  const olderPayload = { ...payload, formatVersion: 34 };
  olderPayload.data = { ...payload.data, settings: payload.data.settings.filter(item => item.id !== record.id) };
  const older = await parseBackup(file(olderPayload));
  assert.equal(keywordRecord(older.settings), undefined);
  const merged = mergeBackupData(restored, older).data;
  assert.deepEqual(structuredClone(keywordRecord(merged.settings)), record);
});

test("backup keeps reminders and rejects damaged ones", async () => {
  const task = { ...base("task"), listId: "inbox", sectionId: null, projectId: null, title: "Дія", description: "", status: "active",
    completedAt: null, dueDate: null, dueTime: null, position: 0, todayPosition: null, projectPosition: null, returnedToInboxAt: null, savedSteps: [] };
  const reminder = { kind: "at", at: "2026-12-24T15:30", offsetMinutes: null, stopped: false,
    delivery: { base: "2026-12-24T15:30", presented: false, triggeredOn: "2026-12-24", snoozedUntil: stamp } };
  const payload = (tasks, settings = [], formatVersion = BACKUP_FORMAT_VERSION) => file({ format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion,
    data: { lists: [{ ...base("inbox"), title: "Нові", description: "", kind: "inbox", isListArchived: false, position: 0 }],
      sections: [], projects: [], tasks, settings, trash: [] } });
  const restored = await parseBackup(payload([{ ...task, reminder }]));
  assert.equal(JSON.stringify(restored.tasks[0].reminder), JSON.stringify(reminder));
  await parseBackup(payload([task], [], 35));
  await assert.rejects(parseBackup(payload([{ ...task, reminder: { ...reminder, at: "завтра" } }])), /Некоректне завдання/);
  const workflow = { ...base("workflow"), returnOverdueToInbox: false };
  await parseBackup(payload([task], [{ ...workflow, reminderTime: "08:15" }]));
  await assert.rejects(parseBackup(payload([task], [{ ...workflow, reminderTime: "25:00" }])), /Некоректне налаштування/);
});

test("attention settings and suppression state survive backup validation", async () => {
  const attention = vm.runInContext('createAttentionRecord(Date.parse("2026-01-01T00:00:00.000Z"))', context);
  const current = completeBackupFields(structuredClone(data));
  current.settings.push(attention);
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current };
  const restored = await parseBackup(file(payload));
  assert.equal(restored.settings.find(item => item.id === "attention").preferences.active.age, 30);
  attention.preferences.active.repeat = -1;
  await assert.rejects(parseBackup(file(payload)), /автоматичні нагадування/);
});

test("a prepared backup records its export time only inside the file", async t => {
  const current = completeBackupFields(structuredClone(data));
  const attention = vm.runInContext('createAttentionRecord(Date.parse("2026-01-01T00:00:00.000Z"))', context);
  current.settings.push(attention);
  context.appDb.exportAll = async () => current;
  t.after(() => { delete context.appDb.exportAll; });
  const payload = JSON.parse(await (await prepareBackup()).blob.text());
  assert.equal(payload.data.settings.find(record => record.id === "attention").lastBackupAt, payload.exportedAt);
  assert.equal(attention.lastBackupAt, null);
});

test("optional task duration survives backup and rejects invalid minutes", async () => {
  const current = completeBackupFields(structuredClone(data));
  const payload = { format: "local-first-pwa-backup", appId: "dims-tasks", formatVersion: BACKUP_FORMAT_VERSION, data: current };
  current.tasks[0].durationMinutes = 80;
  assert.equal((await parseBackup(file(payload))).tasks[0].durationMinutes, 80);
  for (const invalid of [0, -1, 1.5, "30"]) {
    current.tasks[0].durationMinutes = invalid;
    await assert.rejects(parseBackup(file(payload)), /Некоректне завдання/);
  }
});
