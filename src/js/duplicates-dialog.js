// Duplicate search screen: the "duplicates" mode of the global search dialog.
const duplicates = {
  open: document.querySelector("#find-duplicates"),
  controls: document.querySelector("#duplicate-controls"),
  remember: document.querySelector("#duplicate-remember"),
  restore: document.querySelector("#duplicate-restore-skipped"),
  dialog: document.querySelector("#duplicate-merge-dialog"),
  form: document.querySelector("#duplicate-merge-form"),
  options: document.querySelector("#duplicate-merge-options"),
  error: document.querySelector("#duplicate-merge-error"),
  cancel: document.querySelector("#duplicate-merge-cancel"),
  confirm: document.querySelector("#duplicate-merge-confirm"),
  level: "normal",
  selected: new Set(),
  sessionSkips: new Set(),
  rememberedSkips: new Set(),
  sources: [],
  pairs: [],
  groups: [],
  mergeIds: [],
  merging: false
};

const duplicateDb = {
  skips: async () => {
    const record = await appDb.get("settings", DUPLICATE_SKIPS_SETTINGS_ID);
    return new Set((Array.isArray(record?.pairs) ? record.pairs : []).map(([a, b]) => duplicatePairKey(a, b)));
  },
  changeSkips: ({ add = [], remove = [] }) => readwriteSnapshot(["settings", "tasks"], (data, stores) => {
    const current = data.settings.find(record => record.id === DUPLICATE_SKIPS_SETTINGS_ID);
    const removed = new Set(remove);
    const taskIds = new Set(data.tasks.map(task => task.id));
    const keys = new Set([...(current?.pairs || []).map(([a, b]) => duplicatePairKey(a, b)), ...add]);
    const pairs = [...keys].filter(key => !removed.has(key)).map(key => key.split("\u0000"))
      .filter(pair => pair.every(id => taskIds.has(id)));
    if (!pairs.length) stores.settings.delete(DUPLICATE_SKIPS_SETTINGS_ID);
    else {
      const now = nowIso();
      stores.settings.put({ id: DUPLICATE_SKIPS_SETTINGS_ID, entityVersion: 1, pairs,
        createdAt: current?.createdAt || now, updatedAt: now });
    }
    return new Set(pairs.map(([a, b]) => duplicatePairKey(a, b)));
  }),
  // The kept task and the trash entries are written in one transaction: a failed write changes nothing.
  merge: (targetId, sourceIds) => {
    const updatedAt = nowIso();
    return moveToTrash({ taskIds: sourceIds, deletedAt: updatedAt, update: (stores, _tx, data) => {
      const records = [targetId, ...sourceIds].map(id => data.tasks.find(task => task.id === id));
      if (records.some(task => !task || task.status !== "active" || isTaskCompleted(task))) {
        throw new Error("Завдання змінилися або їх видалено. Виберіть їх знову.");
      }
      const [target, ...sources] = records;
      stores.tasks.put(stampMeaningfulEdit(target, mergeDuplicateTasks(target, sources, updatedAt)));
    } });
  }
};

function duplicateControl(action, text, label = text) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.duplicateAction = action;
  button.textContent = text;
  button.setAttribute("aria-label", label);
  return button;
}

function renderDuplicateTask(entry, task, group) {
  const row = renderSearchResult({ entry, titleMatches: [], descriptionMatches: [] });
  const label = document.createElement("label");
  label.className = "duplicate-select";
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.dataset.duplicateSelect = task.id;
  checkbox.checked = duplicates.selected.has(task.id);
  checkbox.setAttribute("aria-label", `Вибрати: ${task.title}`);
  label.append(checkbox);
  // Completing a task is not part of comparing duplicates, so the selection box takes that place.
  row.querySelector(":scope > .toggle").replaceWith(label);
  if (task.dueDate) row.querySelector(".global-search-meta").append(` · ${readableDueDate(task.dueDate, task.dueTime || "")}`);
  if (group.length > 2) {
    const button = duplicateControl("skip-task", "Не дублікат");
    button.prepend(menuIcon("project-detach"));
    row.querySelector(".global-search-action-menu [data-search-action='delete']").before(button);
  }
  return row;
}

function renderDuplicateGroup(group, index, entries, tasksById) {
  const item = document.createElement("li");
  item.className = "duplicate-group";
  item.dataset.duplicateGroup = index;
  item.setAttribute("aria-label", `Схожі завдання: ${group.length}`);
  const list = document.createElement("ul");
  list.append(...group.map(id => renderDuplicateTask(entries.get(id), tasksById.get(id), group)));
  const actions = document.createElement("div");
  actions.className = "duplicate-group-actions";
  const merge = duplicateControl("merge", "Об’єднати вибрані");
  merge.disabled = group.filter(id => duplicates.selected.has(id)).length < 2;
  actions.append(duplicateControl("skip", "Пропустити", "Пропустити групу"), merge);
  item.append(list, actions);
  return item;
}

function duplicateFocusTarget() {
  const element = document.activeElement;
  if (element.dataset.duplicateSelect) return `[data-duplicate-select="${CSS.escape(element.dataset.duplicateSelect)}"]`;
  const row = element.closest("[data-search-key]");
  return row ? `[data-search-key="${CSS.escape(row.dataset.searchKey)}"] .global-search-open` : null;
}

function updateDuplicateSearch() {
  const sources = [tasks, duplicates.level];
  if (sources.some((source, index) => source !== duplicates.sources[index])) {
    duplicates.pairs = findDuplicatePairs(tasks, duplicates.level);
    duplicates.sources = sources;
  }
  const skipped = new Set([...duplicates.sessionSkips, ...duplicates.rememberedSkips]);
  duplicates.groups = groupDuplicatePairs(duplicates.pairs, skipped);
  const found = new Set(duplicates.groups.flat());
  duplicates.selected = new Set([...duplicates.selected].filter(id => found.has(id)));

  const inResults = globalSearch.results.contains(document.activeElement);
  const focusTarget = inResults ? duplicateFocusTarget() : null;
  const entries = new Map(globalSearchEntries().filter(entry => entry.type === "task").map(entry => [entry.id, entry]));
  const tasksById = new Map(tasks.map(task => [task.id, task]));
  globalSearch.results.replaceChildren(...duplicates.groups.slice(0, globalSearch.limit)
    .map((group, index) => renderDuplicateGroup(group, index, entries, tasksById)));
  if (inResults) {
    ((focusTarget && globalSearch.results.querySelector(focusTarget)) || globalSearch.close).focus({ preventScroll: true });
  }
  globalSearch.more.hidden = duplicates.groups.length <= globalSearch.limit;
  globalSearch.createTask.hidden = true;
  duplicates.restore.hidden = !duplicates.pairs.some(({ a, b }) => skipped.has(duplicatePairKey(a, b)));
  globalSearch.status.textContent = duplicates.groups.length ? `Знайдено груп: ${duplicates.groups.length}`
    : !duplicates.restore.hidden ? "Дублікатів більше немає. Пропущені збіги приховано."
      : duplicates.level === "broad" ? "Дублікатів немає."
        : "Дублікатів немає. Щоб знайти менш схожі завдання, виберіть ширший рівень.";
  for (const button of duplicates.controls.querySelectorAll("[data-duplicate-level]")) {
    button.setAttribute("aria-pressed", String(button.dataset.duplicateLevel === duplicates.level));
  }
}

async function openDuplicateSearch() {
  const diagnosticOp = diagnostics.start("search.duplicates");
  duplicates.open.disabled = true;
  try {
    duplicates.rememberedSkips = await duplicateDb.skips();
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toast("Не вдалося прочитати пропущені збіги");
    return;
  } finally {
    duplicates.open.disabled = false;
  }
  if (openSearchDialogMode() !== "global") return;
  duplicates.sessionSkips.clear();
  duplicates.selected.clear();
  switchSearchMode("duplicates");
  recordMobileNavigation(true);
}

async function skipDuplicates(ids, taskId = null) {
  const keys = duplicateSkipKeys(ids, taskId);
  const remember = duplicates.remember.checked;
  try {
    if (remember) duplicates.rememberedSkips = await duplicateDb.changeSkips({ add: keys });
    else for (const key of keys) duplicates.sessionSkips.add(key);
  } catch (_error) {
    toast("Не вдалося запам’ятати пропуск");
    return;
  }
  refreshSearchDialog();
  toast(remember ? "Збіг більше не з’являтиметься" : "Збіг пропущено", { duration: 3000, action: async () => {
    try {
      if (remember) duplicates.rememberedSkips = await duplicateDb.changeSkips({ remove: keys });
      else for (const key of keys) duplicates.sessionSkips.delete(key);
      refreshSearchDialog();
    } catch (_error) { toast("Не вдалося скасувати дію"); }
  } });
}

function syncDuplicateMergeChoice() {
  const targetId = duplicates.form.elements["duplicate-target"]?.value;
  const selected = duplicates.mergeIds.map(id => tasks.find(task => task.id === id)).filter(Boolean);
  const target = selected.find(task => task.id === targetId);
  const problem = target ? duplicateMergeProblem(target, selected.filter(task => task !== target)) : null;
  duplicates.error.textContent = problem || "";
  duplicates.error.hidden = !problem;
  duplicates.confirm.disabled = !target || Boolean(problem) || duplicates.merging;
}

function openDuplicateMerge(ids) {
  const entries = new Map(globalSearchEntries().filter(entry => entry.type === "task").map(entry => [entry.id, entry]));
  duplicates.mergeIds = ids;
  duplicates.options.replaceChildren(...ids.map(id => {
    const { title, meta } = entries.get(id);
    const label = document.createElement("label");
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "duplicate-target";
    radio.value = id;
    const text = document.createElement("span");
    const name = document.createElement("strong");
    name.textContent = title;
    const place = document.createElement("span");
    place.className = "global-search-meta";
    const { dueDate, dueTime } = tasks.find(task => task.id === id);
    place.textContent = [meta, dueDate && readableDueDate(dueDate, dueTime || "")].filter(Boolean).join(" · ");
    text.append(name, place);
    label.append(radio, text);
    return label;
  }));
  syncDuplicateMergeChoice();
  duplicates.dialog.showModal();
  recordMobileNavigation();
}

function closeDuplicateMerge({ fromHistory = false } = {}) {
  if (!duplicates.dialog.open || duplicates.merging) return;
  duplicates.dialog.close();
  if (!fromHistory) recordMobileNavigation();
}

duplicates.open.addEventListener("click", openDuplicateSearch);
duplicates.controls.addEventListener("click", event => {
  const level = event.target.closest("[data-duplicate-level]")?.dataset.duplicateLevel;
  if (!DUPLICATE_LEVELS.includes(level) || level === duplicates.level) return;
  duplicates.level = level;
  duplicates.selected.clear();
  updateGlobalSearch({ reset: true });
});
duplicates.restore.addEventListener("click", async () => {
  try {
    duplicates.rememberedSkips = await duplicateDb.changeSkips({ remove: [...duplicates.rememberedSkips] });
    duplicates.sessionSkips.clear();
    updateGlobalSearch({ reset: true });
    globalSearch.close.focus({ preventScroll: true });
  } catch (_error) { toast("Не вдалося повернути пропущені збіги"); }
});
globalSearch.results.addEventListener("change", event => {
  const id = event.target.dataset.duplicateSelect;
  if (!id) return;
  if (event.target.checked) duplicates.selected.add(id);
  else duplicates.selected.delete(id);
  const item = event.target.closest("[data-duplicate-group]");
  item.querySelector('[data-duplicate-action="merge"]').disabled =
    duplicates.groups[item.dataset.duplicateGroup].filter(taskId => duplicates.selected.has(taskId)).length < 2;
});
globalSearch.results.addEventListener("click", event => {
  const button = event.target.closest("[data-duplicate-action]");
  if (!button || globalSearch.busy) return;
  const group = duplicates.groups[button.closest("[data-duplicate-group]").dataset.duplicateGroup];
  if (button.dataset.duplicateAction === "merge") openDuplicateMerge(group.filter(id => duplicates.selected.has(id)));
  else if (button.dataset.duplicateAction === "skip") skipDuplicates(group);
  else {
    button.closest("[popover]").hidePopover();
    skipDuplicates(group, button.closest("[data-search-key]").dataset.searchKey.slice("task:".length));
  }
});
duplicates.options.addEventListener("change", syncDuplicateMergeChoice);
duplicates.cancel.addEventListener("click", () => closeDuplicateMerge());
duplicates.dialog.addEventListener("cancel", event => {
  event.preventDefault();
  closeDuplicateMerge();
});
duplicates.form.addEventListener("submit", async event => {
  event.preventDefault();
  if (duplicates.confirm.disabled) return;
  if (!ensureCurrentDay()) {
    closeDuplicateMerge();
    return;
  }
  const targetId = duplicates.form.elements["duplicate-target"].value;
  const sourceIds = duplicates.mergeIds.filter(id => id !== targetId);
  const diagnosticOp = diagnostics.start("task.merge_duplicates", { task: targetId, count: sourceIds.length });
  duplicates.merging = true;
  duplicates.confirm.disabled = duplicates.cancel.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, duplicateDb.merge)(targetId, sourceIds);
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    duplicates.merging = false;
    syncDuplicateMergeChoice();
    duplicates.error.textContent = error instanceof DOMException ? "Не вдалося об’єднати завдання. Спробуйте ще раз." : error.message;
    duplicates.error.hidden = false;
    return;
  } finally {
    duplicates.merging = false;
    duplicates.cancel.disabled = false;
  }
  closeDuplicateMerge();
  duplicates.selected.clear();
  await refresh();
  toast(`Завдання об’єднано. До Кошика перенесено: ${sourceIds.length}`, { duration: 3000 });
});
