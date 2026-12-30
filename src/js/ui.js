const els = {
  shell: document.querySelector(".app-shell"),
  normalHeader: document.querySelector("#normal-header"),
  selectionToolbar: document.querySelector("#selection-toolbar"),
  selectionClose: document.querySelector("#selection-close"),
  selectionCount: document.querySelector("#selection-count"),
  selectionControls: document.querySelector("#selection-controls"),
  addSelectedToday: document.querySelector("#add-selected-today"),
  selectAllTasks: document.querySelector("#select-all-tasks"),
  dateSelected: document.querySelector("#date-selected"),
  listSelected: document.querySelector("#list-selected"),
  selectedListOptions: document.querySelector("#selected-list-options"),
  deleteSelected: document.querySelector("#delete-selected"),
  groupSelected: document.querySelector("#group-selected"),
  selectedGroupActions: document.querySelector("#selected-group-actions"),
  renameSelectedGroup: document.querySelector("#rename-selected-group"),
  deleteSelectedGroup: document.querySelector("#delete-selected-group"),
  recolorSelectedGroup: document.querySelector("#recolor-selected-group"),
  todayGroupRecolorBackdrop: document.querySelector("#today-group-recolor-backdrop"),
  todayGroupRecolorDialog: document.querySelector("#today-group-recolor-dialog"),
  todayGroupRecolorOptions: document.querySelector("#today-group-recolor-options"),
  todayGroupRecolorCancel: document.querySelector("#today-group-recolor-cancel"),
  todayGroupMergeBackdrop: document.querySelector("#today-group-merge-backdrop"),
  todayGroupMergeDialog: document.querySelector("#today-group-merge-dialog"),
  todayGroupMergeOptions: document.querySelector("#today-group-merge-options"),
  todayGroupMergeCancel: document.querySelector("#today-group-merge-cancel"),
  todayGroupDeleteBackdrop: document.querySelector("#today-group-delete-backdrop"),
  todayGroupDeleteDialog: document.querySelector("#today-group-delete-dialog"),
  todayGroupDeleteTitle: document.querySelector("#today-group-delete-title"),
  todayGroupDeleteKeepTasks: document.querySelector("#today-group-delete-keep-tasks"),
  todayGroupDeleteNo: document.querySelector("#today-group-delete-no"),
  todayGroupDeleteYes: document.querySelector("#today-group-delete-yes"),
  taskRestoreGroupBackdrop: document.querySelector("#task-restore-group-backdrop"),
  taskRestoreGroupDialog: document.querySelector("#task-restore-group-dialog"),
  taskRestoreGroupTitle: document.querySelector("#task-restore-group-title"),
  taskRestoreWithoutGroup: document.querySelector("#task-restore-without-group"),
  taskRestoreToGroup: document.querySelector("#task-restore-to-group"),
  todayGroupRenameBackdrop: document.querySelector("#today-group-rename-backdrop"),
  todayGroupRenameDialog: document.querySelector("#today-group-rename-dialog"),
  todayGroupRenameForm: document.querySelector("#today-group-rename-form"),
  todayGroupRenameInput: document.querySelector("#today-group-rename-input"),
  todayGroupRenameError: document.querySelector("#today-group-rename-error"),
  todayGroupRenameCancel: document.querySelector("#today-group-rename-cancel"),
  todayGroupBackdrop: document.querySelector("#today-group-backdrop"),
  todayGroupDialog: document.querySelector("#today-group-dialog"),
  todayGroupOptions: document.querySelector("#today-group-options"),
  todayGroupCancel: document.querySelector("#today-group-cancel"),
  quickTaskBackdrop: document.querySelector("#quick-task-backdrop"),
  quickTaskForm: document.querySelector("#quick-task-form"),
  quickTaskTitle: document.querySelector("#quick-task-title"),
  quickTaskDescription: document.querySelector("#quick-task-description"),
  quickTaskDetails: document.querySelector("#quick-task-details"),
  quickTaskCancel: document.querySelector("#quick-task-cancel"),
  form: document.querySelector("#task-form"),
  input: document.querySelector("#task-title"),
  description: document.querySelector("#task-description"),
  savedSteps: document.querySelector("#task-saved-steps"),
  savedStepsTitle: document.querySelector("#task-saved-steps-title"),
  savedStepsList: document.querySelector("#task-saved-steps-list"),
  taskProjectLink: document.querySelector("#task-project-link"),
  taskProjectRow: document.querySelector("#task-project-row"),
  taskProjectTrigger: document.querySelector("#task-project-trigger"),
  taskProjectOptions: document.querySelector("#task-project-options"),
  taskAttachProject: document.querySelector("#task-attach-project"),
  taskAttachDialogBackdrop: document.querySelector("#task-attach-dialog-backdrop"),
  taskAttachDialog: document.querySelector("#task-attach-dialog"),
  taskAttachProjectTrigger: document.querySelector("#task-attach-project-trigger"),
  taskAttachProjectValue: document.querySelector("#task-attach-project-value"),
  taskAttachProjectOptions: document.querySelector("#task-attach-project-options"),
  taskAttachCancel: document.querySelector("#task-attach-cancel"),
  taskAttachConfirm: document.querySelector("#task-attach-confirm"),
  taskConvertProject: document.querySelector("#task-convert-project"),
  taskConvertStepsCount: document.querySelector("#task-convert-steps-count"),
  taskDetachProject: document.querySelector("#task-detach-project"),
  taskActionsTrigger: document.querySelector("#task-actions-trigger"),
  taskAddToday: document.querySelector("#task-add-today"),
  taskActionsMenu: document.querySelector("#task-actions-menu"),
  taskDelete: document.querySelector("#task-delete"),
  taskDetachDialogBackdrop: document.querySelector("#task-detach-dialog-backdrop"),
  taskDetachDialog: document.querySelector("#task-detach-dialog"),
  taskDetachCancel: document.querySelector("#task-detach-cancel"),
  taskDetachConfirm: document.querySelector("#task-detach-confirm"),
  taskProjectValue: document.querySelector("#task-project-value"),
  date: document.querySelector("#task-date"),
  time: document.querySelector("#task-time"),
  dateLabel: document.querySelector("#date-label"),
  datePickerOpen: document.querySelector("#date-picker-open"),
  datePickerBackdrop: document.querySelector("#date-picker-backdrop"),
  datePicker: document.querySelector("#date-picker"),
  datePickerClose: document.querySelector("#date-picker-close"),
  datePickerValue: document.querySelector("#date-picker-value span:last-child"),
  datePickerSave: document.querySelector("#date-picker-save"),
  timePickerOpen: document.querySelector("#time-picker-open"),
  timePickerLabel: document.querySelector("#time-picker-label"),
  timePickerClear: document.querySelector("#time-picker-clear"),
  timeDialogBackdrop: document.querySelector("#time-dialog-backdrop"),
  timeDialog: document.querySelector("#time-dialog"),
  timeDialogClose: document.querySelector("#time-dialog-close"),
  timeDialogCancel: document.querySelector("#time-dialog-cancel"),
  timeDialogSave: document.querySelector("#time-dialog-save"),
  timeDisplayHour: document.querySelector("#time-display-hour"),
  timeDisplayMinute: document.querySelector("#time-display-minute"),
  timeDial: document.querySelector("#time-dial"),
  timeDialOptions: document.querySelector("#time-dial-options"),
  calendarPrevious: document.querySelector("#calendar-previous"),
  calendarNext: document.querySelector("#calendar-next"),
  calendarMonth: document.querySelector("#calendar-month"),
  calendarGrid: document.querySelector("#calendar-grid"),
  todayWeekday: document.querySelector("#today-weekday"),
  tomorrowWeekday: document.querySelector("#tomorrow-weekday"),
  editor: document.querySelector("#task-editor"),
  detailFields: document.querySelector(".detail-fields"),
  taskListSelect: document.querySelector("#task-list-select"),
  taskListTrigger: document.querySelector("#task-list-trigger"),
  taskListLink: document.querySelector("#task-list-link"),
  taskListValue: document.querySelector("#task-list-value"),
  taskListOptions: document.querySelector("#task-list-options"),
  taskSectionRow: document.querySelector("#task-section-row"),
  taskProjectSectionRow: document.querySelector("#task-project-section-row"),
  taskProjectSectionSelect: document.querySelector("#task-project-section-select"),
  taskSectionSelect: document.querySelector("#task-section-select"),
  taskSectionTrigger: document.querySelector("#task-section-trigger"),
  taskSectionValue: document.querySelector("#task-section-value"),
  taskSectionOptions: document.querySelector("#task-section-options"),
  desktopSaveTask: document.querySelector("#desktop-save-task"),
  detailToggle: document.querySelector("#detail-toggle"),
  editorBack: document.querySelector("#task-editor-back"),
  mainMenu: document.querySelector("#main-menu"),
  mainMenuOpen: document.querySelector("#main-menu-open"),
  navToday: document.querySelector("#nav-today"),
  daySwitch: document.querySelector("#day-switch"),
  dayChangeBackdrop: document.querySelector("#day-change-backdrop"),
  dayChangeConfirm: document.querySelector("#day-change-confirm"),
  navUpcoming: document.querySelector("#nav-upcoming"),
  navProjects: document.querySelector("#nav-projects"),
  navInbox: document.querySelector("#nav-inbox"),
  mainMenuHeading: document.querySelector("#main-menu-heading"),
  mainMenuNormalHeader: document.querySelector("#main-menu-normal-header"),
  mainMenuSelectionToolbar: document.querySelector("#main-menu-selection-toolbar"),
  mainMenuSelectionClose: document.querySelector("#main-menu-selection-close"),
  mainMenuSelectionCount: document.querySelector("#main-menu-selection-count"),
  mainMenuActiveTaskCount: document.querySelector("#main-menu-active-task-count"),
  mainMenuArchivedTaskCount: document.querySelector("#main-menu-archived-task-count"),
  mainMenuDeleteSelected: document.querySelector("#main-menu-delete-selected"),
  listSelectionDeleteBackdrop: document.querySelector("#list-selection-delete-backdrop"),
  listSelectionDeleteDialog: document.querySelector("#list-selection-delete-dialog"),
  listSelectionDeleteTitle: document.querySelector("#list-selection-delete-title"),
  listSelectionDeleteCancel: document.querySelector("#list-selection-delete-cancel"),
  listSelectionDeleteConfirm: document.querySelector("#list-selection-delete-confirm"),
  mainMenuLists: document.querySelector("#main-menu-lists"),
  mainMenuSwipeZone: document.querySelector("#main-menu-swipe-zone"),
  newListOpen: document.querySelector("#new-list-open"),
  newListForm: document.querySelector("#new-list-form"),
  newListTitle: document.querySelector("#new-list-title"),
  newListCancel: document.querySelector("#new-list-cancel"),
  settingsOpen: document.querySelector("#settings-open"),
  settingsScreen: document.querySelector("#settings-screen"),
  settingsClose: document.querySelector("#settings-close"),
  checkAppUpdate: document.querySelector("#check-app-update"),
  completedTasksOpen: document.querySelector("#completed-tasks-open"),
  completedTasksScreen: document.querySelector("#completed-tasks-screen"),
  completedTasksClose: document.querySelector("#completed-tasks-close"),
  completedTasksOverview: document.querySelector("#completed-tasks-overview"),
  completedTasksNewer: document.querySelector("#completed-tasks-newer"),
  completedTasksOlder: document.querySelector("#completed-tasks-older"),
  completedTasksRange: document.querySelector("#completed-tasks-range"),
  completedTasksEmpty: document.querySelector("#completed-tasks-empty"),
  completedTasksList: document.querySelector("#completed-tasks-list"),
  completedTaskDetail: document.querySelector("#completed-task-detail"),
  completedTaskDetailBack: document.querySelector("#completed-task-detail-back"),
  completedTaskDetailTitle: document.querySelector("#completed-task-detail-title"),
  completedTaskDetailMeta: document.querySelector("#completed-task-detail-meta"),
  completedTaskDetailDescription: document.querySelector("#completed-task-detail-description"),
  completedTaskRestore: document.querySelector("#completed-task-restore"),
  listEditorOpen: document.querySelector("#list-editor-open"),
  listMainActions: document.querySelector("#list-main-actions"),
  listMainCreateSection: document.querySelector("#list-main-create-section"),
  listEditor: document.querySelector("#list-editor"),
  listEditorClose: document.querySelector("#list-editor-close"),
  listEditorForm: document.querySelector("#list-editor-form"),
  listEditorArchived: document.querySelector("#list-editor-archived"),
  listEditorName: document.querySelector("#list-editor-name"),
  listEditorError: document.querySelector("#list-editor-error"),
  listDeleteOpen: document.querySelector("#list-delete-open"),
  listDeleteConfirm: document.querySelector("#list-delete-confirm"),
  listDeleteCancel: document.querySelector("#list-delete-cancel"),
  listDeleteConfirmButton: document.querySelector("#list-delete-confirm-button"),
  systemThemeToggle: document.querySelector("#system-theme-toggle"),
  themeToggle: document.querySelector("#theme-toggle"),
  themeLabel: document.querySelector("#theme-label"),
  searchActiveListsFirstToggle: document.querySelector("#search-active-lists-first-toggle"),
  showEarliestGroupTimeToggle: document.querySelector("#show-earliest-group-time-toggle"),
  taskDescriptionExpandedToggle: document.querySelector("#task-description-expanded-toggle"),
  inboxContinuousAddToggle: document.querySelector("#inbox-continuous-add-toggle"),
  returnOverdueToggle: document.querySelector("#return-overdue-toggle"),
  projectPreviewToggle: document.querySelector("#project-preview-toggle"),
  showCompletedProjectsToggle: document.querySelector("#show-completed-projects-toggle"),
  todayTaskCreationSelect: document.querySelector("#today-task-creation-select"),
  startScreenSelect: document.querySelector("#start-screen-select"),
  calendarRangeSelect: document.querySelector("#calendar-range-select"),
  backupExport: document.querySelector("#backup-export"),
  backupPrefix: document.querySelector("#backup-prefix"),
  backupDownloadLink: document.querySelector("#backup-download-link"),
  backupImportOpen: document.querySelector("#backup-import-open"),
  backupFile: document.querySelector("#backup-file"),
  backupLatest: document.querySelector("#backup-latest"),
  backupFolderChoose: document.querySelector("#backup-folder-choose"),
  backupFolderName: document.querySelector("#backup-folder-name"),
  backupFileList: document.querySelector("#backup-file-list"),
  backupStatus: document.querySelector("#backup-status"),
  backupPreview: document.querySelector("#backup-preview"),
  backupSummary: document.querySelector("#backup-summary"),
  backupMerge: document.querySelector("#backup-merge"),
  backupReplace: document.querySelector("#backup-replace"),
  backupCancel: document.querySelector("#backup-cancel"),
  listSwipeZone: document.querySelector("#list-swipe-zone"),
  currentListHeading: document.querySelector("#current-list-heading"),
  editorListLabel: document.querySelector("#editor-list-label"),
  editorListIcon: document.querySelector("#editor-list-icon"),
  add: document.querySelector("#add-task-btn"),
  list: document.querySelector("#task-list"),
  empty: document.querySelector("#empty-state"),
  count: document.querySelector("#task-count"),
  template: document.querySelector("#task-template"),
  toast: document.querySelector("#toast"),
  toastMessage: document.querySelector(".toast-message"),
  toastAction: document.querySelector("#toast-action")
};


const dateFormatter = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "short" });
const fullDateFormatter = new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long", year: "numeric" });
const weekdayFormatter = new Intl.DateTimeFormat("uk-UA", { weekday: "short" });
let toastTimer;
let toastAction;

function localDateValue(date = new Date()) {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function readableDate(value) {
  if (!value) return "Без дати";
  if (value === localDateValue()) return "Сьогодні";
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (value === localDateValue(yesterday)) return "Вчора";
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (value === localDateValue(tomorrow)) return "Завтра";
  return dateFormatter.format(new Date(`${value}T12:00:00`));
}

function dateTone(value, time = "") {
  if (!value) return "none";
  const today = localDateValue();
  if (value < today) return "overdue";
  if (value === today && time && new Date(`${value}T${time}:00`).getTime() < Date.now()) return "overdue";
  if (value === today) return "today";
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (value === localDateValue(tomorrow)) return "tomorrow";
  return "future";
}

function applyDateTone(element, value, time = "") {
  element.dataset.dateTone = dateTone(value, time);
  const icon = element.querySelector(".calendar-icon, .sun-icon");
  if (icon) icon.className = value === localDateValue() ? "sun-icon" : "calendar-icon";
}

function readableDueDate(date, time = "") {
  return `${readableDate(date)}${date && time ? ` · ${time}` : ""}`;
}

function updateGroupToggleLabel(toggle, collapsed) {
  toggle.setAttribute("aria-expanded", String(!collapsed));
  toggle.setAttribute("aria-label", `${collapsed ? "Розгорнути" : "Згорнути"} ${toggle.dataset.groupLabel}`);
}

function renderTaskDueDate(element, task) {
  const hasDueDate = Boolean(task.dueDate);
  const duration = formatDuration(task.durationMinutes);
  const end = scheduledEnd(task.dueTime, task.durationMinutes);
  element.classList.toggle("with-duration", Boolean(duration));
  element.hidden = !hasDueDate && !duration;
  const date = hasDueDate ? readableDueDate(task.dueDate, task.dueTime) : "";
  element.textContent = [date + (end ? `–${end.time}${end.offset}` : ""), duration].filter(Boolean).join(" · ");
  if (hasDueDate) applyDateTone(element, task.dueDate, task.dueTime);
  else delete element.dataset.dateTone;
}
function renderTaskTodayIndicator(element, task) {
  element.hidden = task.status !== "active" || task.addedToTodayDate !== localDateValue();
}

function editorState() {
  return JSON.stringify({ title: els.input.value, description: els.description.value, dueDate: els.date.value, dueTime: els.time.value, durationMinutes: editorDuration.value, listId: els.taskListSelect.value, sectionId: els.taskSectionSelect.value, projectSectionId: els.taskProjectSectionSelect.value, recurrence: readEditorRecurrence(), reminder: editorReminderSchedule() });
}

function rememberEditorState() {
  els.editor.dataset.initialState = editorState();
  updateDesktopSaveState();
}

function updateDesktopSaveState() {
  const editing = Boolean(els.editor.dataset.taskId);
  const hasTitle = Boolean(els.input.value.trim());
  const isDirty = els.editor.dataset.initialState !== editorState();
  els.desktopSaveTask.disabled = editing ? !isDirty : !hasTitle;
  document.querySelector("#task-discard-edits").hidden = !editing || !isDirty;
}

const motionReduced = matchMedia("(prefers-reduced-motion: reduce)");

// Resolve on demand. Reorder loops reuse a snapshot until appearance changes.
const reorderOptions = new Map();
new MutationObserver(() => reorderOptions.clear()).observe(document.documentElement, { attributes: true });
motionReduced.addEventListener("change", () => reorderOptions.clear());

function motionTime(style, name) {
  const match = style.getPropertyValue("--motion-" + name).trim().match(/^(\d*\.?\d+)(ms|s)$/);
  const ms = match && Number(match[1]) * (match[2] === "s" ? 1000 : 1);
  return Number.isFinite(ms) ? ms : 0;
}

function motionOptions(name, curve = "ease-swipe") {
  if (motionReduced.matches) return { duration: 0, easing: "linear" };
  const reorder = curve === "ease-reorder";
  if (reorder && reorderOptions.has(name)) return reorderOptions.get(name);
  const style = getComputedStyle(document.documentElement);
  const value = style.getPropertyValue("--" + curve).trim();
  const easing = /^(linear|ease(-in|-out|-in-out)?|cubic-bezier\(.+\))$/.test(value)
    && CSS.supports("animation-timing-function", value) ? value : "linear";
  const options = { duration: motionTime(style, name), easing };
  if (reorder) reorderOptions.set(name, options);
  return options;
}

// Cancellation also ends a visual wait. The caller owns any committed action.
function waitForMotion(animation) {
  if (!animation || motionReduced.matches) return Promise.resolve();
  const end = animation.effect?.getComputedTiming().endTime;
  if (!end || !Number.isFinite(end)) return Promise.resolve();
  return new Promise(resolve => {
    const stop = () => { animation.cancel(); finish(); };
    const finish = () => {
      clearTimeout(timer);
      motionReduced.removeEventListener("change", stop);
      resolve();
    };
    const timer = setTimeout(stop, end * 2);
    motionReduced.addEventListener("change", stop);
    animation.finished.then(finish, finish);
  });
}

function afterMotion(element, names, done) {
  const effects = motionReduced.matches ? [] : (element?.getAnimations?.() || [])
    .filter(effect => names.includes(effect.transitionProperty || effect.animationName));
  if (!effects.length) done();
  else Promise.all(effects.map(waitForMotion)).then(done);
}

// Opening a screen invalidates any pending hide and focus restoration.
const closingScreens = new WeakMap();
function afterScreenExit(screen, done) {
  closingScreens.set(screen, done);
  afterMotion(screen, ["opacity", "transform"], () => {
    if (closingScreens.get(screen) !== done) return;
    closingScreens.delete(screen);
    done();
  });
}

let taskEditorSession = 0;

const editorSaveConfirm = document.querySelector("#editor-save-confirm");

function confirmEditorSave(question, save, discard, { saveLabel = "Зберегти", discardLabel = "Не зберігати", listConversion = false, returnOnCancel = false } = {}) {
  if (editorSaveConfirm.open) return;
  editorSaveConfirm.classList.toggle("list-conversion-confirm", listConversion);
  editorSaveConfirm.oncancel = returnOnCancel ? event => {
    event.preventDefault();
    editorSaveConfirm.close();
    discard();
  } : null;
  editorSaveConfirm.querySelector("h2").textContent = question;
  editorSaveConfirm.querySelector('[value="save"]').textContent = saveLabel;
  editorSaveConfirm.querySelector('[value="discard"]').textContent = discardLabel;
  editorSaveConfirm.querySelector("form").onsubmit = event => {
    event.preventDefault();
    editorSaveConfirm.close();
    if (event.submitter.value === "save") save();
    else discard();
  };
  syncProjectDialogViewport();
  editorSaveConfirm.showModal();
}
let settingsOpenFrame;

function applyTheme(theme, { manualTheme = theme, useSystemTheme = false } = {}) {
  const normalizedTheme = theme === "dark" ? "dark" : "light";
  const normalizedManualTheme = manualTheme === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = normalizedTheme;
  els.systemThemeToggle.checked = useSystemTheme;
  els.themeToggle.disabled = useSystemTheme;
  els.themeToggle.checked = normalizedManualTheme === "dark";
  els.themeLabel.textContent = useSystemTheme
    ? `Системна · ${normalizedTheme === "dark" ? "нічна" : "денна"}`
    : normalizedManualTheme === "dark" ? "Нічна" : "Денна";
  els.themeToggle.setAttribute("aria-label", normalizedManualTheme === "dark" ? "Увімкнено нічну тему" : "Увімкнути нічну тему");
}

function taskCountsByList(tasks) {
  const counts = new Map();
  let todayCount = 0;
  const today = localDateValue();
  for (const task of visibleProjectTasks(tasks, projects)) {
    if (isTaskCompleted(task)) continue;
    const listId = task.listId || INBOX_LIST_ID;
    counts.set(listId, (counts.get(listId) || 0) + 1);
    if (isTaskInDayPlan(task, today, today)) todayCount += 1;
  }
  counts.set(TODAY_LIST_ID, todayCount);
  counts.set(TOMORROW_LIST_ID, visibleProjectTasks(tasks, projects).filter(task => isTaskDueToday(task, nextLocalDate())).length);
  return counts;
}

function sectionTaskCounts(records) {
  const counts = new Map();
  for (const task of visibleProjectTasks(records, projects)) {
    if (!task.sectionId || isTaskCompleted(task)) continue;
    counts.set(task.sectionId, (counts.get(task.sectionId) || 0) + 1);
  }
  return counts;
}

function taskTodayActionLabel(manuallyToday, dueToday) {
  if (!manuallyToday) return "Додати до «Сьогодні»";
  return dueToday ? "Зняти ручне додавання" : "Прибрати зі «Сьогодні»";
}

function setArchiveGroupExpanded(group, expanded) {
  group.querySelector(".list-archive-trigger").setAttribute("aria-expanded", String(expanded));
  group.querySelector(".list-archive-panel").inert = !expanded;
}

function rememberArchiveExpansion(state, expanded) {
  if (state.expanded === expanded) return;
  state.expanded = expanded;
  if (state.preference) {
    settingsDb.setListArchiveExpansion(state.preference, expanded).catch(() => toast("Не вдалося зберегти стан архіву"));
  }
}

function groupedListRows(lists, renderRow, container, state = { expanded: false }) {
  const rows = lists.filter(list => !isListArchived(list)).map(renderRow);
  const archived = lists.filter(isListArchived).map(renderRow);
  const inMainMenu = container === els.mainMenuLists;
  const canReorder = inMainMenu || container.id === "desktop-nav-lists";
  if (!archived.length && !canReorder) return rows;
  const group = document.createElement(inMainMenu ? "div" : "span");
  group.className = "list-archive-group";
  group.classList.toggle("list-archive-empty", !archived.length);
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "list-archive-trigger";
  trigger.textContent = "Архівовані списки";
  const panel = document.createElement(canReorder ? "div" : "span");
  panel.id = `${container.id}-archive-panel`;
  panel.className = "list-archive-panel";
  trigger.setAttribute("aria-controls", panel.id);
  const items = document.createElement(canReorder ? "div" : "span");
  items.className = "list-archive-items";
  items.append(...archived);
  panel.append(items);
  if (inMainMenu) {
    const heading = document.createElement("h2");
    heading.className = "list-section-heading";
    trigger.classList.add("list-section-toggle");
    const label = document.createElement("span");
    label.className = "list-section-label";
    label.textContent = trigger.textContent;
    const count = document.createElement("span");
    count.className = "list-section-count";
    count.textContent = String(archived.length);
    count.setAttribute("aria-label", `Списків: ${archived.length}`);
    trigger.replaceChildren(label, count);
    heading.append(trigger);
    group.append(heading, panel);
  } else {
    group.append(trigger, panel);
  }
  group.dataset.manualExpanded = String(state.expanded);
  setArchiveGroupExpanded(group, archived.length > 0 && state.expanded);
  trigger.addEventListener("click", () => {
    const expanded = trigger.getAttribute("aria-expanded") === "false";
    if (state.preference || !container.querySelector(".list-dropdown-search")?.value.trim()) {
      rememberArchiveExpansion(state, expanded);
    }
    group.dataset.manualExpanded = String(state.expanded);
    setArchiveGroupExpanded(group, expanded);
    if (!expanded) panel.querySelector(".list-dropdown-keyboard-active")?.classList.remove("list-dropdown-keyboard-active");
    state.onToggle?.(expanded);
  });
  rows.push(group);
  return rows;
}

function updateMainMenuListSelection(count) {
  els.mainMenuLists.classList.toggle("selection-mode", count > 0);
  els.mainMenuNormalHeader.hidden = count > 0;
  els.mainMenuSelectionToolbar.hidden = count === 0;
  els.mainMenuSelectionCount.textContent = `Вибрано: ${count}`;
}

function syncMenuSectionsToggle(button, expanded) {
  const label = expanded ? "Згорнути секції списків" : "Розгорнути секції списків";
  button.setAttribute("aria-expanded", String(expanded));
  button.setAttribute("aria-label", label);
  button.title = label;
  button.innerHTML = '<svg class="selection-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h11M6 12h8M6 19h8"/><path class="menu-sections-chevron" d="m16 10 3 3 3-3"/></svg>';
}

const mainMenuSectionsToggle = document.querySelector("#main-menu-sections-toggle");
mainMenuSectionsToggle.addEventListener("click", () => toggleMenuSections());

function renderMainMenuLists(lists, activeListId, selectedIds = new Set(), tasks = []) {
  updateMainMenuTaskTotals(tasks, lists);
  const counts = taskCountsByList(tasks);
  const sectionCounts = sectionTaskCounts(tasks);
  updateMainMenuListSelection(selectedIds.size);
  const query = allListsSearch.value.trim().toLocaleLowerCase("uk");
  const visible = isAllLists() ? lists.filter(list => list.kind === "regular" && displayListTitle(list).toLocaleLowerCase("uk").includes(query)) : lists;
  const archive = isAllLists() ? allListsArchive : mainMenuArchive;
  els.mainMenuLists.replaceChildren(...groupedListRows(visible, list => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "main-menu-item";
    button.dataset.listId = list.id;
    button.dataset.listKind = list.kind;
    button.dataset.listArchived = String(isListArchived(list));
    const active = list.id === activeListId;
    const selected = selectedIds.has(list.id);
    button.classList.toggle("active", active);
    button.classList.toggle("selected", selected);
    if (active) button.setAttribute("aria-current", "page");
    button.setAttribute("aria-selected", String(selected));
    const icon = document.createElement("span");
    setListGlyph(icon, list, list.id === TOMORROW_LIST_ID ? "calendar-icon" : list.kind === "today" ? "sun-icon" : "inbox-icon");
    icon.setAttribute("aria-hidden", "true");
    const count = document.createElement("span");
    count.className = "main-menu-count";
    count.textContent = String(counts.get(list.id) || 0);
    count.setAttribute("aria-label", `Завдань: ${count.textContent}`);
    const label = document.createElement("span");
    label.className = "main-menu-label";
    label.textContent = displayListTitle(list);
    button.append(icon, count, label);
    const available = list.kind === "regular" && (!isAllLists() || menuSectionsExpanded()) && !selectedIds.size
      ? listSectionOrder(sections, list.id) : [];
    if (!available.length) return button;
    const row = document.createElement("div");
    row.className = "menu-list-with-sections";
    for (const key of ["listId", "listKind", "listArchived"]) {
      row.dataset[key] = button.dataset[key];
      delete button.dataset[key];
    }
    row.append(button);
    const panel = document.createElement("div");
    panel.className = "menu-list-sections-panel";
    panel.inert = !menuSectionsExpanded();
    const items = document.createElement("div");
    items.className = "menu-list-sections-items";
    panel.append(items);
    row.append(panel);
    for (const section of available) {
      const link = document.createElement("button");
      link.type = "button";
      link.className = "menu-list-section-link";
      link.dataset.menuSectionId = section.id;
      const glyph = document.createElement("span");
      glyph.className = "list-menu-icon";
      glyph.setAttribute("aria-hidden", "true");
      const title = document.createElement("span");
      title.textContent = section.title;
      title.className = "menu-list-section-title";
      const sectionCount = document.createElement("span");
      sectionCount.className = "menu-list-section-count";
      sectionCount.textContent = String(sectionCounts.get(section.id) || 0);
      sectionCount.setAttribute("aria-label", `Завдань: ${sectionCount.textContent}`);
      link.append(glyph, title, sectionCount);
      items.append(link);
    }
    return row;
  }, els.mainMenuLists, allListsFiltered() ? allListsSearchArchive : archive));
  const allLists = isAllLists();
  const sectionsToggle = allLists ? document.querySelector("#all-lists-sections-toggle") : mainMenuSectionsToggle;
  syncMenuSectionsToggle(sectionsToggle, menuSectionsExpanded());
  const activeGroup = document.createElement("div");
  activeGroup.className = "menu-active-group";
  const heading = document.createElement("div");
  heading.className = "menu-lists-heading";
  const active = document.createElement("div");
  active.id = "menu-active-lists";
  active.className = "all-lists-active";
  const archiveGroup = els.mainMenuLists.querySelector(".list-archive-group");
  active.append(...els.mainMenuLists.querySelectorAll(':scope > [data-list-kind="regular"]'));
  const activeLabel = document.createElement("span");
  activeLabel.className = "list-section-label";
  activeLabel.textContent = "Активні списки";
  const activeCount = document.createElement("span");
  activeCount.className = "list-section-count";
  activeCount.textContent = String(active.children.length);
  activeCount.setAttribute("aria-label", `Списків: ${active.children.length}`);
  if (allLists) {
    const activeTrigger = document.createElement("button");
    activeTrigger.type = "button";
    activeTrigger.className = "active-lists-trigger list-section-toggle";
    activeTrigger.setAttribute("aria-controls", active.id);
    activeTrigger.setAttribute("aria-expanded", String(activeAllListsExpanded()));
    active.hidden = !activeAllListsExpanded();
    activeTrigger.disabled = Boolean(selectedIds.size) || allListsFiltered();
    activeTrigger.addEventListener("click", () => {
      rememberActiveAllLists(!activeAllListsExpanded());
      renderListMenu();
    });
    activeTrigger.append(activeLabel, activeCount);
    heading.append(activeTrigger);
  }
  if (allLists) activeGroup.append(heading);
  activeGroup.append(active);
  els.mainMenuLists.insertBefore(activeGroup, archiveGroup);
  if (!allLists) {
    els.mainMenuLists.insertBefore(createRemindersMenuItem(), activeGroup);
    els.mainMenuLists.insertBefore(createStaleMenuItem(), activeGroup);
  }
  if (isAllLists()) layoutAllListsColumns();
  if (isAllLists() && !visible.length) {
    const empty = document.createElement("p");
    empty.textContent = query ? "Списків не знайдено" : "Списків поки немає";
    els.mainMenuLists.prepend(empty);
  }
}

function updateMainMenuTaskTotals(tasks, lists) {
  const archivedListIds = new Set(lists.filter(isListArchived).map(list => list.id));
  const unfinishedTasks = tasks.filter(task => !isTaskCompleted(task));
  const archivedCount = unfinishedTasks.filter(task => archivedListIds.has(task.listId)).length;
  els.mainMenuActiveTaskCount.textContent = String(unfinishedTasks.length - archivedCount);
  els.mainMenuArchivedTaskCount.textContent = String(archivedCount);
}

function updateMainMenuTaskCounts(tasks, lists) {
  updateMainMenuTaskTotals(tasks, lists);
  const counts = taskCountsByList(tasks);
  for (const [selector, listId] of [["#nav-today", TODAY_LIST_ID], ["#nav-inbox", INBOX_LIST_ID]]) {
    const count = document.querySelector(`${selector} .desktop-primary-count`);
    count.textContent = String(counts.get(listId) || 0);
    count.setAttribute("aria-label", `Завдань: ${count.textContent}`);
  }
  for (const item of els.mainMenuLists.querySelectorAll("[data-list-id]")) {
    const count = item.querySelector(".main-menu-count");
    if (!count) continue;
    count.textContent = String(counts.get(item.dataset.listId) || 0);
    count.setAttribute("aria-label", `Завдань: ${count.textContent}`);
  }
  const sectionCounts = sectionTaskCounts(tasks);
  for (const link of els.mainMenuLists.querySelectorAll("[data-menu-section-id]")) {
    const count = link.querySelector(".menu-list-section-count");
    count.textContent = String(sectionCounts.get(link.dataset.menuSectionId) || 0);
    count.setAttribute("aria-label", `Завдань: ${count.textContent}`);
  }
  for (const item of document.querySelectorAll("#desktop-nav-lists [data-list-id]")) {
    const count = item.querySelector(".desktop-list-count");
    count.textContent = String(counts.get(item.dataset.listId) || 0);
    count.setAttribute("aria-label", `Завдань: ${count.textContent}`);
  }
}

function setActiveListUI(list) {
  const title = displayListTitle(list);
  els.currentListHeading.textContent = title;
  const headingDot = document.querySelector("#current-list-color");
  headingDot.hidden = list.kind !== "regular";
  setListGlyph(headingDot, list);
  const primaryNav = list.kind === "today" ? "today" : list.kind === "inbox" ? "inbox" : "overview";
  els.mainMenuOpen.dataset.currentPrimaryNav = primaryNav;
  if (els.mainMenu.hidden) setActivePrimaryNav(primaryNav);
  setListGlyph(els.editorListIcon, list, list.kind === "today" ? "sun-icon" : "inbox-icon");
  els.editorListLabel.textContent = title;
  els.listEditorOpen.hidden = list.kind !== "regular";
  els.listMainActions.hidden = list.kind !== "regular";
}

function setActivePrimaryNav(name) {
  for (const item of document.querySelectorAll(".bottom-nav [data-nav]")) {
    const active = item.dataset.nav === name;
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
  for (const item of document.querySelectorAll("#desktop-nav-lists [data-list-id]")) {
    const active = name === "overview" && item.dataset.listId === activeListId;
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  }
}

function accentColor(id, ink = false) {
  const color = ACCENT_COLORS.find(color => color.id === resolveAccentColorId(id, "tailwind"));
  if (!color) return "var(--muted)";
  const suffix = ink ? "-ink" : "";
  const fallback = color.openColor ? color.id : `var(--g-${color.tailwind}${suffix})`;
  return `var(--accent-color-${color.id.replace("#", "")}${suffix}, ${fallback})`;
}

function listColor(id) {
  const resolved = resolveAccentColorId(id, "open-color");
  const color = OPEN_PROPS_LIST_COLORS.get(resolved);
  if (!color) return accentColor(id);
  const fallback = ACCENT_COLORS.some(option => option.id === resolved) ? accentColor(id) : color.fill;
  return `var(--open-props-list-${resolved.replace("#", "")}, ${fallback})`;
}

function renderOpenProps(palette) {
  document.documentElement.setAttribute("data-open-props", "");
  document.documentElement.dataset.groupPalette = palette;
  for (const [id, { fill, hue }] of OPEN_PROPS_LIST_COLORS) {
    const token = `--open-props-list-${id.replace("#", "")}`;
    document.documentElement.style.setProperty(token, `var(--${hue}-4, ${fill})`);
  }
  for (const { id } of ACCENT_COLORS) {
    const resolved = resolveAccentColorId(id, palette);
    const { openColor, tailwind } = ACCENT_COLORS.find(color => color.id === resolved);
    const variable = `--accent-color-${id.replace("#", "")}`;
    const tailwindColor = palette === "tailwind" || !openColor;
    const fill = tailwindColor ? `var(--g-${tailwind})` : palette === "open-color" ? openColor : resolved;
    document.documentElement.style.setProperty(variable, fill);
    document.documentElement.style.setProperty(`${variable}-ink`, tailwindColor ? `var(--g-${tailwind}-ink)` : fill);
  }
}

const SHORT_GROUP_COLOR_IDS = [
  "red", "#E05A3A", "#D4A017", "lime", "#2D9E6B", "cyan", "indigo", "#E05E87", SAND_COLOR_ID
];

function todayGroupColor(id, ink = false) {
  if (SHORT_GROUP_COLOR_IDS.includes(id) || id === "#9B59B6") {
    const fill = listColor(id);
    return ink ? `color-mix(in srgb, ${fill} var(--short-group-ink-weight, 100%), black)` : fill;
  }
  const color = resolveAccentColorId(id, "tailwind");
  const accent = ACCENT_COLORS.find(option => option.id === color);
  const fallback = accentColor(id, ink);
  if (!accent) return fallback;
  const fill = `var(--short-group-${accent.tailwind}, ${fallback})`;
  return ink ? `color-mix(in srgb, ${fill} var(--short-group-ink-weight, 100%), black)` : fill;
}

function todayGroupPickerColors() {
  return SHORT_GROUP_COLOR_IDS.map(id => [id, OPEN_PROPS_LIST_COLORS.get(id).label]);
}

function createColorOption(name, id, label, selected, dot) {
  const option = document.createElement("label");
  option.title = label;
  const input = document.createElement("input");
  input.type = "radio";
  input.name = name;
  input.value = id;
  input.checked = id === selected;
  input.setAttribute("aria-label", label);
  dot.setAttribute("aria-hidden", "true");
  option.append(input, dot);
  return option;
}

function renderInterfaceAccent(value) {
  const root = document.documentElement;
  const options = document.querySelector("#interface-accent-options .color-options");
  const colors = Array.from(OPEN_PROPS_LIST_COLORS, ([id, { label }]) => ({
    id,
    label,
    key: ACCENT_COLORS.find(color => color.id === id)?.tailwind || id
  }));
  const legacy = ACCENT_COLORS.find(color => color.tailwind === value);
  const active = colors.find(color => color.key === value)
    || (legacy && { id: legacy.id, label: legacy.tailwindLabel || legacy.label, key: legacy.tailwind });
  const selected = active?.key || "default";
  options.dataset.preferredAccent = value || "default";
  root.dataset.accent = selected;
  root.style.setProperty("--palette-interface-accent",
    active ? (selected === "brown" || selected === SAND_COLOR_ID ? listColor(active.id) : accentColor(active.id)) : "");

  const legacyKey = active && !colors.some(color => color.key === selected) ? selected : "";
  if (options.dataset.legacyAccent === legacyKey) {
    for (const input of options.querySelectorAll("input")) input.checked = input.value === selected;
    return;
  }

  const restoreFocus = options.contains(document.activeElement);
  options.dataset.legacyAccent = legacyKey;
  options.replaceChildren(...[
    { key: "default", label: "За замовчуванням" },
    ...colors,
    ...(legacyKey ? [active] : [])
  ].map(({ id, key, label }) => {
    const dot = document.createElement("span");
    dot.className = "interface-accent-swatch";
    dot.dataset.accent = key;
    if (id) dot.style.backgroundColor = listColor(id);
    return createColorOption("interfaceAccent", key, label, selected, dot);
  }));
  if (restoreFocus) options.querySelector("input:checked").focus({ preventScroll: true });
}

function setListGlyph(icon, list, systemClass = "inbox-icon") {
  icon.className = list?.kind === "regular" ? "list-color-dot" : systemClass;
  icon.style.backgroundColor = list?.kind === "regular" ? listColor(list.customFields?.accentColor) : "";
}

function renderListColorOptions(picker, currentColor, { listSettings = false } = {}) {
  let selected = listSettings ? resolveAccentColorId(currentColor, "open-color") || "" : undefined;
  const options = [{ id: "", label: "Без кольору" }];
  for (const [id, { label }] of OPEN_PROPS_LIST_COLORS) options.push({ id, label });
  if (selected && !OPEN_PROPS_LIST_COLORS.has(selected)) {
    const previous = ACCENT_COLORS.find(color => color.id === resolveAccentColorId(currentColor, "tailwind"));
    const label = previous?.label;
    selected = currentColor;
    options.push({ id: currentColor, label: label ? `Поточний колір: ${label}` : "Поточний колір" });
  }
  delete picker.dataset.pickedColor;
  picker.replaceChildren(...options.map(({ id, label }) => {
    const dot = document.createElement("span");
    dot.className = "list-color-dot";
    if (id) dot.style.backgroundColor = listColor(id);
    const option = createColorOption("accentColor", id, label, selected, dot);
    const input = option.querySelector("input");
    const rememberChoice = () => { picker.dataset.pickedColor = id; };
    input.addEventListener("click", rememberChoice);
    input.addEventListener("change", rememberChoice);
    return option;
  }));
}

function createListDropdownOption(list) {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "list-dropdown-option";
    option.dataset.listId = list.id;
    option.dataset.listArchived = String(isListArchived(list));
    option.setAttribute("role", "option");
    const icon = document.createElement("span");
    setListGlyph(icon, list);
    icon.setAttribute("aria-hidden", "true");
    const label = document.createElement("span");
    label.textContent = displayListTitle(list);
    option.append(icon, label);
    return option;
}

const listDestinationOptionSelector = "[data-list-id], [data-move-list-id]";

function matchesDestinationQuery(option, query) {
  const sectionTitle = option.dataset.moveSectionTitle;
  return sectionTitle === undefined
    ? option.textContent.toLocaleLowerCase("uk-UA").includes(query)
    : Boolean(query) && sectionTitle.toLocaleLowerCase("uk-UA").includes(query);
}

function createListDropdownSearch(onBack, includeSections = false) {
  const row = document.createElement("span");
  row.className = "list-dropdown-search-row";
  const input = document.createElement("input");
  input.type = "search";
  input.className = "list-dropdown-search";
  input.placeholder = includeSections ? "Пошук списку або секції" : "Пошук списку";
  input.setAttribute("aria-label", input.placeholder);
  input.autocomplete = "off";
  input.addEventListener("input", () => {
    const container = row.parentElement;
    container.querySelectorAll(".list-dropdown-keyboard-active").forEach(option => option.classList.remove("list-dropdown-keyboard-active"));
    const query = input.value.trim().toLocaleLowerCase("uk-UA");
    const options = container.querySelectorAll(listDestinationOptionSelector);
    let visible = 0;
    for (const option of options) {
      option.hidden = !matchesDestinationQuery(option, query);
      if (!option.hidden) visible++;
    }
    container.querySelector(".list-dropdown-empty").hidden = visible > 0;
    const archive = container.querySelector(".list-archive-group");
    if (archive) {
      archive.hidden = !archive.querySelector(".list-dropdown-option:not([hidden])");
      setArchiveGroupExpanded(archive, Boolean(query) || archive.dataset.manualExpanded === "true");
    }
  });
  input.addEventListener("keydown", event => {
    if (!["ArrowDown", "ArrowUp", "Enter"].includes(event.key) || event.isComposing) return;
    const options = [...row.parentElement.querySelectorAll(listDestinationOptionSelector)].filter(option => !option.closest("[hidden], [inert]"));
    if (!options.length) return;
    event.preventDefault();
    event.stopPropagation();
    const current = options.findIndex(option => option.classList.contains("list-dropdown-keyboard-active"));
    if (event.key === "Enter") {
      (options[current < 0 ? 0 : current]).click();
      return;
    }
    const next = current < 0 ? event.key === "ArrowDown" ? 0 : options.length - 1
      : (current + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
    options.forEach(option => option.classList.remove("list-dropdown-keyboard-active"));
    options[next].classList.add("list-dropdown-keyboard-active");
    options[next].scrollIntoView({ block: "nearest" });
  });
  const back = document.createElement("button");
  back.type = "button";
  back.className = "list-dropdown-search-back";
  back.setAttribute("aria-label", onBack ? "Закрити вибір списку" : "Назад до завдань");
  back.innerHTML = '<span aria-hidden="true">←</span>';
  back.addEventListener("click", () => {
    const container = row.parentElement;
    if (onBack) onBack();
    else if (container === els.selectedListOptions) closeSelectedListDropdown();
    else if (container === els.taskListOptions) closeTaskListDropdown();
    else if (container === upcomingListOptions) closeUpcomingListDropdown({ restoreFocus: true });
    else closeProjectListDropdown({ returnFocus: true });
  });
  const empty = document.createElement("span");
  empty.className = "list-dropdown-empty";
  empty.textContent = includeSections ? "Списків або секцій не знайдено" : "Списків не знайдено";
  empty.hidden = true;
  row.append(back, input);
  return [row, empty];
}

function menuIcon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  svg.setAttribute("class", "selection-glyph");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  use.setAttribute("href", `#selection-icon-${name}`);
  svg.append(use);
  return svg;
}

const menuAnchors = new WeakMap();

function positionMenu(menu, anchor, bounds = null) {
  menuAnchors.set(menu, { anchor, bounds });
  if (!menu.hasAttribute("data-menu-positioned")) menu.classList.add("menu-measuring");
  menu.dataset.menuPositioned = "";
  menu.style.removeProperty("--menu-x");
  menu.style.removeProperty("--menu-y");
  menu.style.removeProperty("--menu-available-height");
  const viewport = window.visualViewport;
  const left = viewport?.offsetLeft || 0;
  const top = viewport?.offsetTop || 0;
  const right = left + (viewport?.width || document.documentElement.clientWidth);
  const bottom = top + (viewport?.height || window.innerHeight);
  const area = bounds?.getBoundingClientRect();
  const minX = Math.max(left, area?.left ?? left) + 12;
  const maxX = Math.min(right, area?.right ?? right) - 12;
  const minY = Math.max(top, area?.top ?? top) + 8;
  const maxY = Math.min(bottom, area?.bottom ?? bottom) - 8;
  const trigger = anchor.getBoundingClientRect();
  const rect = menu.getBoundingClientRect();
  const belowStart = Math.max(minY, trigger.bottom + 6);
  const aboveEnd = Math.min(maxY, trigger.top - 6);
  const below = Math.max(0, maxY - belowStart);
  const above = Math.max(0, aboveEnd - minY);
  const editorPicker = menu === els.taskListOptions || menu === els.taskSectionOptions;
  const opensAbove = editorPicker && above >= Math.min(rect.height, 104)
    || rect.height > below && above > below;
  const available = opensAbove ? above : below;
  const height = Math.min(rect.height, available);
  const x = Math.max(minX, Math.min(rect.left, maxX - rect.width));
  const y = opensAbove ? aboveEnd - height : belowStart;
  menu.style.setProperty("--menu-x", `${x - rect.left}px`);
  menu.style.setProperty("--menu-y", `${y - rect.top}px`);
  menu.style.setProperty("--menu-available-height", `${available}px`);
  menu.classList.remove("menu-measuring");
}

function openPositionedMenu(menu, anchor) {
  menu.classList.add("menu-measuring");
  menu.hidden = false;
  menu.scrollTop = 0;
  positionMenu(menu, anchor);
}

function menuButtons(menu) {
  return [...menu.querySelectorAll("button:not(:disabled)")].filter(button => !button.closest("[hidden], [inert]"));
}

function focusMenuItem(menu) {
  const buttons = menuButtons(menu);
  const selected = buttons.find(button => button.matches('.is-selected, [aria-selected="true"]'));
  (selected || buttons[0])?.focus({ preventScroll: true });
  if (selected) {
    const menuBounds = menu.getBoundingClientRect();
    const itemBounds = selected.getBoundingClientRect();
    if (itemBounds.bottom > menuBounds.bottom) menu.scrollTop += itemBounds.bottom - menuBounds.bottom + 6;
  }
}

function navigateMenuItems(event, menu) {
  if (event.defaultPrevented || event.target.matches("input, textarea") ||
    !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const buttons = menuButtons(menu);
  if (!buttons.length) return;
  const current = buttons.indexOf(document.activeElement);
  const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
    : event.key === "ArrowDown" ? (current + 1) % buttons.length
    : (current <= 0 ? buttons.length : current) - 1;
  event.preventDefault();
  buttons[next].focus();
}

const keyboardMenus = ".list-dropdown-options, .task-actions-menu, .project-selection-more-menu, .upcoming-selection, .global-search-action-menu, #global-search-destination, .fab-create-menu, .project-copy-menu > div";
document.addEventListener("keydown", event => {
  const menu = event.target.closest(keyboardMenus);
  if (menu) navigateMenuItems(event, menu);
});

function resetListDropdownKeyboard(container) {
  container.querySelector(".list-dropdown-search")?.blur();
}

function updateOpenMenuPositions() {
  for (const picker of document.querySelectorAll(".list-picker-sheet:not([hidden]), .move-section-picker")) {
    syncListPickerViewport(picker);
  }
  for (const menu of document.querySelectorAll("[data-menu-positioned]:not([hidden], .list-picker-sheet, .move-section-picker)")) {
    const placement = menuAnchors.get(menu);
    if (menu.offsetWidth && placement?.anchor.offsetWidth) positionMenu(menu, placement.anchor, placement.bounds);
  }
}
window.addEventListener("resize", updateOpenMenuPositions);
window.visualViewport?.addEventListener("resize", updateOpenMenuPositions);
window.visualViewport?.addEventListener("scroll", updateOpenMenuPositions);

function openListPicker(menu, { searchOnDesktop = false } = {}) {
  menu.classList.add("list-picker-sheet");
  syncListPickerViewport(menu);
  menu.hidden = false;
  menu.scrollTop = 0;
  const mobile = matchMedia("(max-width: 759px)").matches;
  if (mobile ? !menu.matches(moveDestinationPickerSelector) : searchOnDesktop) {
    menu.querySelector(".list-dropdown-search")?.focus({ preventScroll: true });
  } else focusMenuItem(menu);
}

function createListDropdownCreator(context) {
  const wrapper = document.createElement("span");
  wrapper.className = "list-dropdown-create";
  wrapper.dataset.listCreator = context;
  wrapper.setAttribute("role", "group");
  const open = document.createElement("button");
  open.type = "button";
  open.className = "list-dropdown-add";
  open.dataset.listCreateOpen = "";
  open.innerHTML = '<span class="list-dropdown-plus" aria-hidden="true">＋</span><span>Додати список</span>';
  const row = document.createElement("span");
  row.className = "list-dropdown-create-row";
  row.hidden = true;
  const input = document.createElement("input");
  input.className = "list-dropdown-create-input";
  input.type = "text";
  input.maxLength = 80;
  input.autocomplete = "off";
  input.setAttribute("aria-label", "Назва нового списку");
  const submit = document.createElement("button");
  submit.type = "button";
  submit.className = "list-dropdown-create-submit";
  submit.dataset.listCreateSubmit = "";
  submit.setAttribute("aria-label", "Створити список");
  submit.textContent = "✓";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "list-dropdown-create-cancel";
  cancel.dataset.listCreateCancel = "";
  cancel.setAttribute("aria-label", "Скасувати створення списку");
  cancel.textContent = "×";
  row.append(input, submit, cancel);
  wrapper.append(open, row);
  return wrapper;
}

function showDropdownListCreator(container) {
  const creator = container.querySelector("[data-list-creator]");
  if (!creator) return;
  creator.querySelector("[data-list-create-open]").hidden = true;
  creator.querySelector(".list-dropdown-create-row").hidden = false;
  requestAnimationFrame(() => creator.querySelector(".list-dropdown-create-input").focus());
}

function hideDropdownListCreator(container, { returnFocus = true } = {}) {
  const creator = container.querySelector("[data-list-creator]");
  if (!creator) return;
  const input = creator.querySelector(".list-dropdown-create-input");
  input.value = "";
  creator.querySelector(".list-dropdown-create-row").hidden = true;
  const open = creator.querySelector("[data-list-create-open]");
  open.hidden = false;
  if (returnFocus) open.focus({ preventScroll: true });
}

function renderTaskListOptions(lists) {
  const selectedListId = els.taskListSelect.value;
  const selectedSectionId = els.taskSectionSelect.value;
  els.taskListOptions.replaceChildren(...createListDropdownSearch(),
    ...groupedListRows(lists, createListDropdownOption, els.taskListOptions, listPickerArchive),
    createListDropdownCreator("task"));
  for (const option of els.taskListOptions.querySelectorAll("[data-list-id]")) {
    if (sections.some(section => section.listId === option.dataset.listId))
      option.querySelector("span:nth-child(2)").textContent += "…";
  }
  if (lists.some(list => list.id === selectedListId)) els.taskListSelect.value = selectedListId;
  setTaskEditorListUI(els.taskListSelect.value || lists[0]?.id);
  setTaskEditorSectionUI(els.taskListSelect.value, selectedSectionId);
}

function selectedTasksListId(tasks, selectedIds) {
  const selected = tasks.filter(task => selectedIds.has(task.id));
  return selected.length && selected.every(task => task.listId === selected[0].listId)
    ? selected[0].listId : null;
}

function renderSelectedListOptions(lists, currentListId, container = els.selectedListOptions, allowCreate = true, onBack) {
  container.classList.remove("move-section-picker");
  container.setAttribute("role", "listbox");
  container.setAttribute("aria-label", "Призначити список");
  const includeSections = container.matches(moveDestinationPickerSelector);
  const archiveState = includeSections || container.id === "list-conversion-destination"
    ? listPickerArchive : undefined;
  const renderRow = includeSections ? list => {
    const rows = document.createDocumentFragment();
    rows.append(...createMoveDestinationOptions(list));
    return rows;
  } : createListDropdownOption;
  container.replaceChildren(...createListDropdownSearch(onBack, includeSections),
    ...groupedListRows(lists, renderRow, container, archiveState),
    ...(allowCreate ? [createListDropdownCreator("selection")] : []));
  for (const option of container.querySelectorAll("[data-list-id]")) {
    const selected = option.dataset.listId === currentListId;
    option.classList.toggle("is-selected", selected);
    option.setAttribute("aria-selected", String(selected));
  }
}

function closeSelectedListDropdown({ returnFocus = false } = {}) {
  resetListDropdownKeyboard(els.selectedListOptions);
  els.selectedListOptions.hidden = true;
  els.listSelected.setAttribute("aria-expanded", "false");
  if (returnFocus) els.listSelected.focus({ preventScroll: true });
}

function openSelectedListDropdown() {
  renderSelectedListOptions(lists, selectedTasksListId(tasks, selectedTaskIds));
  els.listSelected.setAttribute("aria-expanded", "true");
  openListPicker(els.selectedListOptions);
}

function setTaskEditorListUI(listId) {
  const option = els.taskListOptions.querySelector(`[data-list-id="${CSS.escape(listId)}"]`);
  if (!option) return;
  els.taskListSelect.value = listId;
  const title = option.querySelector("span:nth-child(2)").textContent;
  const list = lists.find(item => item.id === listId);
  els.taskListValue.textContent = title;
  setListGlyph(els.editorListIcon, list, list?.kind === "today" ? "sun-icon" : "inbox-icon");
  els.editorListLabel.textContent = title;
  for (const item of els.taskListOptions.querySelectorAll("[data-list-id]")) {
    const selected = item.dataset.listId === listId;
    item.classList.toggle("is-selected", selected);
    item.setAttribute("aria-selected", String(selected));
  }
  setTaskEditorSectionUI(listId, null);
}

function listSections(listId) {
  return sections.filter(section => section.listId === listId)
    .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

function renderListSectionOptions(available, selectedId = null) {
  return [["", "Без секції"], ...available.map(section => [section.id, section.title])].map(([id, title]) => {
    const option = document.createElement("button");
    option.type = "button";
    option.className = "list-dropdown-option";
    option.dataset.sectionId = id;
    option.setAttribute("role", "option");
    option.classList.toggle("is-selected", id === selectedId);
    option.setAttribute("aria-selected", String(id === selectedId));
    const icon = menuIcon("group");
    const label = document.createElement("span");
    label.textContent = title;
    option.append(icon, label);
    return option;
  });
}

function createMoveDestinationOptions(list) {
  const [, ...options] = renderListSectionOptions(listSections(list.id));
  for (const option of options) {
    const label = option.lastElementChild;
    option.dataset.moveListId = list.id;
    option.dataset.moveSectionTitle = label.textContent;
    label.textContent += ` — ${displayListTitle(list)}`;
    option.hidden = true;
  }
  return [createListDropdownOption(list), ...options];
}

function syncListPickerViewport(picker) {
  const viewport = window.visualViewport;
  const height = viewport?.height ?? window.innerHeight;
  const bottom = Math.max(0, window.innerHeight - (viewport?.offsetTop ?? 0) - height);
  picker.style.setProperty("--list-picker-viewport-height", `${height}px`);
  picker.style.setProperty("--list-picker-viewport-bottom", `${bottom}px`);
}

const moveDestinationPickerSelector = "#selected-list-options, #project-list-options, #upcoming-list-options, #global-search-destination";

document.addEventListener("mousedown", event => {
  const picker = event.target.closest(moveDestinationPickerSelector);
  const button = event.target.closest("button[data-list-id], .move-section-header button:first-child");
  if (event.button === 0 && button && picker?.contains(button) &&
      picker.contains(document.activeElement) && document.activeElement.matches("input")) {
    event.preventDefault();
  }
});

function showMoveSectionOptions(container, listId, close) {
  const available = listSections(listId);
  if (!available.length) return false;

  const picker = container.closest("[popover]") || container;
  const previous = [...container.childNodes];
  const previousRole = container.getAttribute("role");
  const previousLabel = container.getAttribute("aria-label");
  const previousScroll = picker.scrollTop;
  const previousSearch = picker.querySelector("input[type='search'], .list-dropdown-search");
  const trigger = container.querySelector(`[data-list-id="${CSS.escape(listId)}"]`);
  const heading = document.createElement("strong");
  heading.textContent = displayListTitle(lists.find(list => list.id === listId));
  const header = document.createElement("header");
  header.className = "move-section-header";
  const back = document.createElement("button");
  back.type = "button";
  back.setAttribute("aria-label", "Назад до списків");
  back.innerHTML = '<span class="back-icon" aria-hidden="true"></span>';
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.setAttribute("aria-label", "Закрити переміщення");
  dismiss.textContent = "×";
  header.append(back, heading, dismiss);

  const rows = document.createElement("div");
  rows.className = "move-section-rows";
  const [root, ...options] = renderListSectionOptions(available);
  for (const option of [root, ...options]) {
    option.dataset.moveListId = listId;
    option.removeAttribute("role");
    option.removeAttribute("aria-selected");
    option.firstElementChild.remove();
  }
  root.classList.add("move-section-root");
  const search = document.createElement("input");
  search.type = "search";
  search.className = "list-dropdown-search";
  search.placeholder = "Пошук секції";
  search.setAttribute("aria-label", search.placeholder);
  search.autocomplete = "off";
  const empty = document.createElement("span");
  empty.className = "list-dropdown-empty";
  empty.textContent = "Секцій не знайдено";
  empty.setAttribute("role", "status");
  empty.hidden = true;
  rows.append(...options, empty);
  search.addEventListener("input", () => {
    const query = search.value.trim().toLocaleLowerCase("uk-UA");
    for (const option of options) {
      option.hidden = !option.textContent.toLocaleLowerCase("uk-UA").includes(query);
      option.classList.remove("list-dropdown-keyboard-active");
    }
    empty.hidden = options.some(option => !option.hidden);
    rows.scrollTop = 0;
  });

  back.addEventListener("click", () => {
    picker.classList.remove("move-section-picker");
    container.replaceChildren(...previous);
    if (previousRole) container.setAttribute("role", previousRole);
    if (previousLabel) container.setAttribute("aria-label", previousLabel);
    else container.removeAttribute("aria-label");
    picker.scrollTop = previousScroll;
    (previousSearch || trigger)?.focus({ preventScroll: true });
  });
  dismiss.addEventListener("click", close);

  container.setAttribute("role", "group");
  container.setAttribute("aria-label", heading.textContent);
  container.replaceChildren(header, search, rows, root);
  syncListPickerViewport(picker);
  picker.classList.add("move-section-picker");
  picker.scrollTop = 0;
  search.focus({ preventScroll: true });
  return true;
}

function setTaskEditorSectionUI(listId, sectionId) {
  const available = listSections(listId);
  els.taskSectionRow.hidden = available.length === 0;
  els.taskSectionOptions.hidden = true;
  els.taskSectionTrigger.setAttribute("aria-expanded", "false");
  const chosen = available.find(section => section.id === sectionId);
  els.taskSectionSelect.value = chosen?.id || "";
  els.taskSectionValue.textContent = chosen?.title || "Без секції";
  els.taskSectionOptions.replaceChildren(...renderListSectionOptions(available, els.taskSectionSelect.value));
}

function openTaskSectionDropdown() {
  openPositionedMenu(els.taskSectionOptions, els.taskSectionRow);
  els.taskSectionTrigger.setAttribute("aria-expanded", "true");
  focusMenuItem(els.taskSectionOptions);
}

function closeTaskSectionDropdown({ returnFocus = false } = {}) {
  els.taskSectionOptions.hidden = true;
  els.taskSectionTrigger.setAttribute("aria-expanded", "false");
  if (returnFocus) els.taskSectionTrigger.focus({ preventScroll: true });
}

function closeTaskListDropdown({ returnFocus = false } = {}) {
  resetListDropdownKeyboard(els.taskListOptions);
  els.taskListOptions.hidden = true;
  els.taskListTrigger.setAttribute("aria-expanded", "false");
  if (returnFocus) els.taskListTrigger.focus({ preventScroll: true });
}

function openTaskListDropdown() {
  closeTaskSectionDropdown();
  els.taskListTrigger.setAttribute("aria-expanded", "true");
  openListPicker(els.taskListOptions);
}

function showNewListForm() {
  els.newListForm.hidden = false;
  els.newListOpen.setAttribute("aria-expanded", "true");
  els.newListTitle.value = "";
  requestAnimationFrame(() => els.newListTitle.focus());
}

function hideNewListForm({ returnFocus = true } = {}) {
  els.newListForm.hidden = true;
  els.newListOpen.setAttribute("aria-expanded", "false");
  els.newListTitle.value = "";
  if (returnFocus) els.newListOpen.focus({ preventScroll: true });
}

function openMainMenu({ fromHistory = false, slide = false, allLists = false } = {}) {
  const changed = isAllLists() !== allLists;
  if (changed && isAllLists() && !els.mainMenu.hidden) allListsScroll = els.mainMenuLists.scrollTop;
  els.mainMenu.classList.toggle("all-lists", allLists);
  document.querySelector("#all-lists-tools").hidden = !allLists;
  els.mainMenuHeading.textContent = allLists ? "Усі списки" : "Головне меню";
  els.mainMenu.setAttribute("aria-label", els.mainMenuHeading.textContent);
  clearSearchDestination();
  if (changed || !els.mainMenu.classList.contains("is-open")) {
    clearArchivedListSelection();
    renderListMenu();
  }
  diagnostics.start("navigation.main_menu");
  closingScreens.delete(els.mainMenu);
  els.mainMenu.classList.toggle("slide-open", slide);
  els.mainMenu.hidden = false;
  els.mainMenu.classList.add("is-open");
  els.mainMenuOpen.setAttribute("aria-expanded", "true");
  setActivePrimaryNav("overview");
  document.body.classList.add("main-menu-open");
  els.mainMenuHeading.focus({ preventScroll: true });
  if (allLists) els.mainMenuLists.scrollTop = allListsScroll;
  if (!mobileNavigationEnabled() && !fromHistory) history.pushState({ mainMenu: true, allLists }, "");
}

function closeMainMenu({ fromHistory = false } = {}) {
  if (els.mainMenu.hidden || !els.mainMenu.classList.contains("is-open")) return;
  els.mainMenu.classList.remove("is-open");
  els.mainMenuOpen.setAttribute("aria-expanded", "false");
  setActivePrimaryNav(els.mainMenuOpen.dataset.currentPrimaryNav || "inbox");
  document.body.classList.remove("main-menu-open");
  afterScreenExit(els.mainMenu, () => {
    const returnFocus = els.mainMenu.contains(document.activeElement);
    els.mainMenu.hidden = true;
    hideNewListForm({ returnFocus: false });
    if (returnFocus) els.mainMenuOpen.focus();
  });
  if (!mobileNavigationEnabled() && !fromHistory && history.state?.mainMenu) history.back();
}

const settingsSearch = document.querySelector("#settings-search");
const settingsSearchResults = document.querySelector("#settings-search-results");
const settingsSearchEmpty = document.querySelector("#settings-search-empty");
const settingsList = els.settingsScreen.querySelector(".settings-list");
const settingsVersion = els.settingsScreen.querySelector(".settings-version");

function settingsSearchEntries() {
  const targets = els.settingsScreen.querySelectorAll(".settings-list .settings-row, [data-settings-keywords]");
  const available = [...targets].filter(target => {
    const hidden = target.closest("[hidden]");
    return !hidden || hidden === settingsList || hidden === settingsVersion;
  });
  return prepareSearchEntries(available.map(target => {
    const copy = target.querySelector(".settings-copy");
    const label = copy?.querySelector("strong") || target.querySelector("legend, :scope > span:first-child");
    const title = label?.textContent.trim() || target.textContent.trim();
    const heading = target.closest(".settings-group")?.querySelector("h3") || els.settingsScreen.querySelector("#settings-title");
    const section = heading.textContent;
    const relatedDescription = document.getElementById(target.getAttribute("aria-describedby"));
    const description = [copy?.querySelector("small")?.textContent, relatedDescription?.textContent,
      section, target.dataset.settingsKeywords].filter(Boolean).join(" ");
    return { title, section, description, target };
  }));
}

function updateSettingsSearch() {
  const query = settingsSearch.value.trim();
  const searching = Boolean(query);
  const matches = searching ? searchEntries(settingsSearchEntries(), query) : [];
  settingsSearchResults.replaceChildren(...matches.map(({ entry }) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const title = document.createElement("span");
    title.textContent = entry.title;
    const section = document.createElement("small");
    section.textContent = entry.section;
    button.append(title, section);
    button.addEventListener("click", () => revealSetting(entry.target));
    item.append(button);
    return item;
  }));
  settingsList.hidden = settingsVersion.hidden = searching;
  settingsSearchResults.hidden = !matches.length;
  settingsSearchEmpty.hidden = !searching || matches.length > 0;
}

function clearSettingsSearch() {
  settingsSearch.value = "";
  updateSettingsSearch();
}

function revealSetting(target) {
  clearSettingsSearch();
  target.classList.add("settings-search-target");
  for (let group = target.closest("details"); group; group = group.parentElement.closest("details")) {
    group.open = true;
  }
  if (!target.matches("button, summary")) target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: "center" });
  target.addEventListener("blur", () => target.classList.remove("settings-search-target"), { once: true });
}

settingsSearch.addEventListener("input", event => {
  if (!event.isComposing) updateSettingsSearch();
});
settingsSearch.addEventListener("compositionend", updateSettingsSearch);
document.querySelector("#settings-search-clear").addEventListener("click", () => {
  clearSettingsSearch();
  settingsSearch.focus({ preventScroll: true });
});

function openSettings() {
  diagnostics.start("navigation.settings");
  closingScreens.delete(els.settingsScreen);
  cancelAnimationFrame(settingsOpenFrame);
  els.settingsScreen.hidden = false;
  clearSettingsSearch();
  els.settingsScreen.classList.remove("is-open");
  els.settingsOpen.setAttribute("aria-expanded", "true");
  document.querySelector("#desktop-settings-open").setAttribute("aria-expanded", "true");
  document.body.classList.add("settings-open");
  settingsOpenFrame = requestAnimationFrame(() => {
    settingsOpenFrame = requestAnimationFrame(() => {
      els.settingsScreen.classList.add("is-open");
      els.settingsClose.focus({ preventScroll: true });
    });
  });
  if (!mobileNavigationEnabled()) history.pushState({ settings: true }, "");
}

function closeSettings({ fromHistory = false, returnFocus = true } = {}) {
  if (els.settingsScreen.hidden) return;
  cancelAnimationFrame(settingsOpenFrame);
  els.settingsScreen.classList.remove("is-open");
  els.settingsOpen.setAttribute("aria-expanded", "false");
  document.querySelector("#desktop-settings-open").setAttribute("aria-expanded", "false");
  document.body.classList.remove("settings-open");
  afterScreenExit(els.settingsScreen, () => {
    els.settingsScreen.hidden = true;
    if (!returnFocus) return;
    (matchMedia("(min-width: 760px)").matches && els.mainMenu.hidden
      ? document.querySelector("#desktop-settings-open") : els.settingsOpen).focus({ preventScroll: true });
  });
  if (!mobileNavigationEnabled() && !fromHistory && history.state?.settings) history.back();
}

function hideToast() {
  clearTimeout(toastTimer);
  toastAction = null;
  els.toast.classList.remove("show", "undoable");
}

function toast(message, options = {}) {
  clearTimeout(toastTimer);
  toastAction = options.action || null;
  const duration = options.duration ?? (toastAction ? 3000 : 1800);
  els.toastMessage.textContent = message;
  els.toast.classList.remove("show", "undoable");
  void els.toast.offsetWidth;
  if (toastAction) {
    els.toast.classList.add("undoable");
    els.toast.style.setProperty("--toast-duration", `${duration}ms`);
  }
  els.toast.classList.add("show");
  toastTimer = setTimeout(hideToast, duration);
}

els.toastAction.addEventListener("click", async () => {
  const action = toastAction;
  hideToast();
  if (action) await action();
});

function renderTaskProjectBadges(row, task, project) {
  const savedSteps = Array.isArray(task.savedSteps) && task.savedSteps.length > 0;
  row.querySelector(".task-project").hidden = !project;
  row.querySelector(".task-project-name").textContent = project?.title || "";
  row.querySelector(".task-saved-steps").hidden = !savedSteps;
  row.querySelector(".task-project-badges").hidden = !project && !savedSteps;
  return Boolean(project) || savedSteps;
}

function renderTaskCardDetails(row, task, taskLists, taskProjects, { contextList = null, listSections = [], showListSection = contextList?.kind === "today" } = {}) {
  row.querySelector(".task-text").textContent = task.title;
  const description = task.description?.trim();
  const preview = row.querySelector(".task-description-preview");
  const checklist = [...(description || "").matchAll(/^\s*[-*+] \[([ xX])\](?: |$)/gm)];
  const note = (description || "").split("\n").filter(line => !/^\s*[-*+] \[[ xX]\](?: |$)/.test(line)).join("\n").trim();
  preview.hidden = !note;
  preview.textContent = note ? richPreviewText(note) : "";
  const progress = row.querySelector(".task-checklist-progress");
  progress.hidden = checklist.length === 0;
  progress.querySelector(".task-checklist-count").textContent = `${checklist.filter(match => match[1].toLowerCase() === "x").length}/${checklist.length}`;
  const taskDate = row.querySelector(".task-date");
  renderTaskDueDate(taskDate, task);
  renderTaskTodayIndicator(row.querySelector(".task-today-indicator"), task);
  const hasReminder = renderTaskReminderIndicator(row.querySelector(".task-reminder-indicator"), task);
  const taskProject = taskProjects.find(project => project.id === task.projectId);
  const hasProjectBadges = renderTaskProjectBadges(row, task, taskProject);
  const taskList = taskLists.find(list => list.id === (task.listId || INBOX_LIST_ID))
    || taskLists.find(list => list.kind === "inbox");
  const taskListBadge = row.querySelector(".task-list");
  const showTaskList = contextList?.kind !== "regular" || taskList?.id !== contextList.id;
  taskListBadge.hidden = !showTaskList;
  const taskSection = showListSection && taskList?.kind === "regular"
    ? listSections.find(section => section.id === task.sectionId && section.listId === taskList.id) : null;
  const listLabel = `${displayListTitle(taskList)}${taskSection ? ` / ${taskSection.title}` : ""}`;
  row.querySelector(".task-list-name").textContent = listLabel;
  taskListBadge.title = listLabel;
  const taskListIcon = taskListBadge.querySelector(".inbox-icon");
  setListGlyph(taskListIcon, taskList);
  const manualToday = task.status === "active" && task.addedToTodayDate === localDateValue();
  row.querySelector(".task-meta-primary").hidden = taskDate.hidden && !manualToday && !hasReminder && !showTaskList;
  row.querySelector(".task-meta").hidden = taskDate.hidden && !manualToday && !hasReminder && !hasProjectBadges && !showTaskList;
  const savedStepsLabel = row.querySelector(".task-saved-steps");
  row.querySelector(".task-open").setAttribute("aria-label",
    `Відкрити деталі: ${task.title}${savedStepsLabel.hidden ? "" : `, ${savedStepsLabel.textContent}`}`);
}

function selectedTasksForToday(records, selectedIds) {
  return records.filter(task => selectedIds.has(task.id) && task.status === "active" && !isTaskCompleted(task));
}

function createCollapseAllButton(container, title) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "collapse-all";
  button.hidden = true;
  button.setAttribute("aria-controls", container.id);
  button.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="collapse-in" d="m7 5 5 5 5-5M7 19l5-5 5 5"/><path class="collapse-out" d="m7 10 5-5 5 5m-10 4 5 5 5-5"/></svg>';
  title.after(button);
  return button;
}

function syncCollapseAllButton(button, items, noun, selecting) {
  const expanded = items.some(item => !item.collapsed);
  const label = `${expanded ? "Згорнути" : "Розгорнути"} всі ${noun}`;
  button.hidden = !items.length || selecting;
  button.setAttribute("aria-expanded", String(expanded));
  button.setAttribute("aria-label", label);
  button.title = label;
}

function renderSelectedTodayAction(button, records, selectedIds) {
  const selected = selectedTasksForToday(records, selectedIds);
  const date = localDateValue();
  button.disabled = !selected.length;
  button.setAttribute("aria-pressed", String(selected.length > 0 && selected.every(task => task.addedToTodayDate === date)));
}

// Rebuilt rows have no previous computed style. Only animate changed IDs.
function selectionChanges(container, selector = ".swipe-row", key = "id") {
  const previous = new Set([...container.querySelectorAll(selector + ".selected")].map(row => row.dataset[key]));
  return (row, id, selected) => {
    if (previous.has(id) !== selected) row.classList.add(selected ? "selection-enter" : "selection-leave");
  };
}

function renderTasks(tasks, selectedIds = new Set(), taskLists = [], taskProjects = [], contextList = null, layout = null, selectedGroupIds = new Set(), listSections = []) {
  const active = tasks.filter(task => !isTaskCompleted(task));
  const markSelection = selectionChanges(els.list);
  const groupSelection = selectedGroupIds.size > 0;
  const selectionMode = selectedIds.size > 0 || groupSelection;
  const groupedToday = contextList?.kind === "today" && layout?.groups?.length > 0;
  const animateSelectionShift = selectionMode !== els.list.classList.contains("selection-mode")
    && !motionReduced.matches;
  const taskSection = animateSelectionShift ? els.list.closest(".task-section") : null;
  const previousSectionTop = taskSection?.getBoundingClientRect().top;
  taskSection?.getAnimations().forEach(animation => animation.cancel());
  els.shell.classList.toggle("selection-active", selectionMode);
  els.normalHeader.hidden = selectionMode;
  els.selectionToolbar.hidden = !selectionMode;
  els.selectionCount.textContent = groupSelection ? `Вибрано груп: ${selectedGroupIds.size}` : `Вибрано: ${selectedIds.size}`;
  els.selectionControls.hidden = groupSelection;
  const selectionMore = document.querySelector("#task-selection-more-trigger");
  selectionMore.hidden = groupSelection || !selectedIds.size;
  document.querySelector("#duplicate-selected-task").hidden = selectedIds.size !== 1;
  if (selectionMore.hidden) closeTaskSelectionMore();
  els.selectedGroupActions.hidden = !groupSelection;
  els.renameSelectedGroup.disabled = selectedGroupIds.size !== 1;
  els.recolorSelectedGroup.disabled = selectedGroupIds.size !== 1;
  els.groupSelected.hidden = contextList?.kind !== "today" || !selectedIds.size;
  const allSelected = active.length > 0 && active.every(task => selectedIds.has(task.id));
  els.selectAllTasks.setAttribute("aria-pressed", String(allSelected));
  renderSelectedTodayAction(els.addSelectedToday, active, selectedIds);
  els.list.classList.toggle("selection-mode", selectionMode);
  const rows = new Map(active.map(task => {
    const row = els.template.content.firstElementChild.cloneNode(true);
    row.dataset.id = task.id;
    row.querySelector(".today-reveal span:last-child").textContent = task.addedToTodayDate === localDateValue()
      ? task.dueDate === localDateValue() ? "Зняти сонце" : "Із «Сьогодні»" : "До «Сьогодні»";
    const selected = selectedIds.has(task.id);
    row.classList.toggle("selected", selected);
    row.setAttribute("aria-selected", String(selected));
    markSelection(row, task.id, selected);
    renderTaskCardDetails(row, task, taskLists, taskProjects, { contextList, listSections });
    return [task.id, row];
  }));
  if (groupedToday) {
    const tasksById = new Map(active.map(task => [task.id, task]));
    const groups = new Map(layout.groups.map(group => [group.id, group]));
    const selectedGroup = selectedGroupIds.size === 1 && groups.get([...selectedGroupIds][0]);
    const clock = document.querySelector("#estimate-group");
    clock.hidden = layout.date !== localDateValue() || !selectedGroup || !groupDuration(selectedGroup.taskIds, tasksById);
    clock.setAttribute("aria-pressed", String(Boolean(selectedGroup?.finishMinutes)));
    const placedIds = new Set(layout.groups.flatMap(group => group.taskIds));
    for (const item of layout.items) if (item.type === "task") placedIds.add(item.id);
    const newlyVisible = active.filter(task => !placedIds.has(task.id)).map(task => rows.get(task.id));
    els.list.replaceChildren(...newlyVisible, ...layout.items.map(item => {
      if (item.type === "task") return rows.get(item.id);
      const group = groups.get(item.id);
      if (!group) return null;
      const wrapper = document.createElement("li");
      wrapper.className = "today-group";
      wrapper.dataset.groupId = group.id;
      wrapper.classList.toggle("selected", selectedGroupIds.has(group.id));
      wrapper.setAttribute("aria-selected", String(selectedGroupIds.has(group.id)));
      wrapper.style.setProperty("--group-color", todayGroupColor(group.color));
      wrapper.style.setProperty("--group-ink", todayGroupColor(group.color, true));
      const heading = document.createElement("h2");
      heading.className = "today-group-heading";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "today-group-toggle";
      toggle.setAttribute("aria-controls", `today-group-tasks-${group.id}`);
      const groupTitle = group.title || TODAY_GROUP_NAMES.get(group.color);
      const duration = formatDuration(groupDuration(group.taskIds, tasksById));
      const earliest = showEarliestGroupTime ? earliestGroupTime(group.taskIds, tasksById) : null;
      toggle.dataset.groupLabel = `групу «${groupTitle}»${duration ? `, залишилось ${duration}` : ""}${earliest ? `, найраніший час ${earliest}` : ""}`;
      const finish = layout.date === localDateValue() && scheduledEnd("00:00", group.finishMinutes);
      if (finish && duration) toggle.dataset.groupLabel += `, розрахункове завершення ${finish.time}${finish.offset}`;
      updateGroupToggleLabel(toggle, group.collapsed);
      const label = document.createElement("span");
      label.className = "today-group-label";
      const count = document.createElement("span");
      count.className = "today-group-count";
      count.textContent = group.taskIds.filter(id => rows.has(id)).length;
      const name = document.createElement("span");
      name.className = "today-group-name";
      name.textContent = groupTitle;
      label.append(name, "\u00a0", count);
      if (earliest) {
        const time = document.createElement("time");
        time.className = "today-group-time";
        time.dateTime = earliest;
        time.textContent = earliest;
        label.append(time);
      }
      if (duration) {
        const total = document.createElement("span");
        total.className = "today-group-duration";
        if (finish) {
          const icon = document.querySelector("#estimate-group svg").cloneNode(true);
          const detail = document.createElement("small");
          detail.textContent = `(${duration})`;
          total.append(icon, finish.time + finish.offset, detail);
        } else total.textContent = duration;
        label.append(total);
      }
      toggle.append(label);
      const add = document.createElement("button");
      add.type = "button";
      add.className = "today-group-add";
      add.setAttribute("aria-label", `Додати завдання до групи «${groupTitle}»`);
      add.setAttribute("aria-haspopup", "dialog");
      heading.append(toggle, add);
      const members = document.createElement("ul");
      members.className = "today-group-tasks";
      members.id = `today-group-tasks-${group.id}`;
      members.hidden = group.collapsed;
      members.append(...group.taskIds.map(id => rows.get(id)).filter(Boolean));
      wrapper.append(heading, members);
      return wrapper;
    }).filter(Boolean));
  } else if (contextList?.kind === "today" && layout?.items?.length) {
    const placed = new Set(layout.items.map(item => item.id));
    els.list.replaceChildren(...active.filter(task => !placed.has(task.id)).map(task => rows.get(task.id)),
      ...layout.items.map(item => rows.get(item.id)).filter(Boolean));
  } else if (contextList?.kind === "regular" && listSections.some(section => section.listId === contextList.id)) {
    const currentSections = listSectionOrder(listSections, contextList.id);
    const validIds = new Set(currentSections.map(section => section.id));
    const rootRows = active.filter(task => !task.sectionId || !validIds.has(task.sectionId)).map(task => rows.get(task.id));
    const sectionRows = currentSections.map(section => {
      const wrapper = document.createElement("li");
      wrapper.className = "list-section";
      wrapper.dataset.sectionId = section.id;
      const heading = document.createElement("h2");
      heading.className = "list-section-heading";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "list-section-toggle";
      toggle.setAttribute("aria-expanded", String(section.collapsed !== true));
      toggle.setAttribute("aria-label", `${section.collapsed === true ? "Розгорнути" : "Згорнути"} секцію «${section.title}»`);
      const label = document.createElement("span");
      label.className = "list-section-label";
      label.textContent = section.title;
      const count = document.createElement("span");
      count.className = "list-section-count";
      const sectionTasks = active.filter(task => task.sectionId === section.id);
      count.textContent = String(sectionTasks.length);
      toggle.append(label, count);
      const add = document.createElement("button");
      add.type = "button";
      add.className = "today-group-add list-section-add";
      add.setAttribute("aria-label", `Додати завдання до секції «${section.title}»`);
      add.setAttribute("aria-haspopup", "dialog");
      heading.append(toggle, add);
      const members = document.createElement("ul");
      members.className = "list-section-tasks";
      members.id = `list-section-tasks-${section.id}`;
      toggle.setAttribute("aria-controls", members.id);
      members.hidden = section.collapsed === true;
      members.append(...sectionTasks.map(task => rows.get(task.id)));
      wrapper.append(heading, members);
      return wrapper;
    });
    els.list.replaceChildren(...rootRows, ...sectionRows);
  } else els.list.replaceChildren(...rows.values());
  const hasListSections = contextList?.kind === "regular" && listSections.some(section => section.listId === contextList.id);
  els.list.hidden = active.length === 0 && !groupedToday && !hasListSections;
  els.empty.hidden = active.length > 0 || groupedToday || hasListSections;
  const oneToFour = ![11, 12, 13, 14].includes(active.length % 100) && [1, 2, 3, 4].includes(active.length % 10);
  els.count.textContent = groupSelection ? `Вибрано груп: ${selectedGroupIds.size}` : selectionMode
    ? `Вибрано: ${selectedIds.size}`
    : `${active.length} ${oneToFour ? "завдання" : "завдань"}`;
  if (taskSection) {
    const shift = previousSectionTop - taskSection.getBoundingClientRect().top;
    if (Math.abs(shift) > 1) taskSection.animate([
      { transform: `translateY(${shift}px)` },
      { transform: "translateY(0)" }
    ], motionOptions("reflow", "ease-swipe"));
  }
}

const taskTimestamps = document.getElementById("task-timestamps");
const taskTimestampFormat = new Intl.DateTimeFormat("uk-UA", {
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"
});
function renderRecordTimestamps(target, task, showCompletion = true) {
  target.hidden = !task;
  if (!task) return;
  const valid = value => Boolean(value) && Number.isFinite(Date.parse(value));
  const format = value => valid(value) ? taskTimestampFormat.format(new Date(value)) : "невідомо";
  const rows = [
    `Створено: ${format(task.createdAt)}`,
    `Змінено: ${format(task.lastEditedAt)}${valid(task.lastEditedAt) ? " · " + relativeTaskEditTime(task.lastEditedAt) : ""}`
  ];
  if (showCompletion) rows.push(`Виконано: ${task.status === "completed" ? format(task.completedAt) : "—"}`);
  if (target.dataset.timestampText === rows.join("\n")) return;
  target.dataset.timestampText = rows.join("\n");
  target.replaceChildren(...rows.map(text => {
    const row = document.createElement("div");
    row.textContent = text;
    return row;
  }));
}
function refreshRecordTimestamps() {
  if (!els.editor.hidden) renderRecordTimestamps(taskTimestamps, tasks.find(item => item.id === els.editor.dataset.taskId));
  if (!els.listEditor.hidden) renderRecordTimestamps(document.getElementById("list-timestamps"), activeList(), false);
  if (!document.getElementById("project-editor").hidden) {
    renderRecordTimestamps(document.getElementById("project-timestamps"), projects.find(item => item.id === activeProjectId));
  }
}
setInterval(refreshRecordTimestamps, 1000);
function showTaskEditor() {
  renderRecordTimestamps(taskTimestamps, tasks.find(item => item.id === els.editor.dataset.taskId));
  taskEditorSession++;
  els.detailToggle.disabled = false;
  els.detailToggle.classList.remove("completing");
  els.detailToggle.closest(".task-title-row")?.classList.remove("completing");
  closingScreens.delete(els.editor);
  els.shell.hidden = true;
  els.editor.hidden = false;
  els.editor.classList.remove("is-closing");
  document.body.classList.add("task-editor-open");
  els.editor.scrollTop = 0;
}

const taskDescriptionToggle = document.querySelector("#task-description-toggle");
const taskDescriptionEdit = document.querySelector("#task-description-edit");
const taskDescriptionField = els.description.closest(".detail-fields");
const taskDescriptionPanel = els.description.closest(".task-description-panel");
const taskClearDescription = document.querySelector("#task-clear-description");
const taskDescriptionCopyActions = [...document.querySelectorAll('[data-rich-target="task-description"]')];

function syncTaskDescriptionActions() {
  const hasDescription = Boolean(els.description.value.trim());
  taskDescriptionEdit.setAttribute("aria-label", hasDescription ? "Редагувати опис" : "Додати опис");
  taskClearDescription.hidden = !hasDescription || !els.editor.dataset.taskId;
  for (const action of taskDescriptionCopyActions) action.hidden = !hasDescription;
  return hasDescription;
}

function syncTaskActionsMenu() {
  els.taskActionsMenu.hidden = true;
  els.taskActionsTrigger.setAttribute("aria-expanded", "false");
  document.querySelector("#duplicate-open-task").hidden = !els.editor.dataset.taskId;
  const merge = document.querySelector("#task-merge-checklist");
  merge.hidden = !els.editor.dataset.taskId || !/^\s*[-*+] \[[ xX]\](?: |$)/m.test(els.description.value || "");
  syncTaskDescriptionActions();
  const favoriteTask = tasks.find(task => task.id === els.editor.dataset.taskId);
  syncFavoriteToggle("task", favoriteTask);
  els.taskActionsTrigger.hidden = [els.taskAddToday, els.taskAttachProject, els.taskConvertProject, els.taskDetachProject, els.taskDelete, merge, document.querySelector("#task-favorite-action"),
    ...taskDescriptionCopyActions].every(button => button.hidden);
}

function hideTaskEditor() {
  els.shell.hidden = false;
  document.body.classList.remove("task-editor-open");
  window.scrollTo(0, 0);
  els.editor.classList.add("is-closing");
  closingScreens.delete(els.editor);
  afterScreenExit(els.editor, () => {
    els.editor.hidden = true;
    els.editor.classList.remove("is-closing");
  });
}

function resizeDescription() {
  const hasDescription = syncTaskDescriptionActions();
  if (els.editor.classList.contains("description-edit-mode")) return;
  const expanded = taskDescriptionToggle.getAttribute("aria-expanded") === "true";
  els.description.hidden = !hasDescription;
  taskDescriptionPanel.inert = !hasDescription || !expanded;
  taskDescriptionToggle.disabled = !hasDescription;
}

const TASK_TITLE_LIMIT = 240;

function resizeTaskTitle() {
  els.input.style.height = "auto";
  els.input.style.height = `${els.input.scrollHeight}px`;
  if (!els.input.dataset.multilinePaste) els.input.scrollTop = 0;
}

let lastTaskTitleState;

function recordTaskTitleState(trigger) {
  if (!diagnostics.hours() || els.editor.hidden || els.editor.classList.contains("is-closing")) return;

  const row = els.input.closest(".task-title-row");
  const header = els.editor.querySelector(".task-editor-header");
  const overlay = els.editor.querySelector("#description-edit-overlay");
  const titleBox = els.input.getBoundingClientRect();
  const rowBox = row.getBoundingClientRect();
  const hit = titleBox.width && titleBox.height
    ? document.elementFromPoint(titleBox.left + titleBox.width / 2, titleBox.top + titleBox.height / 2)
    : null;
  const viewport = window.visualViewport;
  const state = {
    task: els.editor.dataset.taskId,
    titleHasText: Boolean(els.input.value.trim()),
    titleFocused: document.activeElement === els.input,
    titleVisible: els.input.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }),
    titleHit: !hit ? "outside" : hit === els.input ? "title" : row.contains(hit) ? "row"
      : header.contains(hit) ? "header" : overlay.contains(hit) ? "description_overlay" : "other",
    titleWidth: Math.round(titleBox.width),
    titleHeight: Math.round(titleBox.height),
    titleTop: Math.round(titleBox.top),
    titleScroll: Math.round(els.input.scrollTop),
    titleScrollHeight: els.input.scrollHeight,
    rowWidth: Math.round(rowBox.width),
    rowHeight: Math.round(rowBox.height),
    rowTop: Math.round(rowBox.top),
    headerBottom: Math.round(header.getBoundingClientRect().bottom),
    editorScroll: Math.round(els.editor.scrollTop),
    viewportTop: Math.round(viewport?.offsetTop ?? 0),
    viewportHeight: Math.round(viewport?.height ?? window.innerHeight),
    descriptionEditing: els.editor.classList.contains("description-edit-mode"),
    descriptionOverlayVisible: !overlay.hidden
  };
  const fingerprint = JSON.stringify(state);
  if (["input", "viewport_resize"].includes(trigger) && fingerprint === lastTaskTitleState) return;
  lastTaskTitleState = fingerprint;
  diagnostics.capture("task.title_state", null, { ...state, titleTrigger: trigger });
}

function openNewTaskEditor(listId, originListId = listId) {
  diagnostics.start("navigation.new_task", { list: listId });
  els.editor.classList.remove("detail-mode");
  els.editor.dataset.taskId = "";
  delete els.input.dataset.multilinePaste;
  els.input.removeAttribute("maxlength");
  els.editor.dataset.originListId = originListId;
  els.form.reset();
  els.description.value = "";
  taskDescriptionToggle.setAttribute("aria-expanded", String(taskDescriptionExpanded));
  els.savedSteps.hidden = true;
  els.savedSteps.open = false;
  els.detailFields.hidden = false;
  els.detailToggle.hidden = true;
  els.taskProjectRow.hidden = true;
  els.taskProjectOptions.hidden = true;
  els.editor.dataset.pendingProjectId = "";
  els.taskAttachProject.hidden = !projects.some(item => item.status === "active");
  els.taskAttachProject.querySelector("span:last-child").textContent = "Додати до проєкту";
  els.taskConvertProject.hidden = true;
  els.taskDetachProject.hidden = true;
  els.taskDelete.hidden = false;
  els.taskDelete.lastElementChild.textContent = "Видалити чернетку";
  els.taskAddToday.hidden = true;
  syncTaskActionsMenu();
  delete els.taskProjectLink.dataset.projectId;
  setTaskEditorListUI(listId);
  els.date.value = originListId === TODAY_LIST_ID ? todayTaskDates(localDateValue(), todayTaskCreationMode).dueDate || ""
    : originListId === TOMORROW_LIST_ID ? nextLocalDate() : originListId === "upcoming" ? upcomingDate : "";
  els.editor.dataset.dateChosen = String(originListId === "upcoming");
  els.time.value = "";
  els.dateLabel.textContent = readableDueDate(els.date.value);
  applyDateTone(els.datePickerOpen, els.date.value, els.time.value);
  editorDuration.reset(null);
  loadEditorReminder(null);
  resetTaskTitleRecognition();
  rememberEditorState();
  resizeDescription();
  showTaskEditor();
  requestAnimationFrame(() => {
    resizeTaskTitle();
    els.input.focus();
    recordTaskTitleState("open");
  });
}

function openTaskDetails(task) {
  diagnostics.start("navigation.task", { task: task.id, list: task.listId });
  els.editor.classList.add("detail-mode");
  els.editor.dataset.taskId = task.id;
  delete els.input.dataset.multilinePaste;
  els.input.maxLength = TASK_TITLE_LIMIT;
  els.editor.dataset.pendingProjectId = "";
  delete els.editor.dataset.originListId;
  els.form.reset();
  els.detailFields.hidden = false;
  els.detailToggle.hidden = false;
  const project = projects.find(item => item.id === task.projectId);
  els.taskProjectSectionRow.hidden = !project || !project.projectSections?.length;
  els.taskProjectSectionSelect.replaceChildren(new Option("Звичайні кроки", ""), ...(project?.projectSections || []).map(section => new Option(section.title, section.id)));
  els.taskProjectSectionSelect.value = project?.projectSections?.some(section => section.id === task.projectSectionId) ? task.projectSectionId : "";
  els.taskProjectRow.hidden = !project;
  els.taskProjectOptions.hidden = true;
  els.taskProjectTrigger.setAttribute("aria-expanded", "false");
  els.taskProjectTrigger.disabled = task.status !== "active" || !projects.some(item => item.status === "active");
  els.taskAttachProject.hidden = task.status !== "active" || Boolean(task.projectId) || hasSavedProjectContent(task) || !projects.some(item => item.status === "active");
  els.taskConvertProject.hidden = task.status !== "active" || Boolean(task.projectId);
  els.taskDetachProject.hidden = task.status !== "active" || !project;
  els.taskDelete.hidden = false;
  els.taskDelete.lastElementChild.textContent = "Видалити";
  const manuallyToday = task.addedToTodayDate === localDateValue();
  els.taskAddToday.hidden = task.status !== "active";
  els.taskAddToday.querySelector("span:last-child").textContent = taskTodayActionLabel(manuallyToday, task.dueDate === localDateValue());
  els.taskProjectLink.dataset.projectId = project?.id || "";
  els.taskProjectValue.textContent = project?.title || "";
  setTaskEditorListUI(task.listId || INBOX_LIST_ID);
  setTaskEditorSectionUI(task.listId || INBOX_LIST_ID, task.sectionId);
  els.input.value = task.title;
  els.description.value = task.description || "";
  taskDescriptionToggle.setAttribute("aria-expanded", String(taskDescriptionExpanded));
  syncTaskActionsMenu();
  const snapshot = Array.isArray(task.savedSteps) ? task.savedSteps : [];
  const savedSectionNames = new Map((task.savedProjectLayout?.projectSections ?? []).map(section => [section.id, section.title]));
  els.savedSteps.hidden = snapshot.length === 0;
  els.savedSteps.open = false;
  els.savedStepsTitle.textContent = `Збережені кроки · ${snapshot.length}`;
  els.savedStepsList.replaceChildren();
  for (const step of snapshot) {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = step.title;
    const meta = document.createElement("span");
    meta.textContent = [step.status === "completed" ? "Виконано" : "Активний",
      displayListTitle(lists.find(list => list.id === step.listId)) || "Нові",
      savedSectionNames.get(step.projectSectionId)].filter(Boolean).join(" · ");
    const description = document.createElement("p");
    description.textContent = step.description;
    item.append(title, meta, description);
    els.savedStepsList.append(item);
  }
  els.taskConvertStepsCount.hidden = snapshot.length === 0;
  els.taskConvertStepsCount.textContent = snapshot.length ? `відновити ${snapshot.length} кроків` : "";
  els.editor.dataset.dateChosen = "false";
  els.date.value = task.dueDate || "";
  els.time.value = task.dueDate ? (task.dueTime || "") : "";
  els.dateLabel.textContent = readableDueDate(task.dueDate, task.dueTime);
  applyDateTone(els.datePickerOpen, els.date.value, els.time.value);
  editorDuration.reset(task);
  loadEditorReminder(task);
  resetTaskTitleRecognition({ literal: true });
  rememberEditorState();
  resizeDescription();
  showTaskEditor();
  requestAnimationFrame(() => {
    resizeTaskTitle();
    recordTaskTitleState("open");
  });
}
