const BACKUP_FORMAT = "local-first-pwa-backup";
const APP_ID = "dims-tasks";
const BACKUP_FORMAT_VERSION = 40;
const LIST_ARCHIVE_BACKUP_VERSION = 32;
const BACKUP_MAX_BYTES = 50 * 1024 * 1024;

function backupCounts(data) { return Object.fromEntries(STORE_NAMES.map(name => [name, data[name].length])); }
function validIso(value) { return typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) && !Number.isNaN(Date.parse(value)); }
function validDate(value) {
  if (value === null) return true;
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
function validTime(value) { return value === null || typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value); }
function validOptionalId(value) { return value === null || typeof value === "string" && value.length > 0; }
function validPosition(value) { return Number.isSafeInteger(value) && value >= 0; }
function backupLocalDate(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function normalizeBackupTodayLayout(data, date = backupLocalDate()) {
  for (const record of data.settings) if (record.id === "today-layout" && (!validDate(record.date) || !record.date || !isValidTodayLayoutShape(record))) {
    throw new Error("Некоректне денне компонування");
  }
  const converted = data.settings.map(record => record.id === "today-layout"
    ? { ...record, id: dayPlanId(record.date) } : record);
  const byId = new Map();
  for (const record of converted) {
    const existing = byId.get(record.id);
    if (!existing || String(record.updatedAt) > String(existing.updatedAt)) byId.set(record.id, record);
  }
  const settings = [];
  for (const record of byId.values()) {
    if (!record.id.startsWith("day-plan:")) { settings.push(record); continue; }
    const visible = visibleProjectTasks(data.tasks, data.projects).filter(task => isTaskInDayPlan(task, record.date, date))
      .map(task => ({ ...task, todayPosition: null }));
    const plan = normalizeDayPlan(record, visible, record.date);
    if (plan) settings.push({ ...record, ...plan });
  }
  return { ...data, settings };
}
function normalizeBackupPrefix(value) {
  const cleaned = String(value || "").trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").replace(/[. ]+$/g, "");
  return cleaned || "Dimstasks";
}
function backupFileName(prefix, version, date = new Date()) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][date.getMonth()];
  return `${normalizeBackupPrefix(prefix)}-${version}---${day}-${month}-${date.getFullYear()}.json`;
}
function backupNumberFromFileName(name) {
  const match = typeof name === "string" && name.match(/^(.+)-([1-9]\d*)---\d{2}-[A-Z][a-z]{2}-\d{4}\.json$/i);
  if (!match) return null;
  const number = Number(match[2]);
  return Number.isSafeInteger(number) && Number.isSafeInteger(number + 1) ? { prefix: match[1], nextVersion: number + 1 } : null;
}

function backupNamingRecord(data) {
  return data.settings.find(record => record.id === "backup-naming");
}
function withBackupNaming(data, prefix, nextVersion, localRecord = null) {
  const incoming = backupNamingRecord(data);
  const now = new Date().toISOString();
  const record = {
    id: "backup-naming", entityVersion: 1,
    prefix: normalizeBackupPrefix(prefix),
    nextVersion: Math.max(nextVersion, incoming?.nextVersion || 1, localRecord?.nextVersion || 1),
    createdAt: incoming?.createdAt || localRecord?.createdAt || now,
    updatedAt: now
  };
  return { ...data, settings: [...data.settings.filter(item => item.id !== "backup-naming"), record] };
}
function preserveBackupNaming(data, localRecord) {
  const incoming = backupNamingRecord(data);
  if (!incoming && !localRecord) return data;
  if (!localRecord || incoming && incoming.nextVersion >= localRecord.nextVersion) return data;
  return withBackupNaming(data, incoming?.prefix || localRecord.prefix, localRecord.nextVersion, localRecord);
}

function validateBackupData(data, { strict = true, snapshots = false } = {}) {
  const names = snapshots ? ["tasks", "projects"] : STORE_NAMES;
  if (!data || typeof data !== "object" || !names.every(name => Array.isArray(data[name]))) throw new Error("Копія має неповну структуру даних");
  for (const name of names) {
    const ids = new Set();
    for (const record of data[name]) {
      if (!record || typeof record !== "object" || Array.isArray(record) || typeof record.id !== "string" || !record.id || typeof record.createdAt !== "string") throw new Error(`Пошкоджений запис у «${name}»`);
      if (ids.has(record.id)) throw new Error(`Повторний id у «${name}»: ${record.id}`);
      ids.add(record.id);
      if (!strict) continue;
      if (name === "trash") { validateTrashBackupEntry(record); continue; }
      if (name === "settings" && record.id === ATTENTION_SETTINGS_ID && !validAttentionRecord(record)) throw new Error("Некоректні автоматичні нагадування");
      if (name === "settings" && record.id === TRASH_RETENTION_ID && !TRASH_RETENTION_DAYS.includes(record.days)) {
        throw new Error("Некоректний строк зберігання кошика");
      }
      if ((name === "tasks" || name === "projects") && record.isFavorite !== undefined && typeof record.isFavorite !== "boolean") {
        throw new Error("Некоректна позначка улюбленого");
      }
      if (record.lastEditedAt != null && !validIso(record.lastEditedAt) || !validIso(record.createdAt) || !validIso(record.updatedAt) || !Number.isSafeInteger(record.entityVersion) || record.entityVersion < 1 || name !== "settings" && (!record.customFields || typeof record.customFields !== "object" || Array.isArray(record.customFields))) throw new Error(`Некоректні спільні поля в «${name}»: ${record.id}`);
      if (name === "lists" && (typeof record.title !== "string" || typeof record.description !== "string" || !["inbox", "regular"].includes(record.kind) || !validPosition(record.position))) throw new Error(`Некоректний список: ${record.id}`);
      if (name === "sections" && (typeof record.listId !== "string" || typeof record.title !== "string" || typeof record.description !== "string" || !validPosition(record.position) || record.collapsed !== undefined && typeof record.collapsed !== "boolean")) throw new Error(`Некоректна секція: ${record.id}`);
       if (name === "projects" && (typeof record.title !== "string" || typeof record.goal !== "string" || typeof record.description !== "string" || !["active", "completed"].includes(record.status) || !validDate(record.dueDate) || !validTime(record.dueTime) || record.dueTime && !record.dueDate || typeof record.showCountdown !== "boolean" || !validOptionalId(record.lastListId) || !validOptionalId(record.defaultListId) || !validOptionalId(record.defaultListSectionId ?? null) || typeof record.addNewTasksFirst !== "boolean" || record.unsectionedCollapsed !== undefined && typeof record.unsectionedCollapsed !== "boolean" || typeof record.unsectionedHidden !== "boolean" || !Number.isSafeInteger(record.unsectionedPosition) || record.unsectionedPosition < 0 || !validProjectSections(record.projectSections ?? []) || record.completedAt !== null && !validIso(record.completedAt) || !validPosition(record.position))) throw new Error(`Некоректний проєкт: ${record.id}`);
       if (name === "tasks" && (typeof record.listId !== "string" || !validOptionalId(record.sectionId) || !validOptionalId(record.projectId) || !validOptionalId(record.projectSectionId ?? null) || typeof record.title !== "string" || typeof record.description !== "string" || !["active", "completed", "archived"].includes(record.status) || record.completedAt !== null && !validIso(record.completedAt) || !validDate(record.dueDate) || record.addedToTodayDate !== undefined && !validDate(record.addedToTodayDate) || !validTime(record.dueTime) || record.dueTime && !record.dueDate || !validPosition(record.position) || record.todayPosition !== null && !validPosition(record.todayPosition) || record.projectPosition !== null && !validPosition(record.projectPosition) || record.returnedToInboxAt !== null && !validIso(record.returnedToInboxAt) || (record.showOutsideProject !== undefined && typeof record.showOutsideProject !== "boolean") || record.showOutsideProject === true && !record.projectId || (record.durationMinutes != null && !validDuration(record.durationMinutes)) || !validSavedProjectContent(record) || (record.recurrence != null && !validRecurrence(record.recurrence)) || !validReminder(record.reminder))) throw new Error(`Некоректне завдання: ${record.id}`);
      if (name === "settings" && (record.id === "appearance" && (!["light", "dark"].includes(record.theme) || typeof record.useSystemTheme !== "boolean") || record.id === "task-defaults" && typeof record.todayListId !== "string" || record.id === "workflow" && (typeof record.returnOverdueToInbox !== "boolean" || record.inboxContinuousAdd !== undefined && typeof record.inboxContinuousAdd !== "boolean" || record.groupTasksWithoutDueDate !== undefined && typeof record.groupTasksWithoutDueDate !== "boolean" || record.reminderTime !== undefined && !(typeof record.reminderTime === "string" && validTime(record.reminderTime)) || record.todayTaskCreationMode !== undefined && !TODAY_TASK_CREATION_MODES.includes(record.todayTaskCreationMode)) || record.id === "backup-naming" && (typeof record.prefix !== "string" || !record.prefix.trim() || !Number.isSafeInteger(record.nextVersion) || record.nextVersion < 1) || record.id === "navigation" && !["today", "upcoming", "projects", "inbox", "overview"].includes(record.startScreen) || record.id === "calendar-range" && !CALENDAR_RANGE_MODES.includes(record.mode))) throw new Error(`Некоректне налаштування: ${record.id}`);
      if (name === "settings" && record.id.startsWith("day-plan:") && (!validDate(record.date) || !isValidDayPlanShape(record))) throw new Error("Некоректний денний план");
      if (name === "settings" && record.id === PROJECT_OVERVIEW_SECTIONS_ID && !validProjectOverviewSections(record.sections)) throw new Error("Некоректні секції екрана «Проєкти»");
      if (name === "settings" && record.id === "today-layout") throw new Error("Застарілий формат денного плану");
    }
  }
  if (!strict || snapshots) return data;
  const listIds = new Set(data.lists.map(item => item.id));
  const projectIds = new Set(data.projects.map(item => item.id));
  const sections = new Map(data.sections.map(item => [item.id, item]));
  const inbox = data.lists.find(item => item.id === INBOX_LIST_ID);
  if (!inbox || inbox.kind !== "inbox" || data.lists.filter(item => item.kind === "inbox").length !== 1) throw new Error("Копія не містить коректного списку «Нові»");
  for (const section of data.sections) if (!listIds.has(section.listId) || section.listId === INBOX_LIST_ID) throw new Error(`Секція без списку: ${section.id}`);
  const projectsById = new Map(data.projects.map(item => [item.id, item]));
  for (const task of data.tasks) if (!listIds.has(task.listId) || task.projectId && !projectIds.has(task.projectId) || task.sectionId && sections.get(task.sectionId)?.listId !== task.listId || task.projectId === null && task.projectPosition !== null || task.projectSectionId && !projectsById.get(task.projectId)?.projectSections?.some(section => section.id === task.projectSectionId)) throw new Error(`Порушений зв’язок завдання: ${task.id}`);
  return data;
}

function validateTrashBackupEntry(entry) {
  const project = entry.type === "project";
  const task = entry.entity;
  const invalid = () => { throw new Error("Некоректний запис кошика"); };
  if (!["task", "step", "project"].includes(entry.type) || !validIso(entry.createdAt)
    || entry.updatedAt !== entry.createdAt || !task || typeof entry.sourceTitle !== "string"
    || !validOptionalId(entry.overviewSectionId) || !Array.isArray(entry.steps)
    || (!project && (entry.steps.length > 0 || entry.overviewSectionId || Boolean(task.projectId) !== (entry.type === "step")))
    || (project && entry.steps.some(step => step?.projectId !== task.id)) || !Array.isArray(entry.dayPlacements)) invalid();
  validateBackupData({ tasks: project ? entry.steps : [task], projects: project ? [task] : [] }, { snapshots: true });
  const taskIds = new Set((project ? entry.steps : [task]).map(task => task.id));
  const dates = new Set();
  for (const placement of entry.dayPlacements) {
    if (!placement?.date || !validDate(placement.date) || dates.has(placement.date)
      || !Array.isArray(placement.items) || !Array.isArray(placement.groups)
      || !placement.items.every(item => item && validPosition(item.index) && (item.type !== "task" || taskIds.has(item.id)))
      || !placement.groups.every(group => typeof group?.removed === "boolean" && Array.isArray(group.taskIds)
        && group.taskIds.every(id => taskIds.has(id)))
      || !isValidDayPlanShape({ ...placement, id: dayPlanId(placement.date) })) invalid();
    dates.add(placement.date);
  }
}

function removeExpiredBackupTrash(data, now = Date.now()) {
  const days = trashRetention(data.settings);
  return { ...data, trash: data.trash.filter(entry => trashExpiresAt(entry, days) > now) };
}

function mergeBackupData(local, incoming) {
  const merged = {};
  const changes = { added: 0, updated: 0, kept: 0 };
  for (const name of STORE_NAMES) {
    const records = new Map((local[name] || []).map(record => [record.id, record]));
    for (const record of incoming[name] || []) {
      const existing = records.get(record.id);
      if (!existing) { records.set(record.id, record); changes.added++; }
      else if (String(record.updatedAt || "") > String(existing.updatedAt || "")) { records.set(record.id, record); changes.updated++; }
      else changes.kept++;
    }
    merged[name] = [...records.values()];
  }
  const reconciled = normalizeBackupTodayLayout(normalizeBackupProjectListSections(preserveBackupNaming(merged, backupNamingRecord(local))));
  validateBackupData(reconciled);
  return { data: removeExpiredBackupTrash(reconciled), changes };
}

function normalizeOlderBackup(data) {
  const lists = data.lists.map(record => createList(record));
  if (!lists.some(item => item.id === INBOX_LIST_ID)) {
    lists.unshift(createList({ id: INBOX_LIST_ID, title: "Інбокс", kind: "inbox" }));
  }
  const listIds = new Set(lists.map(item => item.id));
  const sections = data.sections.filter(item => listIds.has(item.listId) && item.listId !== INBOX_LIST_ID).map(record => createSection(record));
  const sectionById = new Map(sections.map(item => [item.id, item]));
  const projects = data.projects.map(record => createProject({ ...record,
    lastListId: listIds.has(record.lastListId) ? record.lastListId : null,
    defaultListId: listIds.has(record.defaultListId) ? record.defaultListId : null }));
  const projectIds = new Set(projects.map(item => item.id));
  const tasks = data.tasks.map(record => {
    const listId = listIds.has(record.listId) ? record.listId : INBOX_LIST_ID;
    const projectId = projectIds.has(record.projectId) ? record.projectId : null;
    const sectionId = sectionById.get(record.sectionId)?.listId === listId ? record.sectionId : null;
    return createTask({ ...record, listId, sectionId, projectId,
      projectPosition: projectId ? record.projectPosition : null });
  });
  const settings = data.settings.map(record => ({ ...record,
    entityVersion: record.entityVersion || 1,
    updatedAt: record.updatedAt || record.createdAt,
    customFields: record.customFields || {},
    ...(record.id === "appearance" ? { theme: record.theme === "dark" ? "dark" : "light", useSystemTheme: record.useSystemTheme !== false } : {}),
    ...(record.id === "task-defaults" ? { todayListId: listIds.has(record.todayListId) ? record.todayListId : INBOX_LIST_ID } : {}),
    ...(record.id === "workflow" ? { returnOverdueToInbox: record.returnOverdueToInbox === true } : {}),
    ...(record.id === "backup-naming" ? { prefix: normalizeBackupPrefix(record.prefix), nextVersion: Number.isSafeInteger(record.nextVersion) && record.nextVersion > 0 ? record.nextVersion : 1 } : {}),
    ...(record.id === "navigation" ? { startScreen: ["today", "upcoming", "projects", "inbox", "overview"].includes(record.startScreen) ? record.startScreen : "inbox" } : {})
  }));
  return { lists, sections, projects, tasks, settings, trash: [] };
}

function normalizeBackupProjectListSections(data) {
  return { ...data, projects: data.projects.map(project => ({
    ...project, defaultListSectionId: projectDefaultListSectionId(project, data.sections)
  })) };
}

function completeBackupFields(data) {
  return {
    lists: data.lists.map(record => createList(record)),
    sections: data.sections.map(record => createSection(record)),
    projects: data.projects.map(record => createProject(record)),
    tasks: data.tasks.map(record => createTask(record)),
    trash: (data.trash || []).map(entry => ({ ...entry,
      entity: entry.type === "project" ? createProject(entry.entity) : createTask(entry.entity),
      steps: entry.steps.map(step => createTask(step)) })),
    settings: data.settings.map(record => ({ ...record, entityVersion: record.entityVersion || 1,
      updatedAt: record.updatedAt || record.createdAt,
      ...(record.id === "appearance" ? { theme: record.theme === "dark" ? "dark" : "light", useSystemTheme: record.useSystemTheme !== false } : {}) }))
  };
}

async function prepareBackup({ prefix = "Dimstasks", version = 1 } = {}) {
  const snapshot = normalizeBackupProjectListSections(completeBackupFields(await appDb.exportAll()));
  const exportedAt = new Date().toISOString();
  const attention = snapshot.settings.find(record => record.id === ATTENTION_SETTINGS_ID);
  if (attention && validAttentionRecord(attention)) {
    const saved = recordSuccessfulBackup(attention, Date.parse(exportedAt));
    snapshot.settings = snapshot.settings.map(record => record === attention && saved !== attention ? { ...saved, updatedAt: exportedAt } : record);
  }
  if (!snapshot.settings.some(record => record.id === TRASH_RETENTION_ID)) {
    const now = new Date().toISOString();
    snapshot.settings.push({ id: TRASH_RETENTION_ID, entityVersion: 1, days: DEFAULT_TRASH_RETENTION, createdAt: now, updatedAt: now });
  }
  const data = removeExpiredBackupTrash(validateBackupData(normalizeBackupTodayLayout(withBackupNaming(snapshot, prefix, version + 1))));
  const payload = { format: BACKUP_FORMAT, appId: APP_ID, formatVersion: BACKUP_FORMAT_VERSION, databaseVersion: DB_VERSION, exportedAt, data };
  const blob = new Blob([JSON.stringify(payload)], { type: "application/json" });
  if (blob.size > BACKUP_MAX_BYTES) throw new Error("Копія завелика для імпорту (понад 50 МБ)");
  return { blob, fileName: backupFileName(prefix, version), counts: backupCounts(data) };
}

async function downloadBackup(link, options = {}) {
  const { blob, fileName, counts } = await prepareBackup(options);
  const url = URL.createObjectURL(blob);
  if (link.href) URL.revokeObjectURL(link.href);
  link.href = url;
  link.download = fileName;
  link.click();
  return counts;
}

async function readBackup(file) {
  if (file.size > BACKUP_MAX_BYTES) throw new Error("Файл завеликий (понад 50 МБ)");
  let value;
  try { value = JSON.parse(await file.text()); }
  catch (_error) { throw new Error("Не вдалося прочитати JSON-файл"); }
  if (value?.format !== BACKUP_FORMAT || value?.appId !== APP_ID) throw new Error("Це не резервна копія DimsTasks");
  const version = value.formatVersion;
  if (!Number.isSafeInteger(version) || version < 1 || version > BACKUP_FORMAT_VERSION) throw new Error("Цю версію резервної копії ще не підтримано");
  let data = value.data;
  if (version === 1 && Array.isArray(data?.tasks)) {
    if (!data.tasks.every(task => task && typeof task.id === "string" && task.id && typeof task.createdAt === "string")) throw new Error("Копія містить пошкоджені записи");
    data = { lists: [], sections: [], projects: [], tasks: data.tasks.map(task => createTask({ ...task, status: task.done ? "completed" : "active" })), settings: [] };
  }
  else if (version === 2 && ["lists", "sections", "projects", "tasks"].every(name => Array.isArray(data?.[name]))) data = { ...data, settings: [] };
  if (version < 34 && Array.isArray(data?.settings)) {
    data = { ...data, trash: [], settings: data.settings.filter(record => record?.id !== TRASH_RETENTION_ID) };
  }
  validateBackupData(data, { strict: version >= 26 });
  if (version >= LIST_ARCHIVE_BACKUP_VERSION) {
    for (const list of data.lists) {
      if (typeof list.isListArchived !== "boolean" || list.kind !== "regular" && list.isListArchived) {
        throw new Error(`Некоректний стан архівації списку: ${list.id}`);
      }
    }
  } else {
    data = { ...data, lists: data.lists.map(list => ({ ...list, isListArchived: false })) };
  }
  if (version < 26) data = normalizeOlderBackup(data);
  data = { ...data,
    tasks: data.tasks.map(task => ({ ...task, isFavorite: task.isFavorite === true })),
    projects: data.projects.map(project => ({ ...project, isFavorite: project.isFavorite === true }))
  };
  data = normalizeBackupTodayLayout(normalizeBackupProjectListSections(data));
  validateBackupData(data);
  const fileNumber = backupNumberFromFileName(file.name);
  if (fileNumber) {
    const naming = backupNamingRecord(data);
    data = withBackupNaming(data, naming?.prefix || fileNumber.prefix, fileNumber.nextVersion);
  }
  return { data: removeExpiredBackupTrash(data), formatVersion: version, exportedAt: validIso(value.exportedAt) ? value.exportedAt : null };
}
async function parseBackup(file) { return (await readBackup(file)).data; }

