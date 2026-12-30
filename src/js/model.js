const ENTITY_VERSION = 1;
function nowIso() { return new Date().toISOString(); }
function baseRecord(values = {}) {
  const now = nowIso();
  return { id: values.id || crypto.randomUUID(), entityVersion: values.entityVersion || ENTITY_VERSION, createdAt: values.createdAt || now, updatedAt: values.updatedAt || now, customFields: values.customFields || {} };
}
function createList(values = {}) {
  const kind = values.kind || "regular";
  return { ...baseRecord(values), ...values, title: String(values.title || "").trim(), description: values.description || "", lastEditedAt: values.lastEditedAt ?? null, kind, isListArchived: kind === "regular" && values.isListArchived === true, position: Number.isFinite(values.position) ? values.position : 0 };
}
function isListArchived(list) { return list?.kind === "regular" && list.isListArchived === true; }
function displayListTitle(list) {
  if (list?.kind === "inbox") return "Нові";
  if (list?.id === "system-list-tomorrow") return "Завтра";
  if (list?.kind === "today") return "Сьогодні";
  return String(list?.title || "").trim();
}
function compareLists(a, b) {
  if (a.kind === "inbox" && b.kind !== "inbox") return -1;
  if (b.kind === "inbox" && a.kind !== "inbox") return 1;
  return (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER)
    || String(a.createdAt || "").localeCompare(String(b.createdAt || ""))
    || String(a.id).localeCompare(String(b.id));
}
function listTitleTaken(records, title, exceptId = null) {
  return records.some(list => list.id !== exceptId &&
    displayListTitle(list).localeCompare(title, "uk", { sensitivity: "accent" }) === 0);
}
function conversionDestinations(records, sourceId) {
  return records.filter(list => list.id !== sourceId && list.kind === "regular");
}
function validateListConversion(records, sections, { listId, sectionId, destinationId }) {
  const source = records.find(list => list.id === listId);
  if (source?.kind !== "regular") throw new Error("Доступні лише звичайні списки");
  if (sectionId) {
    const section = sections.find(item => item.id === sectionId && item.listId === listId);
    if (!section) throw new Error("Вихідну секцію не знайдено");
    const title = section.title.trim();
    if (!title || title.length > 80) throw new Error("Назва списку має містити від 1 до 80 символів");
    if (listTitleTaken(records, title)) throw new Error("Список із такою назвою вже існує");
    return section;
  }
  if (sections.some(section => section.listId === listId)) throw new Error("Список із власними секціями перетворити неможливо");
  const destinations = conversionDestinations(records, listId);
  if (!destinations.length) throw new Error("Немає іншого звичайного списку");
  if (destinationId) {
    if (!destinations.some(list => list.id === destinationId)) throw new Error("Список-призначення недоступний");
    validListSectionTitle(sections, destinationId, source.title);
  }
  return source;
}
function matchesListConversion(record, { listId, sectionId }) {
  return record.listId === listId && (!sectionId || record.sectionId === sectionId);
}

function listConversionConfirmation(lists, sections, tasks, request) {
  const parent = lists.find(list => list.id === request.listId);
  if (!parent) throw new Error("Вихідний список більше не існує. Відкрийте перетворення знову");
  const sourceArchived = isListArchived(parent);
  const destination = lists.find(list => list.id === request.destinationId);
  if (request.destinationId && !destination) {
    throw new Error("Список-призначення більше не існує. Відкрийте перетворення знову");
  }
  const source = validateListConversion(lists, sections, request);
  const titles = [source.title, request.sectionId ? parent.title : null, destination?.title ?? null];
  const taskIds = tasks.filter(task => matchesListConversion(task, request)).map(task => task.id).sort();
  return { source, titles, taskIds, sourceArchived };
}

function reorderLists(records, selectedIds, beforeId, { sourceArchived, destinationArchived } = {}) {
  const regular = records.filter(list => list.kind === "regular").sort(compareLists);
  const selected = regular.filter(list => selectedIds.has(list.id));
  if (!selected.length) return records;
  const archived = sourceArchived ?? isListArchived(selected[0]);
  const destination = destinationArchived ?? archived;
  const target = regular.find(list => list.id === beforeId);
  if (selected.some(list => isListArchived(list) !== archived)
    || (sourceArchived !== undefined && selected.length !== selectedIds.size)
    || (beforeId && (!target || isListArchived(target) !== destination || selectedIds.has(beforeId)))) return records;
  const group = regular.filter(list => isListArchived(list) === destination);
  const remaining = group.filter(list => !selectedIds.has(list.id));
  const insertionIndex = beforeId ? remaining.findIndex(list => list.id === beforeId) : remaining.length;
  const ordered = remaining.slice();
  ordered.splice(insertionIndex < 0 ? remaining.length : insertionIndex, 0, ...selected);
  const now = nowIso();
  const replacements = new Map(ordered.map((list, position) => [list.id,
    list.position === position && isListArchived(list) === destination ? list
      : { ...list, position, ...(isListArchived(list) !== destination && { isListArchived: destination }), updatedAt: now }
  ]));
  return records.map(list => replacements.get(list.id) || list).sort(compareLists);
}
function createSection(values = {}) {
  return { ...baseRecord(values), ...values, listId: values.listId, title: String(values.title || "").trim(), description: values.description || "", position: Number.isFinite(values.position) ? values.position : 0, collapsed: values.collapsed === true };
}
function createProject(values = {}) {
  return { ...baseRecord(values), ...values, title: String(values.title || "").trim(), goal: values.goal || "", description: values.description || "", lastEditedAt: values.lastEditedAt ?? null, isFavorite: values.isFavorite === true, status: values.status === "completed" ? "completed" : "active", dueDate: values.dueDate || null, dueTime: values.dueDate && values.dueTime ? values.dueTime : null, showCountdown: values.showCountdown === true, lastListId: typeof values.lastListId === "string" ? values.lastListId : null, defaultListId: typeof values.defaultListId === "string" ? values.defaultListId : null, defaultListSectionId: values.defaultListId && typeof values.defaultListSectionId === "string" ? values.defaultListSectionId || null : null, addNewTasksFirst: values.addNewTasksFirst === true, unsectionedCollapsed: values.unsectionedCollapsed === true, unsectionedHidden: values.unsectionedHidden === true, unsectionedPosition: Number.isSafeInteger(values.unsectionedPosition) && values.unsectionedPosition >= 0 ? values.unsectionedPosition : 0, projectSections: Array.isArray(values.projectSections) ? values.projectSections : [], completedAt: values.status === "completed" ? values.completedAt || null : null, position: Number.isFinite(values.position) ? values.position : 0 };
}
function projectFromTask(task, projectRecords) {
  if (task.status !== "active") throw new Error("Лише активне завдання можна перетворити на проєкт");
  const title = String(task.title || "").trim();
  if (!title) throw new Error("Введіть назву завдання");
  return createProject({ title, description: task.description || "", dueDate: task.dueDate || null,
    dueTime: task.dueTime || null, ...restoredProjectLayout(task), position: nextProjectPosition(projectRecords) });
}
function projectDefaultListSectionId(project, sections) {
  const { defaultListId, defaultListSectionId } = project;
  return defaultListId && defaultListSectionId &&
    sections.some(section => section.id === defaultListSectionId && section.listId === defaultListId)
    ? defaultListSectionId : null;
}

function projectStepListPlacement(project, lists, sections) {
  const preferredListId = project.defaultListId || project.lastListId;
  const listId = lists.some(list => list.id === preferredListId) ? preferredListId : INBOX_LIST_ID;
  const sectionId = listId === project.defaultListId ? projectDefaultListSectionId(project, sections) : null;
  return { listId, sectionId };
}

function projectFromSelectedSteps(title, sourceProjectId, selectedIds, taskRecords, projectRecords) {
  const name = String(title || "").trim();
  if (!name) throw new Error("Введіть назву проєкту");
  const selected = taskRecords.filter(task => selectedIds.has(task.id) && task.projectId === sourceProjectId).sort(compareProjectTasks);
  if (!selected.length || selected.length !== selectedIds.size) throw new Error("Вибрані кроки вже змінилися");
  const project = createProject({ title: name, position: nextProjectPosition(projectRecords) });
  const updatedAt = new Date().toISOString();
  return { project, steps: selected.map((task, index) => ({ ...task, projectId: project.id, projectSectionId: null, projectPosition: index, updatedAt })) };
}
function compareProjects(a, b) {
  return (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER)
    || String(a.createdAt || "").localeCompare(String(b.createdAt || ""))
    || String(a.id).localeCompare(String(b.id));
}
function groupOverviewProjects(records, sections) {
  const membership = new Map(sections.flatMap(section => section.projectIds.map(id => [id, section.id])));
  const groups = new Map([["", []], ...sections.map(section => [section.id, []])]);
  for (const project of [...records].sort(compareProjects)) {
    groups.get(membership.get(project.id) ?? "").push(project);
  }
  return groups;
}
function nextProjectPosition(records) {
  const positions = records
    .filter(project => project.status !== "completed" && Number.isFinite(project.position))
    .map(project => project.position);
  return positions.length ? Math.max(...positions) + 1 : 0;
}
function reorderProjectBlock(records, selectedIds, beforeId, selectedOrder = null) {
  const active = records.filter(project => project.status !== "completed")
    .sort(compareProjects);
  const selected = (selectedOrder ?? active).filter(project => selectedIds.has(project.id));
  if (!selected.length) return records;
  const remaining = active.filter(project => !selectedIds.has(project.id));
  const insertionIndex = beforeId ? remaining.findIndex(project => project.id === beforeId) : remaining.length;
  remaining.splice(insertionIndex < 0 ? remaining.length : insertionIndex, 0, ...selected);
  const updatedAt = nowIso();
  const replacements = new Map(remaining.map((project, position) => [project.id,
    project.position === position ? project : { ...project, position, updatedAt }
  ]));
  return records.map(project => replacements.get(project.id) || project);
}
function reorderProjects(records, movedId, beforeId) {
  return reorderProjectBlock(records, new Set([movedId]), beforeId);
}
const projectCountdownPluralRules = new Intl.PluralRules("uk");

function projectCountdown(dueDate, today, dueTime, now = new Date()) {
  if (!dueDate || !today) return null;
  const toUtcDay = value => {
    const [year, month, day] = value.split("-").map(Number);
    return Date.UTC(year, month - 1, day);
  };
  const days = Math.round((toUtcDay(dueDate) - toUtcDay(today)) / 86400000);
  if (dueTime && (days === 0 || days === 1)) {
    const deadline = new Date(`${dueDate}T${dueTime}`);
    const remainingHours = (deadline - now) / 3600000;
    if (remainingHours <= 0) return { text: "Прострочено", overdue: true };
    if (remainingHours < 1) return { text: "Лишилося менше години", overdue: false };
    if (Number.isFinite(remainingHours)) {
      const hours = Math.ceil(remainingHours);
      const form = projectCountdownPluralRules.select(hours);
      const unit = form === "one" ? "година" : form === "few" ? "години" : "годин";
      const verb = form === "one" ? "Лишилася" : "Лишилося";
      return { text: `${verb} ${hours} ${unit}`, overdue: false };
    }
  }
  if (days === 2) return { text: "Післязавтра", overdue: false };
  if (days === 1) return { text: "Завтра", overdue: false };
  if (days === 0) return { text: "Сьогодні", overdue: false };
  if (days === -1) return { text: "Вчора", overdue: true };
  if (days === -2) return { text: "Позавчора", overdue: true };
  const count = Math.abs(days);
  const form = projectCountdownPluralRules.select(count);
  const unit = form === "one" ? "день" : form === "few" ? "дні" : "днів";
  if (days < 0) return { text: `Прострочено на ${count} ${unit}`, overdue: true };
  const verb = form === "one" ? "Лишився" : "Лишилося";
  return { text: `${verb} ${count} ${unit}`, overdue: false };
}
const TODAY_TASK_CREATION_MODES = ["sun", "date", "both"];
function todayTaskDates(date, mode) {
  return { dueDate: mode === "sun" ? null : date, addedToTodayDate: mode === "date" ? null : date };
}
function toggleTodayTaskDates(selected, date, updatedAt) {
  const toDueDate = selected.every(task => task.addedToTodayDate === date && task.dueDate !== date);
  return selected.map(task => {
    const dueDate = toDueDate ? date : task.dueDate === date ? null : task.dueDate;
    return {
      ...task,
      dueDate: dueDate || null,
      dueTime: dueDate && dueDate === task.dueDate ? task.dueTime || null : null,
      addedToTodayDate: toDueDate ? null : date,
      updatedAt
    };
  });
}
// updatedAt also tracks ordering for backup merging; meaningful edits have their own clock.
function stampMeaningfulEdit(before, next) {
  if (!before) return next;
  const fields = ["title", "description", "isFavorite", "status", "listId", "sectionId",
    "projectId", "projectSectionId", "showOutsideProject", "dueDate", "dueTime", "durationMinutes",
    "addedToTodayDate", "savedSteps", "savedProjectLayout", "reminder", "customFields"];
  fields.push("goal", "isListArchived", "defaultListId", "defaultListSectionId",
    "addNewTasksFirst", "showCountdown", "unsectionedHidden");
  const sections = record => (record.projectSections || []).map(({ id, title }) => ({ id, title }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const changed = fields.some(key => JSON.stringify(before[key] ?? null) !== JSON.stringify(next[key] ?? null))
    || JSON.stringify(sections(before)) !== JSON.stringify(sections(next));
  return { ...next, lastEditedAt: changed ? next.updatedAt : before.lastEditedAt ?? null,
    ...(next.status === "active" && { completedAt: null }) };
}
function relativeTaskEditTime(timestamp, now = Date.now()) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(timestamp)) / 1000));
  if (seconds < 60) return "щойно";
  const format = new Intl.RelativeTimeFormat("uk", { numeric: "always" });
  for (const [unit, size] of [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]]) {
    if (seconds >= size) return format.format(-Math.floor(seconds / size), unit);
  }
}
function createTask(values = {}) {
  return { ...baseRecord(values), ...values, listId: values.listId || INBOX_LIST_ID, sectionId: values.sectionId || null, projectId: values.projectId || null, showOutsideProject: Boolean(values.projectId) && values.showOutsideProject === true, projectSectionId: values.projectId ? values.projectSectionId || null : null, title: String(values.title || "").trim(), description: values.description || "", isFavorite: values.isFavorite === true, status: values.status || "active", lastEditedAt: values.lastEditedAt ?? null, completedAt: (values.status || "active") === "active" ? null : values.completedAt || null, dueDate: values.dueDate || null, dueTime: values.dueDate && values.dueTime ? values.dueTime : null, durationMinutes: validDuration(values.durationMinutes) ? values.durationMinutes : null, addedToTodayDate: values.addedToTodayDate || null, position: Number.isFinite(values.position) ? values.position : 0, todayPosition: Number.isSafeInteger(values.todayPosition) && values.todayPosition >= 0 ? values.todayPosition : null, projectPosition: Number.isFinite(values.projectPosition) ? values.projectPosition : null, returnedToInboxAt: values.returnedToInboxAt || null, savedSteps: values.savedSteps ?? [], savedProjectLayout: values.savedProjectLayout ?? null, reminder: values.reminder ?? null };
}
function duplicateTask(source, { listId, sectionId = null, position = 0 }) {
  return createTask({
    listId, sectionId, position,
    title: source.title, description: source.description,
    dueDate: source.dueDate, dueTime: source.dueTime, durationMinutes: source.durationMinutes,
    savedSteps: source.savedSteps, savedProjectLayout: source.savedProjectLayout
  });
}

function validSavedSteps(value) {
  return Array.isArray(value) && value.every(step => step && typeof step === "object" && !Array.isArray(step)
    && typeof step.title === "string" && Boolean(step.title.trim()) && typeof step.description === "string"
    && ["active", "completed"].includes(step.status) && typeof step.listId === "string" && Boolean(step.listId)
    && (step.sectionId === null || typeof step.sectionId === "string" && Boolean(step.sectionId))
    && (step.showOutsideProject === undefined || typeof step.showOutsideProject === "boolean")
    && (step.projectSectionId == null || typeof step.projectSectionId === "string" && Boolean(step.projectSectionId)));
}
function validProjectSections(value) {
  return Array.isArray(value) && new Set(value.map(section => section?.id)).size === value.length
    && value.every(section => section && typeof section.id === "string" && section.id
      && typeof section.title === "string" && section.title.trim() && section.title.length <= 80
      && typeof section.collapsed === "boolean");
}
const PROJECT_OVERVIEW_SECTIONS_ID = "project-overview-sections";

function validProjectOverviewSections(sections) {
  if (!validProjectSections(sections)) return false;
  const assigned = new Set();
  const titles = new Set();
  for (const section of sections) {
    const title = section.title.trim().toLocaleLowerCase("uk");
    if (titles.has(title) || !Array.isArray(section.projectIds) || section.accentColor != null && (typeof section.accentColor !== "string" || !section.accentColor)) return false;
    titles.add(title);
    for (const id of section.projectIds) {
      if (typeof id !== "string" || !id || assigned.has(id)) return false;
      assigned.add(id);
    }
  }
  return true;
}

function assignProjectsToOverviewSection(sections, projectIds, targetId, { expand = true } = {}) {
  if (targetId && !sections.some(section => section.id === targetId)) return sections;
  return sections.map(section => section.id === targetId
    ? { ...section, collapsed: expand ? false : section.collapsed, projectIds: [...new Set([...section.projectIds, ...projectIds])] }
    : { ...section, projectIds: section.projectIds.filter(id => !projectIds.has(id)) });
}

function moveProjectOverviewBlock(records, sections, selectedIds, targetId, beforeId) {
  const target = sections.find(section => section.id === targetId);
  if (targetId && !target) return { sections: null, projects: records };
  const ranks = new Map();
  sections.forEach((section, index) => section.projectIds.forEach(id => ranks.set(id, index + 1)));
  const moving = records.filter(project => project.status !== "completed" && selectedIds.has(project.id))
    .sort((a, b) => (ranks.get(a.id) ?? 0) - (ranks.get(b.id) ?? 0) || compareProjects(a, b));
  if (!moving.length) return { sections, projects: records };
  const ids = new Set(moving.map(project => project.id));
  const targetRank = target ? sections.indexOf(target) + 1 : 0;
  const before = records.find(project => project.id === beforeId && project.status !== "completed"
    && !ids.has(project.id) && (ranks.get(project.id) ?? 0) === targetRank);
  return {
    sections: moving.every(project => (ranks.get(project.id) ?? 0) === targetRank) ? sections
      : assignProjectsToOverviewSection(sections, ids, targetId, { expand: false }),
    projects: reorderProjectBlock(records, ids, before?.id ?? null, moving)
  };
}

function hasSavedProjectContent(task) {
  return Boolean(task.savedSteps?.length || task.savedProjectLayout);
}
function validSavedProjectContent(task) {
  const steps = task.savedSteps ?? [];
  const layout = task.savedProjectLayout;
  if (!validSavedSteps(steps) || task.projectId && hasSavedProjectContent(task)) return false;
  if (layout != null && (typeof layout !== "object" || Array.isArray(layout) || !validProjectSections(layout.projectSections)
    || !Number.isSafeInteger(layout.unsectionedPosition) || layout.unsectionedPosition < 0
    || layout.unsectionedPosition > layout.projectSections.length
    || typeof layout.unsectionedCollapsed !== "boolean" || typeof layout.unsectionedHidden !== "boolean")) return false;
  const ids = new Set(layout?.projectSections.map(section => section.id));
  return !ids.has(PROJECT_ROOT_SECTION_ID) && steps.every(step => step.projectSectionId == null || ids.has(step.projectSectionId));
}
function restoredProjectLayout(task) {
  const layout = task.savedProjectLayout;
  return {
    projectSections: layout?.projectSections.map(section => ({ ...section })) ?? [],
    unsectionedPosition: layout?.unsectionedPosition ?? 0,
    unsectionedCollapsed: layout?.unsectionedCollapsed ?? false,
    unsectionedHidden: layout?.unsectionedHidden ?? false
  };
}
function restoredProjectSteps(snapshot, projectId, lists, sections, records) {
  if (!validSavedSteps(snapshot)) throw new Error("Некоректні збережені кроки");
  const listIds = new Set(lists.map(list => list.id));
  const sectionById = new Map(sections.map(section => [section.id, section]));
  const positions = new Map();
  for (const task of records) {
    const scope = taskOrderScope(task);
    positions.set(scope, Math.max(positions.get(scope) ?? -1, Number.isFinite(task.position) ? task.position : 0));
  }
  return snapshot.map((step, projectPosition) => {
    const listId = listIds.has(step.listId) ? step.listId : INBOX_LIST_ID;
    const sectionId = sectionById.get(step.sectionId)?.listId === listId ? step.sectionId : null;
    const scope = `${listId}\u0000${sectionId || ""}`;
    const position = (positions.get(scope) ?? -1) + 1;
    positions.set(scope, position);
    return createTask({ title: step.title, description: step.description, status: step.status,
      completedAt: null, listId, sectionId,
      projectId, projectSectionId: step.projectSectionId ?? null, showOutsideProject: step.showOutsideProject, projectPosition, position });
  });
}
function taskFromProject(project) {
  if (project.status === "completed") throw new Error("Лише активний проєкт можна перетворити на завдання");
  const title = String(project.title || "").trim();
  if (!title) throw new Error("Введіть назву проєкту");
  return createTask({ title, description: project.description || "", dueDate: project.dueDate || null,
    dueTime: project.dueTime || null, listId: INBOX_LIST_ID, position: 0 });
}
function projectToTaskChanges(project, records, choice, updatedAt) {
  const steps = records.filter(task => task.projectId === project.id);
  if (!["save", "keep", "delete"].includes(choice)) throw new Error("Некоректний спосіб перетворення");
  const deletedIds = choice === "keep" ? [] : steps.map(task => task.id);
  const deleted = new Set(deletedIds);
  const updates = records.filter(task => !deleted.has(task.id)).map(task => {
    const isStep = choice === "keep" && task.projectId === project.id;
    const isInboxRoot = taskOrderScope(task) === `${INBOX_LIST_ID}\u0000`;
    if (!isStep && !isInboxRoot) return task;
    return { ...task,
      ...(isStep ? { projectId: null, projectSectionId: null, showOutsideProject: false, projectPosition: null } : {}),
      ...(isInboxRoot ? { position: (Number.isFinite(task.position) ? task.position : 0) + 1 } : {}),
      updatedAt };
  });
  const task = taskFromProject(project);
  if (choice === "save") {
    const sections = project.projectSections ?? [];
    const sectionIds = new Set(sections.map(section => section.id));
    if (sections.length || project.unsectionedCollapsed || project.unsectionedHidden) {
      task.savedProjectLayout = {
        projectSections: sections.map(section => ({ ...section })),
        unsectionedPosition: orderedProjectSectionIds(project).indexOf(PROJECT_ROOT_SECTION_ID),
        unsectionedCollapsed: project.unsectionedCollapsed === true,
        unsectionedHidden: project.unsectionedHidden === true
      };
    }
    task.savedSteps = steps.filter(step => step.status === "active" && !isTaskCompleted(step)).sort(compareProjectTasks)
      .map(step => ({ title: step.title, description: step.description, status: step.status,
        listId: step.listId, sectionId: step.sectionId ?? null, showOutsideProject: step.showOutsideProject === true,
        ...(sectionIds.has(step.projectSectionId) ? { projectSectionId: step.projectSectionId } : {}) }));
  }
  return { task, updates: updates.filter(task => !records.includes(task)), deletedIds };
}
function isTaskCompleted(task) { return task.status === "completed" || task.done === true; }

function validDuration(minutes) {
  return Number.isSafeInteger(minutes) && minutes > 0;
}

function formatDuration(minutes) {
  if (!validDuration(minutes)) return "";
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} год`, minutes % 60 && `${minutes % 60} хв`].filter(Boolean).join(" ");
}

function clockMinutes(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function intervalMinutes(start, end, currentDuration) {
  if (!start || !end) return null;
  const startMinutes = clockMinutes(start);
  const difference = clockMinutes(end) - startMinutes;
  if (currentDuration >= 1440) {
    const endDay = Math.floor((startMinutes + currentDuration) / 1440);
    return endDay * 1440 + difference;
  }
  return (difference + 1440) % 1440 || null;
}

function scheduledEnd(start, minutes) {
  if (!start || !validDuration(minutes)) return null;
  const total = clockMinutes(start) + minutes;
  const time = [Math.floor(total / 60) % 24, total % 60].map(n => String(n).padStart(2, "0")).join(":");
  const days = Math.floor(total / 1440);
  return { time, offset: days ? ` +${days} дн.` : "" };
}

function groupFinishMinutes(now, duration) {
  if (!validDuration(duration)) return null;
  const minute = now.getHours() * 60 + now.getMinutes();
  return Math.ceil((minute + 3) / 5) * 5 + duration;
}

function groupDuration(taskIds, tasksById) {
  let total = 0;
  for (const id of taskIds) {
    const task = tasksById.get(id);
    if (task?.status === "active" && !isTaskCompleted(task) && validDuration(task.durationMinutes)) total += task.durationMinutes;
  }
  return total;
}

function earliestGroupTime(taskIds, tasksById) {
  let earliest = null;
  for (const id of taskIds) {
    const task = tasksById.get(id);
    if (task?.dueTime && !isTaskCompleted(task) && (!earliest || task.dueTime < earliest)) {
      earliest = task.dueTime;
    }
  }
  return earliest;
}
function completedTasksInRange(records, start, end) {
  return records.filter(task => task.status === "completed" && task.completedAt
    && !Number.isNaN(Date.parse(task.completedAt))
    && new Date(task.completedAt) >= start && new Date(task.completedAt) < end)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt) || String(a.id).localeCompare(String(b.id)));
}
function isTaskOverdue(task, localDate, localTime) {
  if (!task.dueDate || task.status !== "active" || isTaskCompleted(task)) return false;
  if (task.dueDate < localDate) return true;
  return task.dueDate === localDate && Boolean(task.dueTime) && task.dueTime <= localTime;
}
function isTaskDueToday(task, localDate) {
  return task.dueDate === localDate && task.status === "active" && !isTaskCompleted(task);
}
function isTaskInDayPlan(task, date, currentDate) {
  return isTaskDueToday(task, date) || date === currentDate && task.addedToTodayDate === date
    && task.status === "active" && !isTaskCompleted(task);
}
function setTaskAddedToToday(task, date, added, updatedAt = nowIso()) {
  if (task.status !== "active" || isTaskCompleted(task)) return task;
  const value = added ? date : null;
  if ((task.addedToTodayDate || null) === value) return task;
  return { ...task, addedToTodayDate: value, updatedAt };
}
function compareOverdueTasks(a, b) {
  return String(a.dueDate || "").localeCompare(String(b.dueDate || ""))
    || String(a.dueTime || "23:59").localeCompare(String(b.dueTime || "23:59"))
    || String(a.createdAt || "").localeCompare(String(b.createdAt || ""))
    || String(a.id).localeCompare(String(b.id));
}
function returnOverdueTasksToInbox(records, { enabled, localDate, localTime, returnedAt }) {
  if (!enabled) return records;
  const returning = records.filter(task => (task.listId || INBOX_LIST_ID) !== INBOX_LIST_ID
    && !task.returnedToInboxAt && isTaskOverdue(task, localDate, localTime)).sort(compareOverdueTasks);
  if (!returning.length) return records;
  const returningIds = new Set(returning.map(task => task.id));
  const positions = new Map(returning.map((task, position) => [task.id, position]));
  const offset = returning.length;
  return records.map(task => {
    if (returningIds.has(task.id)) return { ...task, listId: INBOX_LIST_ID, sectionId: null, position: positions.get(task.id), returnedToInboxAt: returnedAt, updatedAt: returnedAt };
    if ((task.listId || INBOX_LIST_ID) === INBOX_LIST_ID && !task.sectionId) {
      return { ...task, position: (Number.isFinite(task.position) ? task.position : 0) + offset, updatedAt: returnedAt };
    }
    return task;
  });
}
function taskOrderScope(task) {
  return `${task.listId || INBOX_LIST_ID}\u0000${task.sectionId || ""}`;
}
function detachProjectTask(task, records, updatedAt) {
  if (task.status !== "active" || !task.projectId) throw new Error("Лише активний крок проєкту можна від’єднати");
  const detached = { ...task, listId: task.listId || INBOX_LIST_ID, sectionId: null, projectId: null, projectSectionId: null, showOutsideProject: false,
    projectPosition: null, position: 0, updatedAt };
  const shifted = records.filter(item => item.id !== task.id && taskOrderScope(item) === taskOrderScope(detached))
    .map(item => ({ ...item, position: (Number.isFinite(item.position) ? item.position : 0) + 1, updatedAt }));
  return [detached, ...shifted];
}
function compareTasks(a, b) {
  const positionA = Number.isFinite(a.position) ? a.position : Number.MAX_SAFE_INTEGER;
  const positionB = Number.isFinite(b.position) ? b.position : Number.MAX_SAFE_INTEGER;
  return positionA - positionB || String(b.createdAt || "").localeCompare(String(a.createdAt || "")) || String(a.id).localeCompare(String(b.id));
}
function compareTodayTasks(a, b) {
  const positionA = Number.isSafeInteger(a.todayPosition) && a.todayPosition >= 0 ? a.todayPosition : null;
  const positionB = Number.isSafeInteger(b.todayPosition) && b.todayPosition >= 0 ? b.todayPosition : null;
  if (positionA !== null || positionB !== null) {
    if (positionA === null) return -1;
    if (positionB === null) return 1;
    if (positionA !== positionB) return positionA - positionB;
  }
  return String(b.createdAt || "").localeCompare(String(a.createdAt || "")) || String(a.id).localeCompare(String(b.id));
}
function compareDayTasks(a, b) {
  return String(b.createdAt || "").localeCompare(String(a.createdAt || "")) || String(a.id).localeCompare(String(b.id));
}
function upcomingTaskPosition(task) {
  const order = task.customFields?.upcomingOrder;
  return order && order.date === task.dueDate && Number.isSafeInteger(order.position) && order.position >= 0
    ? order.position : Infinity;
}
function compareUpcomingTasks(a, b) {
  return (upcomingTaskPosition(a) - upcomingTaskPosition(b))
    || Number(!a.dueTime) - Number(!b.dueTime)
    || String(a.dueTime || "").localeCompare(String(b.dueTime || ""))
    || compareTasks(a, b);
}
function reorderUpcomingTasks(dayTasks, selectedIds, targetId, after) {
  const ordered = dayTasks.slice().sort(compareUpcomingTasks);
  const moved = ordered.filter(task => selectedIds.has(task.id));
  const remaining = ordered.filter(task => !selectedIds.has(task.id));
  const targetIndex = remaining.findIndex(task => task.id === targetId);
  if (!moved.length || targetIndex < 0) return [];
  remaining.splice(targetIndex + Number(after), 0, ...moved);
  if (remaining.every((task, position) => task === ordered[position])) return [];
  const updatedAt = nowIso();
  return remaining.flatMap((task, position) => upcomingTaskPosition(task) === position ? [] : [{
    ...task, updatedAt,
    customFields: { ...task.customFields, upcomingOrder: { date: task.dueDate, position } }
  }]);
}
function upcomingAdvance(value, days) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return formatLocalDate(date);
}
function upcomingMonthBoundary(value, months) {
  const date = new Date(`${value}T12:00:00`);
  const day = date.getDate();
  date.setMonth(date.getMonth() + months + 1, 0);
  date.setDate(Math.min(day, date.getDate()));
  return formatLocalDate(date);
}
function dayPlanId(date) { return `day-plan:${date}`; }
function nextLocalDate(date = new Date()) {
  const next = new Date(date);
  next.setDate(next.getDate() + 1);
  return formatLocalDate(next);
}
function formatLocalDate(date) {
  return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function normalizeDayPlan(plan, visible, date) {
  if (!plan || plan.date !== date) return null;
  if (plan.groups?.length) {
    const grouped = normalizeTodayGroups(plan, visible, date);
    if (grouped) return grouped;
    const groups = new Map(plan.groups.map(group => [group.id, group]));
    const items = (plan.items || []).flatMap(item => item.type === "task" ? [item]
      : (groups.get(item.id)?.taskIds || []).map(id => ({ type: "task", id })));
    return normalizeDayPlan({ date, groups: [], items }, visible, date);
  }
  const ordered = visible.slice().sort(compareDayTasks);
  const byId = new Map(ordered.map(task => [task.id, task]));
  const seen = new Set();
  const items = [];
  for (const item of plan.items || []) if (item?.type === "task" && byId.has(item.id) && !seen.has(item.id)) {
    items.push({ type: "task", id: item.id });
    seen.add(item.id);
  }
  const missing = ordered.filter(task => !seen.has(task.id)).map(task => ({ type: "task", id: task.id }));
  return { date, groups: [], items: [...missing, ...items] };
}
function isValidDayPlanShape(plan) {
  return plan?.id === dayPlanId(plan.date) && Array.isArray(plan.groups) &&
    (plan.groups.length ? isValidTodayLayoutShape(plan) :
      Array.isArray(plan.items) && plan.items.every(item => item?.type === "task" && typeof item.id === "string" && item.id) &&
      new Set(plan.items.map(item => item.id)).size === plan.items.length);
}
function reorderDayPlan(plan, visible, date, selectedIds, beforeId) {
  const current = normalizeDayPlan(plan, visible, date) || { date, groups: [], items: visible.slice().sort(compareDayTasks).map(task => ({ type: "task", id: task.id })) };
  const selected = current.items.filter(item => selectedIds.has(item.id));
  const remaining = current.items.filter(item => !selectedIds.has(item.id));
  const index = beforeId ? remaining.findIndex(item => item.id === beforeId) : remaining.length;
  remaining.splice(index < 0 ? remaining.length : index, 0, ...selected);
  return { ...current, items: remaining };
}
function reorderTodayTaskBlock(records, visible, selectedIds, beforeId) {
  const inScope = visible.slice().sort(compareTodayTasks);
  const selected = inScope.filter(task => selectedIds.has(task.id));
  if (!selected.length) return records;
  const ordered = inScope.filter(task => !selectedIds.has(task.id));
  const index = beforeId ? ordered.findIndex(task => task.id === beforeId) : ordered.length;
  ordered.splice(index < 0 ? ordered.length : index, 0, ...selected);
  const updatedAt = nowIso();
  const replacements = new Map(ordered.map((task, todayPosition) => [task.id,
    task.todayPosition === todayPosition ? task : { ...task, todayPosition, updatedAt }
  ]));
  return records.map(task => replacements.get(task.id) || task);
}
const ACCENT_COLORS = [
  { id: "#E05A3A", tailwind: "orange", openColor: "#FD7E14", label: "Помаранчевий" },
  { id: "#3A7BD5", tailwind: "blue", openColor: "#339AF0", label: "Синій" },
  { id: "#2D9E6B", tailwind: "emerald", tailwindLabel: "Смарагдовий", openColor: "#40C057", label: "Зелений" },
  { id: "#9B59B6", tailwind: "violet", openColor: "#845EF7", label: "Фіолетовий" },
  { id: "#D4A017", tailwind: "yellow", openColor: "#FCC419", label: "Жовтий" },
  { id: "#E05E87", tailwind: "pink", openColor: "#E64980", label: "Рожевий" },
  { id: "#607D8B", tailwind: "slate", openColor: "#868E96", label: "Сірий" },
  { id: "red", tailwind: "red", label: "Червоний" },
  { id: "lime", tailwind: "lime", label: "Салатовий" },
  { id: "amber", tailwind: "amber", label: "Бурштиновий" },
  { id: "green-tw", tailwind: "green", label: "Зелений" },
  { id: "teal", tailwind: "teal", label: "Бірюзовий" },
  { id: "cyan", tailwind: "cyan", label: "Блакитний" },
  { id: "sky", tailwind: "sky", label: "Небесний" },
  { id: "indigo", tailwind: "indigo", label: "Індиго" },
  { id: "purple-tw", tailwind: "purple", label: "Пурпурний" },
  { id: "fuchsia", tailwind: "fuchsia", label: "Фуксія" },
  { id: "rose", tailwind: "rose", label: "Трояндовий" },
  { id: "stone", tailwind: "stone", label: "Кам'яний" },
  { id: "taupe", tailwind: "taupe", label: "Коричнево-сірий" }
];
const LEGACY_ACCENT_IDS = new Map([["green", "#2D9E6B"], ["purple", "#9B59B6"]]);

function resolveAccentColorId(id, palette) {
  if (palette !== "tailwind" && id === "green-tw") return LEGACY_ACCENT_IDS.get("green");
  return LEGACY_ACCENT_IDS.get(id) || ACCENT_COLORS.find(color => color.tailwind === id)?.id || id;
}

const SAND_COLOR_ID = "sand";
const OPEN_PROPS_LIST_COLORS = new Map([
  ["red", { label: "Червоний", fill: "#fa5252", hue: "red" }],
  ["#E05A3A", { label: "Помаранчевий", fill: "#fd7e14", hue: "orange" }],
  ["#D4A017", { label: "Жовтий", fill: "#fab005", hue: "yellow" }],
  ["brown", { label: "Коричневий", fill: "#a87c56", hue: "brown" }],
  [SAND_COLOR_ID, { label: "Піщаний", fill: "#867c65", hue: "sand" }],
  ["lime", { label: "Салатовий", fill: "#82c91e", hue: "lime" }],
  ["#2D9E6B", { label: "Зелений", fill: "#40c057", hue: "green" }],
  ["teal", { label: "Бірюзовий", fill: "#12b886", hue: "teal" }],
  ["cyan", { label: "Блакитний", fill: "#15aabf", hue: "cyan" }],
  ["indigo", { label: "Індиго", fill: "#4c6ef5", hue: "indigo" }],
  ["#9B59B6", { label: "Фіолетовий", fill: "#7950f2", hue: "violet" }],
  ["purple-tw", { label: "Пурпурний", fill: "#be4bdb", hue: "purple" }],
  ["#E05E87", { label: "Рожевий", fill: "#e64980", hue: "pink" }],
  ["stone", { label: "Кам’яний", fill: "#979b9d", hue: "stone" }]
]);

const TODAY_GROUP_COLORS = [
  SAND_COLOR_ID,
  ...ACCENT_COLORS.map(color => color.id),
  ...LEGACY_ACCENT_IDS.keys(),
  ...ACCENT_COLORS.filter(color => color.openColor).map(color => color.tailwind)
];
const TODAY_GROUP_NAMES = new Map([
  ["#E05A3A", "Помаранчева"], ["#3A7BD5", "Синя"], ["#2D9E6B", "Зелена"],
  ["#9B59B6", "Фіолетова"], ["#D4A017", "Жовта"], ["#E05E87", "Рожева"],
  ["#607D8B", "Сланцева"], ["red", "Червона"], ["lime", "Салатова"],
  ["amber", "Бурштинова"], ["green-tw", "Зелена"], ["teal", "Бірюзова"],
  ["cyan", "Блакитна"], ["sky", "Небесна"], ["indigo", "Індиго"],
  ["purple-tw", "Пурпурна"], ["fuchsia", "Фуксія"], ["rose", "Трояндова"],
  ["stone", "Кам'яна"], ["taupe", "Коричнево-сіра"], [SAND_COLOR_ID, "Піщана"]
]);
for (const id of TODAY_GROUP_COLORS) {
  if (!TODAY_GROUP_NAMES.has(id)) TODAY_GROUP_NAMES.set(id, TODAY_GROUP_NAMES.get(resolveAccentColorId(id, "tailwind")));
}

function isValidTodayLayoutShape(layout) {
  if (!layout || typeof layout !== "object" || Array.isArray(layout)
    || typeof layout.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(layout.date)
    || !Array.isArray(layout.groups) || !layout.groups.length || !Array.isArray(layout.items)) return false;
  const groupIds = new Set();
  const colors = new Set();
  const memberIds = new Set();
  for (const group of layout.groups) {
    if (!group || typeof group !== "object" || Array.isArray(group)
      || typeof group.id !== "string" || !group.id || groupIds.has(group.id)
      || !TODAY_GROUP_COLORS.includes(group.color) || colors.has(group.color)
      || group.title !== undefined && group.title !== null && (typeof group.title !== "string" || !group.title.trim() || group.title.length > 80)
      || typeof group.collapsed !== "boolean" || !Array.isArray(group.taskIds)) return false;
    groupIds.add(group.id);
    colors.add(group.color);
    for (const id of group.taskIds) {
      if (typeof id !== "string" || !id || memberIds.has(id)) return false;
      memberIds.add(id);
    }
  }
  const outer = new Set();
  const referencedGroups = new Set();
  for (const item of layout.items) {
    if (!item || typeof item !== "object" || Array.isArray(item)
      || !["group", "task"].includes(item.type) || typeof item.id !== "string" || !item.id) return false;
    const key = `${item.type}\u0000${item.id}`;
    if (outer.has(key) || item.type === "task" && memberIds.has(item.id)
      || item.type === "group" && !groupIds.has(item.id)) return false;
    outer.add(key);
    if (item.type === "group") referencedGroups.add(item.id);
  }
  return groupIds.size === referencedGroups.size;
}

// null means that the ordinary todayPosition order is in effect.
function normalizeTodayGroups(layout, visible, date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("Некоректна локальна дата");
  if (!layout || layout.date !== date || !Array.isArray(layout.groups) || !layout.groups.length) return null;
  const orderedTasks = visible.slice().sort(compareTodayTasks);
  const visibleIds = new Set(orderedTasks.map(task => task.id));
  const groupIds = new Set();
  const colors = new Set();
  const assigned = new Set();
  const groups = [];
  for (const group of layout.groups) {
    if (!group || typeof group.id !== "string" || !group.id || groupIds.has(group.id)
      || !TODAY_GROUP_COLORS.includes(group.color) || colors.has(group.color)) continue;
    const taskIds = [];
    for (const id of Array.isArray(group.taskIds) ? group.taskIds : []) {
      if (!visibleIds.has(id) || assigned.has(id)) continue;
      assigned.add(id);
      taskIds.push(id);
    }
    if (!taskIds.length) continue;
    groupIds.add(group.id);
    colors.add(group.color);
    groups.push({ id: group.id, color: group.color, title: typeof group.title === "string" && group.title.trim() ? group.title.trim().slice(0, 80) : null,
      collapsed: group.collapsed === true, taskIds,
      ...(validDuration(group.finishMinutes) ? { finishMinutes: group.finishMinutes } : {}) });
  }
  if (!groups.length) return null;
  const items = [];
  const seenGroups = new Set();
  const seenTasks = new Set();
  for (const item of Array.isArray(layout.items) ? layout.items : []) {
    if (item?.type === "group" && groupIds.has(item.id) && !seenGroups.has(item.id)) {
      items.push({ type: "group", id: item.id });
      seenGroups.add(item.id);
    } else if (item?.type === "task" && visibleIds.has(item.id) && !assigned.has(item.id) && !seenTasks.has(item.id)) {
      items.push({ type: "task", id: item.id });
      seenTasks.add(item.id);
    }
  }
  for (const group of groups) if (!seenGroups.has(group.id)) items.push({ type: "group", id: group.id });
  const missing = orderedTasks.filter(task => !assigned.has(task.id) && !seenTasks.has(task.id))
    .map(task => ({ type: "task", id: task.id }));
  return { date, groups, items: [...missing, ...items] };
}

function todayGroupBase(visible, date) {
  return { date, groups: [], items: visible.slice().sort(compareTodayTasks).map(task => ({ type: "task", id: task.id })) };
}

function createTodayGroup(layout, visible, date, color, selectedIds, groupId) {
  if (!TODAY_GROUP_COLORS.includes(color)) throw new Error("Невідомий колір групи");
  if (typeof groupId !== "string" || !groupId) throw new Error("Потрібен ID групи");
  const current = normalizeTodayGroups(layout, visible, date) || todayGroupBase(visible, date);
  if (current.groups.some(group => group.id === groupId || group.color === color)) throw new Error("Група або колір уже існує");
  const selected = new Set(selectedIds);
  const positions = current.items.map((item, index) => selected.has(item.id) && item.type === "task" ? index : -1).filter(index => index >= 0);
  if (!positions.length || positions.length !== selected.size) throw new Error("Виберіть видимі незгруповані завдання");
  const taskIds = positions.map(index => current.items[index].id);
  const firstId = taskIds[0];
  const items = current.items.filter(item => item.type !== "task" || !selected.has(item.id));
  const firstIndex = current.items.findIndex(item => item.type === "task" && item.id === firstId);
  const insertion = current.items.slice(0, firstIndex).filter(item => item.type !== "task" || !selected.has(item.id)).length;
  items.splice(insertion, 0, { type: "group", id: groupId });
  return { date, groups: [...current.groups, { id: groupId, color, title: null, collapsed: false, taskIds }], items };
}

function assignTodayGroupTasks(layout, visible, date, groupId, selectedIds, prepend = false) {
  const current = normalizeTodayGroups(layout, visible, date);
  if (!current) throw new Error("Немає денних груп");
  const target = current.groups.find(group => group.id === groupId);
  if (!target) throw new Error("Групу не знайдено");
  const selected = new Set(selectedIds);
  const visibleIds = new Set(visible.map(task => task.id));
  if ([...selected].some(id => !visibleIds.has(id))) throw new Error("Завдання не видно на Сьогодні");
  const ordered = current.items.flatMap(item => item.type === "task" ? [item.id]
    : current.groups.find(group => group.id === item.id).taskIds).filter(id => selected.has(id) && !target.taskIds.includes(id));
  return normalizeTodayGroups({ date, groups: current.groups.map(group => ({ ...group, taskIds: group.id === groupId
    ? prepend ? [...ordered, ...group.taskIds] : [...group.taskIds, ...ordered] : group.taskIds.filter(id => !selected.has(id)) })),
    items: current.items.filter(item => item.type !== "task" || !selected.has(item.id)) }, visible, date);
}

function removeTodayGroupTasks(layout, visible, date, groupId, selectedIds) {
  const current = normalizeTodayGroups(layout, visible, date);
  const group = current?.groups.find(item => item.id === groupId);
  if (!group) throw new Error("Групу не знайдено");
  const selected = new Set(selectedIds);
  if ([...selected].some(id => !group.taskIds.includes(id))) throw new Error("Завдання немає в групі");
  const removed = group.taskIds.filter(id => selected.has(id));
  const groups = current.groups.map(item => item.id === groupId
    ? { ...item, taskIds: item.taskIds.filter(id => !selected.has(id)) } : item).filter(item => item.taskIds.length);
  if (!groups.length) return null;
  const ranks = new Map(visible.slice().sort(compareTodayTasks).map((task, index) => [task.id, index]));
  const byGroup = new Map(groups.map(item => [item.id, item]));
  const anchor = item => item.type === "task" ? ranks.get(item.id)
    : Math.min(...byGroup.get(item.id).taskIds.map(id => ranks.get(id)));
  const items = current.items.filter(item => item.type !== "group" || byGroup.has(item.id));
  for (const id of removed.sort((a, b) => ranks.get(a) - ranks.get(b))) {
    const index = items.findIndex(item => anchor(item) > ranks.get(id));
    items.splice(index < 0 ? items.length : index, 0, { type: "task", id });
  }
  return { date, groups, items };
}

function ungroupTodayGroup(layout, visible, date, groupId) {
  const current = normalizeTodayGroups(layout, visible, date);
  const group = current?.groups.find(item => item.id === groupId);
  if (!group) throw new Error("Групу не знайдено");
  if (current.groups.length === 1) return null;
  return { date, groups: current.groups.filter(item => item.id !== groupId),
    items: current.items.flatMap(item => item.type === "group" && item.id === groupId
      ? group.taskIds.map(id => ({ type: "task", id })) : [item]) };
}

function setTodayGroupCollapsed(layout, visible, date, groupId, collapsed) {
  const current = normalizeTodayGroups(layout, visible, date);
  if (!current?.groups.some(group => group.id === groupId)) throw new Error("Групу не знайдено");
  return { ...current, groups: current.groups.map(group => group.id === groupId ? { ...group, collapsed: Boolean(collapsed) } : group) };
}

function setTodayGroupTitle(layout, visible, date, groupId, title) {
  const current = normalizeTodayGroups(layout, visible, date);
  if (!current?.groups.some(group => group.id === groupId)) throw new Error("Групу не знайдено");
  const normalized = String(title).trim();
  if (!normalized || normalized.length > 80) throw new Error("Назва групи має містити від 1 до 80 символів");
  return { ...current, groups: current.groups.map(group => group.id === groupId ? { ...group, title: normalized } : group) };
}

function recolorTodayGroup(layout, visible, date, sourceId, color, keepId = sourceId) {
  const current = normalizeTodayGroups(layout, visible, date);
  const source = current?.groups.find(group => group.id === sourceId);
  if (!source || !TODAY_GROUP_COLORS.includes(color)) throw new Error("Групу або колір не знайдено");
  const target = current.groups.find(group => group.color === color);
  if (!target || target.id === sourceId) {
    if (keepId !== sourceId) throw new Error("Невідома група для збереження");
    return { ...current, groups: current.groups.map(group => group.id === sourceId ? { ...group, color } : group) };
  }
  if (keepId !== sourceId && keepId !== target.id) throw new Error("Невідома група для збереження");
  const removedId = keepId === sourceId ? target.id : sourceId;
  const kept = keepId === sourceId ? source : target;
  const removed = keepId === sourceId ? target : source;
  return { date, groups: current.groups.filter(group => group.id !== removedId).map(group => group.id === keepId
    ? { ...kept, color, title: kept.title || TODAY_GROUP_NAMES.get(kept.color), taskIds: [...kept.taskIds, ...removed.taskIds] } : group),
    items: current.items.filter(item => item.type !== "group" || item.id !== removedId) };
}

function moveTodayOuterItem(layout, visible, date, type, id, beforeType = null, beforeId = null) {
  const current = normalizeTodayGroups(layout, visible, date);
  if (!current) throw new Error("Немає денних груп");
  const source = current.items.findIndex(item => item.type === type && item.id === id);
  if (source < 0 || (beforeId !== null && !current.items.some(item => item.type === beforeType && item.id === beforeId))) throw new Error("Елемент не знайдено");
  const items = current.items.slice();
  const [moved] = items.splice(source, 1);
  const target = beforeId === null ? items.length : items.findIndex(item => item.type === beforeType && item.id === beforeId);
  items.splice(target < 0 ? items.length : target, 0, moved);
  return { ...current, items };
}

function reorderTodayOuterTaskBlock(layout, visible, date, selectedIds, beforeType = null, beforeId = null) {
  const current = normalizeTodayGroups(layout, visible, date);
  if (!current) throw new Error("Немає денних груп");
  const selected = new Set(selectedIds);
  const moved = current.items.filter(item => item.type === "task" && selected.has(item.id));
  if (!moved.length) return current;
  const remaining = current.items.filter(item => item.type !== "task" || !selected.has(item.id));
  const target = beforeId === null ? remaining.length : remaining.findIndex(item => item.type === beforeType && item.id === beforeId);
  if (target < 0) throw new Error("Місце перестановки не знайдено");
  remaining.splice(target, 0, ...moved);
  return { ...current, items: remaining };
}

function moveDayPlanTaskBlock(layout, visible, date, selectedIds, groupId, beforeType, beforeId) {
  const current = normalizeDayPlan(layout, visible, date);
  if (!current) throw new Error("Денний план не знайдено");
  const groups = new Map(current.groups.map(group => [group.id, group]));
  const target = groups.get(groupId);
  if (groupId && !target) throw new Error("Групу не знайдено");
  const selected = new Set(selectedIds);
  const moved = current.items.flatMap(item => item.type === "task" ? [item.id] : groups.get(item.id).taskIds)
    .filter(id => selected.has(id));
  if (!moved.length) return current;
  const remaining = current.items.filter(item => item.type !== "task" || !selected.has(item.id));
  const nextGroups = current.groups.map(group => ({ ...group, taskIds: group.taskIds.filter(id => !selected.has(id)) }));
  if (target) {
    const { taskIds } = nextGroups.find(group => group.id === groupId);
    const index = beforeId === null ? taskIds.length : taskIds.indexOf(beforeId);
    if (index < 0) throw new Error("Місце перестановки не знайдено");
    taskIds.splice(index, 0, ...moved);
  } else {
    const index = beforeId === null ? remaining.length : remaining.findIndex(item => item.type === beforeType && item.id === beforeId);
    if (index < 0) throw new Error("Місце перестановки не знайдено");
    remaining.splice(index, 0, ...moved.map(id => ({ type: "task", id })));
  }
  return normalizeDayPlan({ ...current, groups: nextGroups, items: remaining }, visible, date);
}

function shiftTodayGroupTask(layout, visible, date, groupId, taskId, direction) {
  const current = normalizeTodayGroups(layout, visible, date);
  const group = current?.groups.find(item => item.id === groupId);
  if (!group || ![-1, 1].includes(direction)) throw new Error("Некоректний зсув завдання");
  const index = group.taskIds.indexOf(taskId);
  if (index < 0) throw new Error("Завдання немає в групі");
  const taskIds = group.taskIds.slice();
  const next = index + direction;
  if (next >= 0 && next < taskIds.length) [taskIds[index], taskIds[next]] = [taskIds[next], taskIds[index]];
  return { ...current, groups: current.groups.map(item => item.id === groupId ? { ...item, taskIds } : item) };
}

function reorderTodayGroupTaskBlock(layout, visible, date, groupId, selectedIds, beforeId = null) {
  const current = normalizeTodayGroups(layout, visible, date);
  const group = current?.groups.find(item => item.id === groupId);
  if (!group) throw new Error("Групу не знайдено");
  const selected = new Set(selectedIds);
  const moved = group.taskIds.filter(id => selected.has(id));
  if (!moved.length) return current;
  const remaining = group.taskIds.filter(id => !selected.has(id));
  const index = beforeId === null ? remaining.length : remaining.indexOf(beforeId);
  if (index < 0) throw new Error("Місце перестановки не знайдено");
  remaining.splice(index, 0, ...moved);
  return { ...current, groups: current.groups.map(item => item.id === groupId ? { ...item, taskIds: remaining } : item) };
}
function normalizeTaskOrder(records) {
  const groups = new Map();
  for (const task of records) {
    const scope = taskOrderScope(task);
    if (!groups.has(scope)) groups.set(scope, []);
    groups.get(scope).push(task);
  }
  const normalized = [];
  for (const group of groups.values()) {
    group.sort(compareTasks).forEach((task, position) => {
      const hasProjectFields = Object.hasOwn(task, "projectId") && Object.hasOwn(task, "projectPosition");
      normalized.push(task.position === position && hasProjectFields ? task : {
        ...task,
        projectId: task.projectId ?? null,
        projectPosition: Number.isFinite(task.projectPosition) ? task.projectPosition : null,
        position
      });
    });
  }
  return normalized;
}
function reorderTaskBlock(records, selectedIds, beforeId, scope) {
  const inScope = records.filter(task => taskOrderScope(task) === scope).sort(compareTasks);
  const selected = inScope.filter(task => selectedIds.has(task.id));
  if (!selected.length) return records;
  const remaining = inScope.filter(task => !selectedIds.has(task.id));
  const insertionIndex = beforeId ? remaining.findIndex(task => task.id === beforeId) : remaining.length;
  const ordered = remaining.slice();
  ordered.splice(insertionIndex < 0 ? remaining.length : insertionIndex, 0, ...selected);
  const now = nowIso();
  const replacements = new Map(ordered.map((task, position) => [task.id,
    task.position === position ? task : { ...task, position, updatedAt: now }
  ]));
  return records.map(task => replacements.get(task.id) || task);
}
function moveTaskBlockToSection(records, movedIds, listId, sectionId, beforeId = null) {
  const selected = new Set(movedIds);
  const moved = movedIds.map(id => records.find(task => task.id === id))
    .filter(task => task && task.listId === listId);
  if (!moved.length || moved.length !== selected.size) return records;
  const target = records.filter(task => task.listId === listId && (task.sectionId || null) === sectionId && !selected.has(task.id))
    .sort(compareTasks);
  const index = beforeId === null ? target.length : target.findIndex(task => task.id === beforeId);
  if (index < 0) return records;
  target.splice(index, 0, ...moved);
  const affected = new Set(moved.map(task => task.sectionId || null));
  affected.add(sectionId);
  const now = nowIso();
  const replacements = new Map();
  for (const sourceSectionId of affected) {
    const ordered = sourceSectionId === sectionId ? target
      : records.filter(task => task.listId === listId && (task.sectionId || null) === sourceSectionId && !selected.has(task.id)).sort(compareTasks);
    ordered.forEach((task, position) => {
      if (task.position !== position || (task.sectionId || null) !== sourceSectionId)
        replacements.set(task.id, { ...task, sectionId: sourceSectionId, position, updatedAt: now });
    });
  }
  return records.map(task => replacements.get(task.id) || task);
}
function currentProjectTask(tasks, projectId, projectRecords = []) {
  const project = projectRecords.find(project => project.id === projectId);
  const sectionOrder = new Map(orderedProjectSectionIds(project).map((id, index) => [id, index]));
  return tasks.filter(task => task.projectId === projectId && !isTaskCompleted(task))
    .sort((a, b) => (sectionOrder.get(a.projectSectionId || PROJECT_ROOT_SECTION_ID) || 0) - (sectionOrder.get(b.projectSectionId || PROJECT_ROOT_SECTION_ID) || 0)
      || compareProjectTasks(a, b))[0] || null;
}
function currentProjectStepGroupColor(task, plans) {
  if (!task) return null;
  for (const plan of plans) {
    if (!plan?.date || !isTaskDueToday(task, plan.date)) continue;
    const group = plan.groups?.find(item => item.taskIds.includes(task.id));
    if (group) return group.color;
  }
  return null;
}
function carryTodayProjectGroup(plan, records, completedTask, date, projectRecords = []) {
  if (!plan?.groups?.length || !completedTask.projectId) return null;
  const group = plan.groups.find(item => item.taskIds.includes(completedTask.id));
  if (!group || currentProjectTask(records, completedTask.projectId, projectRecords)?.id !== completedTask.id) return null;
  const updated = records.map(task => task.id === completedTask.id ? completedTask : task);
  const next = currentProjectTask(updated, completedTask.projectId, projectRecords);
  if (!next || !isTaskInDayPlan(next, date, date)) return null;
  const visible = visibleProjectTasks(updated, projectRecords).filter(task => isTaskInDayPlan(task, date, date));
  if (plan.groups.some(item => item.taskIds.includes(next.id))) return null;
  if (isAdditionalVisibleProjectStep(next) && plan.items.some(item => item.type === "task" && item.id === next.id)) return null;
  return normalizeTodayGroups({ ...plan, groups: plan.groups.map(item => item.id === group.id
    ? { ...item, taskIds: item.taskIds.map(id => id === completedTask.id ? next.id : id) }
    : item) }, visible, date);
}
function compareProjectTasks(a, b) {
  return Number(isTaskCompleted(a)) - Number(isTaskCompleted(b))
    || (a.projectPosition ?? Number.MAX_SAFE_INTEGER) - (b.projectPosition ?? Number.MAX_SAFE_INTEGER)
    || String(a.createdAt || "").localeCompare(String(b.createdAt || ""))
    || String(a.id).localeCompare(String(b.id));
}
function isAdditionalVisibleProjectStep(task) {
  return Boolean(task.projectId) && task.showOutsideProject === true && task.status === "active" && !isTaskCompleted(task);
}
function visibleProjectTasks(records, projectRecords = []) {
  const projectIds = new Set(records.map(task => task.projectId).filter(Boolean));
  const currentIds = new Set([...projectIds].map(id => currentProjectTask(records, id, projectRecords)?.id));
  return records.filter(task => !task.projectId || currentIds.has(task.id) || isAdditionalVisibleProjectStep(task));
}
function visibleListTasks(records, listId, projectRecords = []) {
  return visibleProjectTasks(records, projectRecords).filter(task => (task.listId || INBOX_LIST_ID) === listId);
}
function reorderProjectSteps(records, projectId, movedId, beforeId) {
  return reorderProjectStepBlock(records, projectId, new Set([movedId]), beforeId);
}
function reorderProjectStepBlock(records, projectId, selectedIds, beforeId) {
  const steps = records.filter(task => task.projectId === projectId && !isTaskCompleted(task)).sort(compareProjectTasks);
  const selected = steps.filter(task => selectedIds.has(task.id));
  if (!selected.length) return records;
  const ordered = steps.filter(task => !selectedIds.has(task.id));
  const index = beforeId ? ordered.findIndex(task => task.id === beforeId) : ordered.length;
  ordered.splice(index < 0 ? ordered.length : index, 0, ...selected);
  const updatedAt = nowIso();
  const replacements = new Map(ordered.map((task, projectPosition) => [task.id,
    task.projectPosition === projectPosition ? task : { ...task, projectPosition, updatedAt }
  ]));
  return records.map(task => replacements.get(task.id) || task);
}


const PROJECT_ROOT_SECTION_ID = "project-root";
function orderedProjectSectionIds(project) {
  const ids = (project?.projectSections || []).map(section => section.id);
  ids.splice(Math.min(Math.max(project?.unsectionedPosition || 0, 0), ids.length), 0, PROJECT_ROOT_SECTION_ID);
  return ids;
}
function reorderProjectSections(project, selectedIds, beforeId, updatedAt = nowIso()) {
  const original = orderedProjectSectionIds(project);
  const moving = original.filter(id => selectedIds.has(id));
  if (!moving.length || selectedIds.has(beforeId)) return project;
  const remaining = original.filter(id => !selectedIds.has(id));
  const index = beforeId == null ? remaining.length : remaining.indexOf(beforeId);
  if (index < 0) return project;
  remaining.splice(index, 0, ...moving);
  if (remaining.every((id, index) => id === original[index])) return project;
  const byId = new Map((project.projectSections || []).map(section => [section.id, section]));
  return { ...project, projectSections: remaining.filter(id => id !== PROJECT_ROOT_SECTION_ID).map(id => byId.get(id)),
    unsectionedPosition: remaining.indexOf(PROJECT_ROOT_SECTION_ID), updatedAt };
}
function renameProjectSection(project, sectionId, title, updatedAt = nowIso()) {
  title = String(title || "").trim();
  if (!title || title.length > 80) throw new Error("Введіть назву секції до 80 символів");
  const sections = project.projectSections || [];
  if (!sections.some(section => section.id === sectionId)) throw new Error("Секцію не знайдено");
  if (sections.some(section => section.id !== sectionId && section.title.toLocaleLowerCase("uk") === title.toLocaleLowerCase("uk"))) throw new Error("Секція з такою назвою вже є");
  return { ...project, projectSections: sections.map(section => section.id === sectionId ? { ...section, title } : section), updatedAt };
}
function removeProjectSections(project, taskRecords, selectedIds, deleteTasks, updatedAt = nowIso()) {
  const removed = new Set((project.projectSections || []).filter(section => selectedIds.has(section.id)).map(section => section.id));
  const affected = taskRecords.filter(task => task.projectId === project.id && removed.has(task.projectSectionId));
  return {
    project: { ...project, projectSections: (project.projectSections || []).filter(section => !removed.has(section.id)), updatedAt },
    tasks: deleteTasks ? [] : affected.map(task => ({ ...task, projectSectionId: null, updatedAt })),
    deletedTaskIds: deleteTasks ? affected.map(task => task.id) : []
  };
}

function assignProjectTasksToSection(project, taskRecords, selectedIds, sectionId = null, title = "", updatedAt = nowIso()) {
  if (project.status === "completed") throw new Error("Завершений проєкт не можна змінювати");
  const sections = project.projectSections || [];
  const sectionOrder = new Map(orderedProjectSectionIds(project).map((id, index) => [id, index]));
  const selected = taskRecords.filter(task => task.projectId === project.id && selectedIds.has(task.id))
    .sort((a, b) => Number(isTaskCompleted(a)) - Number(isTaskCompleted(b))
      || (sectionOrder.get(a.projectSectionId || PROJECT_ROOT_SECTION_ID) || 0) - (sectionOrder.get(b.projectSectionId || PROJECT_ROOT_SECTION_ID) || 0)
      || compareProjectTasks(a, b));
  if (!selected.length) throw new Error("Виберіть завдання цього проєкту");
  let updated;
  if (sectionId == null) {
    sectionId = crypto.randomUUID();
    const section = { id: sectionId, title: String(title || "").trim(), collapsed: false };
    updated = renameProjectSection({ ...project, projectSections: [...sections, section] }, sectionId, title, updatedAt);
  } else {
    if (!sections.some(section => section.id === sectionId)) throw new Error("Секцію не знайдено");
    updated = { ...project, projectSections: sections.map(section => section.id === sectionId ? { ...section, collapsed: false } : section), updatedAt };
  }
  const alreadyAssigned = selected.every(task => task.projectSectionId === sectionId);
  const members = taskRecords.filter(task => task.projectId === project.id && task.projectSectionId === sectionId && !selectedIds.has(task.id));
  const start = Math.max(-1, ...members.map(task => Number.isFinite(task.projectPosition) ? task.projectPosition : -1)) + 1;
  return { project: updated, tasks: alreadyAssigned ? [] : selected.map((task, index) => ({ ...task, projectSectionId: sectionId, projectPosition: start + index, updatedAt })) };
}

function listSectionOrder(sectionRecords, listId) {
  return sectionRecords.filter(section => section.listId === listId)
    .sort((a, b) => a.position - b.position || String(a.createdAt || "").localeCompare(String(b.createdAt || "")) || a.id.localeCompare(b.id));
}
function validListSectionTitle(sectionRecords, listId, title, exceptId = null) {
  title = String(title || "").trim();
  if (!title || title.length > 80) throw new Error("Введіть назву секції до 80 символів");
  if (sectionRecords.some(section => section.listId === listId && section.id !== exceptId && section.title.toLocaleLowerCase("uk") === title.toLocaleLowerCase("uk"))) throw new Error("Секція з такою назвою вже є");
  return title;
}
function reorderListSections(sectionRecords, listId, selectedIds, beforeId, updatedAt = nowIso()) {
  const ordered = listSectionOrder(sectionRecords, listId);
  const moving = ordered.filter(section => selectedIds.has(section.id));
  if (!moving.length || selectedIds.has(beforeId)) return { sections: [] };
  const remaining = ordered.filter(section => !selectedIds.has(section.id));
  const index = beforeId == null ? remaining.length : remaining.findIndex(section => section.id === beforeId);
  if (index < 0) return { sections: [] };
  remaining.splice(index, 0, ...moving);
  return { sections: remaining.filter((section, position) => section.position !== position).map(section => ({ ...section, position: remaining.indexOf(section), updatedAt })) };
}
function renameListSection(sectionRecords, listId, sectionId, title, updatedAt = nowIso()) {
  const section = sectionRecords.find(section => section.listId === listId && section.id === sectionId);
  if (!section) throw new Error("Секцію не знайдено в цьому списку");
  return { sections: [{ ...section, title: validListSectionTitle(sectionRecords, listId, title, sectionId), updatedAt }] };
}
function orderedListSectionTasks(taskRecords, sectionRecords, listId) {
  const order = new Map(listSectionOrder(sectionRecords, listId).map((section, index) => [section.id, index + 1]));
  return taskRecords.filter(task => task.listId === listId).sort((a, b) => Number(isTaskCompleted(a)) - Number(isTaskCompleted(b))
    || (order.get(a.sectionId) || 0) - (order.get(b.sectionId) || 0) || compareTasks(a, b));
}
function newListSection(listId, sectionRecords, title, updatedAt = nowIso()) {
  const position = Math.max(-1, ...listSectionOrder(sectionRecords, listId).map(section => section.position)) + 1;
  return createSection({ listId, title: validListSectionTitle(sectionRecords, listId, title), position, createdAt: updatedAt, updatedAt });
}
function assignListTasksToSection(list, sectionRecords, taskRecords, selectedIds, sectionId = null, title = "", updatedAt = nowIso()) {
  if (list?.kind !== "regular") throw new Error("Секції доступні лише у звичайному списку");
  const selected = orderedListSectionTasks(taskRecords, sectionRecords, list.id).filter(task => selectedIds.has(task.id));
  if (!selected.length || selected.length !== selectedIds.size) throw new Error("Виберіть завдання лише цього списку");
  let section;
  if (sectionId == null) {
    section = newListSection(list.id, sectionRecords, title, updatedAt);
    sectionId = section.id;
  } else {
    const current = sectionRecords.find(section => section.id === sectionId && section.listId === list.id);
    if (!current) throw new Error("Секцію не знайдено в цьому списку");
    section = { ...current, collapsed: false, updatedAt };
  }
  if (selected.every(task => task.sectionId === sectionId)) return { sections: [section], tasks: [] };
  const moved = moveTaskBlockToSection(taskRecords, selected.map(task => task.id), list.id, sectionId);
  return { sections: [section], tasks: moved.filter((task, index) => task !== taskRecords[index]).map(task => ({ ...task, updatedAt })) };
}
function removeListSections(sectionRecords, taskRecords, listId, selectedIds, deleteTasks, updatedAt = nowIso()) {
  const removed = new Set(sectionRecords.filter(section => section.listId === listId && selectedIds.has(section.id)).map(section => section.id));
  const members = orderedListSectionTasks(taskRecords, sectionRecords, listId).filter(task => removed.has(task.sectionId));
  const moved = !deleteTasks && members.length ? moveTaskBlockToSection(taskRecords, members.map(task => task.id), listId, null) : taskRecords;
  return { deletedSectionIds: [...removed], deletedTaskIds: deleteTasks ? members.map(task => task.id) : [],
    tasks: moved.filter((task, index) => task !== taskRecords[index]).map(task => ({ ...task, updatedAt })) };
}

const TRASH_RETENTION_ID = "trash-retention";
const TRASH_RETENTION_DAYS = [2, 7, 14, 30];
const DEFAULT_TRASH_RETENTION = 7;

function trashRetention(settings) {
  const days = settings.find(record => record.id === TRASH_RETENTION_ID)?.days;
  return TRASH_RETENTION_DAYS.includes(days) ? days : DEFAULT_TRASH_RETENTION;
}

function trashExpiresAt(entry, days) {
  return Date.parse(entry.createdAt) + days * 86400000;
}

function detachTrashStep(task) {
  return { ...task, projectId: null, projectSectionId: null, projectPosition: null, showOutsideProject: false };
}

function restoreTrashTask(task, data, projects, standalone) {
  const listId = data.lists.some(list => list.id === task.listId) ? task.listId : INBOX_LIST_ID;
  const sectionId = data.sections.some(section => section.id === task.sectionId && section.listId === listId) ? task.sectionId : null;
  const project = projects.find(project => project.id === task.projectId);
  const linked = { ...task, listId, sectionId,
    projectSectionId: project?.projectSections?.some(section => section.id === task.projectSectionId) ? task.projectSectionId : null };
  return standalone ? detachTrashStep(linked) : linked;
}

function planTrashRestore(data, ids, { standalone = false, now = Date.now() } = {}) {
  const days = trashRetention(data.settings);
  const entries = [...new Set(ids)].map(id => data.trash.find(entry => entry.id === id));
  if (!entries.length || entries.some(entry => !entry || trashExpiresAt(entry, days) <= now)) throw new Error("Запису вже немає в кошику");
  const restoredProjects = [];
  const listIds = new Set(data.lists.map(list => list.id));
  for (const entry of entries.filter(entry => entry.type === "project")) {
    const project = entry.entity;
    restoredProjects.push({ ...project,
      lastListId: listIds.has(project.lastListId) ? project.lastListId : null,
      defaultListId: listIds.has(project.defaultListId) ? project.defaultListId : null,
      defaultListSectionId: projectDefaultListSectionId(project, data.sections) });
  }
  const projects = [...data.projects, ...restoredProjects];
  const originals = entries.flatMap(entry => entry.type === "project" ? entry.steps : [entry.entity]);
  if (!standalone && originals.some(task => task.projectId && !projects.some(project => project.id === task.projectId))) {
    throw new Error("Спочатку відновіть проєкт або відновіть крок як окреме завдання");
  }
  const restoredTasks = entries.flatMap(entry => entry.type === "project"
    ? entry.steps.map(task => restoreTrashTask(task, data, projects, false))
    : [restoreTrashTask(entry.entity, data, projects, standalone)]);
  const conflicts = (restored, existing) => new Set(restored.map(record => record.id)).size !== restored.length
    || restored.some(record => existing.some(current => current.id === record.id));
  if (conflicts(restoredTasks, data.tasks) || conflicts(restoredProjects, data.projects)) {
    throw new Error("Запис із таким ідентифікатором уже існує");
  }
  return { entries, restoredProjects, restoredTasks, projects };
}
