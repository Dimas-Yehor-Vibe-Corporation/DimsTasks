// Reminder indicators, the «Всі нагадування» screen, the section on «Сьогодні» and the due reminder dialog.
const remindersScreen = document.querySelector("#reminders-screen");
const remindersMenu = document.querySelector("#reminders-menu");
const remindersMenuTrigger = document.querySelector("#reminders-menu-trigger");
const reminderTimeDialog = document.querySelector("#reminder-time-dialog");
const reminderDueDialog = document.querySelector("#reminder-due-dialog");
const reminderDueContent = document.querySelector("#reminder-due-content");
const reminderDialogs = [reminderDialog, reminderDeadlineDialog, reminderTimeDialog, reminderDueDialog];
const REMINDER_CHECK_INTERVAL = 30000;
let remindersStarted = false;
let todayRemindersCollapsed = false;
let todayRemindersAnimating = false;
try { todayRemindersCollapsed = localStorage.getItem("dimsTasks.todayRemindersCollapsed") === "true"; } catch {}

async function toggleTodayReminders() {
  if (todayRemindersAnimating) return;
  todayRemindersAnimating = true;
  todayRemindersCollapsed = !todayRemindersCollapsed;
  try { localStorage.setItem("dimsTasks.todayRemindersCollapsed", String(todayRemindersCollapsed)); } catch {}
  const section = document.querySelector("#today-reminders");
  const toggle = document.querySelector("#today-reminders-toggle");
  toggle.setAttribute("aria-expanded", String(!todayRemindersCollapsed));
  try {
    await animateGroup(section, todayRemindersCollapsed);
  } finally {
    todayRemindersAnimating = false;
  }
}
let reminderCheckTimer = null;
let reminderQueueBusy = false;
let dueReminder = null;
let dueReminderToastHome = null;
const unsavedReminders = new Set();

function isReminderDialogOpen() {
  return reminderDialogs.some(dialog => dialog.open);
}

function closeReminderDialogs() {
  for (const dialog of reminderDialogs) if (dialog.open) dialog.close();
}

function renderTaskReminderIndicator(element, task) {
  const visible = hasActiveReminder(task, reminderDefaultTime) && !task.reminder.stopped;
  element.hidden = !visible;
  if (visible) {
    const [date, time] = localDateTimeValue(new Date(reminderMoment(task, reminderDefaultTime))).split("T");
    element.dataset.dateTone = dateTone(date, time);
  }
  return visible;
}

function activeReminderCount() {
  return tasks.filter(task => isReminderPending(task, reminderDefaultTime)).length;
}

function createRemindersMenuItem() {
  const button = document.createElement("button");
  button.type = "button";
  button.id = "main-menu-reminders";
  button.className = "main-menu-item";
  const icon = document.querySelector("#today-reminders-open svg").cloneNode(true);
  const count = document.createElement("span");
  count.className = "main-menu-count";
  count.dataset.remindersCount = "";
  const label = document.createElement("span");
  label.className = "main-menu-label";
  label.textContent = "Всі нагадування";
  button.append(icon, count, label);
  button.addEventListener("click", () => openReminders());
  renderReminderCount(count, activeReminderCount());
  return button;
}

function renderReminderCount(element, count) {
  element.textContent = String(count);
  element.setAttribute("aria-label", `Активних нагадувань: ${count}`);
}

function reminderMomentLabel(task) {
  const moment = localDateTimeValue(new Date(reminderMoment(task, reminderDefaultTime)));
  const snoozed = reminderDelivery(task, reminderDefaultTime)?.snoozedUntil && isReminderPending(task, reminderDefaultTime);
  return `${snoozed ? "Відкладено: " : ""}${reminderDateTimeLabel(moment)}${task.reminder.stopped ? " · вимкнено" : ""}`;
}

function createReminderCard(task) {
  const row = els.template.content.firstElementChild.cloneNode(true);
  row.querySelectorAll(".today-reveal,.delete-reveal").forEach(element => element.remove());
  row.dataset.reminderId = task.id;
  renderTaskCardDetails(row, task, lists, projects);
  return row;
}

function createTimedReminderCard(task) {
  const row = createReminderCard(task);
  const time = document.createElement("span");
  time.className = "reminder-card-time";
  time.textContent = reminderMomentLabel(task);
  row.querySelector(".task-copy").append(time);
  return row;
}

function reminderTask(element) {
  return tasks.find(task => task.id === element.closest("[data-reminder-id]")?.dataset.reminderId);
}

function handleReminderCardClick(event) {
  const task = reminderTask(event.target);
  const toggle = event.target.closest(".toggle");
  if (task && toggle) completeTask(task, {}, toggle);
  else if (task && event.target.closest(".task-open")) openTaskFromReminder(task.id);
}

function renderReminderViews() {
  for (const element of document.querySelectorAll("[data-reminders-count]")) renderReminderCount(element, activeReminderCount());
  for (const element of document.querySelectorAll("[data-reminder-time]")) element.textContent = reminderDefaultTime;
  const button = document.querySelector("#today-reminders-open");
  button.hidden = activeListId !== TODAY_LIST_ID;
  button.setAttribute("aria-label", `Всі нагадування, активних: ${activeReminderCount()}`);
  const triggered = activeListId === TODAY_LIST_ID ? todayReminderTasks(tasks, Date.now(), reminderDefaultTime) : [];
  document.querySelector("#today-reminders").hidden = !triggered.length;
  document.querySelector("#today-reminders-count").textContent = String(triggered.length);
  document.querySelector("#today-reminders-toggle").setAttribute("aria-expanded", String(!todayRemindersCollapsed));
  const todayList = document.querySelector("#today-reminders-list");
  todayList.replaceChildren(...triggered.map(createTimedReminderCard));
  if (!todayRemindersAnimating) todayList.hidden = todayRemindersCollapsed;
  renderRemindersScreen();
  queueReminderCheck();
}

function renderRemindersScreen() {
  if (remindersScreen.hidden) return;
  const focused = document.activeElement?.closest("#reminders-groups [data-reminder-id]")?.dataset.reminderId;
  const groups = groupReminderTasks(tasks, Date.now(), reminderDefaultTime);
  const sections = [["past", "Минулі"], ["today", "Сьогодні"], ["later", "Пізніше"]].filter(([key]) => groups[key].length);
  document.querySelector("#reminders-empty").hidden = sections.length > 0;
  document.querySelector("#reminders-groups").replaceChildren(...sections.map(([key, title]) => {
    const section = document.createElement("section");
    section.className = "reminders-group";
    section.dataset.group = key;
    const heading = document.createElement("h3");
    heading.textContent = title;
    const count = document.createElement("span");
    count.className = "list-section-count";
    count.textContent = String(groups[key].length);
    count.setAttribute("aria-label", `Нагадувань: ${groups[key].length}`);
    heading.append(count);
    const list = document.createElement("ul");
    list.className = "reminder-list";
    list.append(...groups[key].map(createReminderItem));
    section.append(heading, list);
    return section;
  }));
  if (focused && document.activeElement === document.body) {
    (remindersScreen.querySelector(`[data-reminder-id="${CSS.escape(focused)}"] .task-open`)
      || document.querySelector("#reminders-back")).focus({ preventScroll: true });
  }
}

function createReminderItem(task) {
  const row = createTimedReminderCard(task);
  const footer = document.createElement("div");
  footer.className = "reminder-item-footer";
  footer.append(...[["edit", "Змінити"], ["delete", "Видалити"]].map(([action, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.reminderAction = action;
    button.innerHTML = action === "edit"
      ? '<svg class="selection-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 4.5 5 5M4 20l1-5L16 4a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L9 19z"/></svg>'
      : '<svg class="selection-glyph" viewBox="0 0 24 24" aria-hidden="true"><use href="#selection-icon-delete"/></svg>';
    button.setAttribute("aria-label", `${label} нагадування: ${task.title}`);
    return button;
  }));
  row.querySelector(".task-card").append(footer);
  return row;
}

function openReminders({ fromHistory = false } = {}) {
  remindersScreen.hidden = false;
  remindersScreen.scrollTop = 0;
  renderRemindersScreen();
  if (!mobileNavigationEnabled() && !fromHistory) history.pushState({ reminders: true }, "");
  document.querySelector("#reminders-back").focus({ preventScroll: true });
}

function closeReminders({ fromHistory = false } = {}) {
  if (remindersScreen.hidden) return;
  if (!fromHistory && !mobileNavigationEnabled() && history.state?.reminders) { history.back(); return; }
  setRemindersMenu(false);
  remindersScreen.hidden = true;
  const entry = els.mainMenu.hidden ? "#today-reminders-open" : "#main-menu-reminders";
  document.querySelector(entry)?.focus({ preventScroll: true });
}

function setRemindersMenu(open) {
  remindersMenu.hidden = !open;
  remindersMenuTrigger.setAttribute("aria-expanded", String(open));
  if (open) document.querySelector("#reminders-time-open").focus();
}

async function deleteReminder(task) {
  const previous = task.reminder;
  if (!await saveReminders([task.id], null)) return;
  toast("Нагадування видалено", { action: async () => {
    try {
      await reminderDb.update([task.id], current => current.reminder ? undefined : previous, { userEdited: true });
      await refresh();
      toast("Нагадування повернуто");
    } catch { toast("Не вдалося повернути нагадування"); }
  } });
}

// Opens the task over the current view without losing text that is still being typed.
async function openTaskFromReminder(id) {
  // Several views close and open here. Record Android Back once, for the final view.
  mobileNavApplying = true;
  try {
    await showTaskFromReminder(id);
  } finally {
    mobileNavApplying = false;
    if (mobileNavEntries[mobileNavIndex]?.reminderDialog && els.editor.dataset.taskId === id) replaceMobileNavigation();
    else scheduleMobileNavigationRecord();
  }
}

async function showTaskFromReminder(id) {
  const editorOpen = () => !els.editor.hidden && !els.editor.classList.contains("is-closing");
  if (editorOpen() && els.editor.dataset.taskId === id) return;
  if (!els.quickTaskBackdrop.hidden) {
    requestCloseQuickTask();
    if (!els.quickTaskBackdrop.hidden) return;
  }
  if (editorOpen()) {
    await saveAndLeaveTaskEditor({ allowEmptyNew: true });
    if (editorOpen()) return;
  }
  if (!els.editor.hidden) {
    closingScreens.delete(els.editor);
    els.editor.hidden = true;
    els.editor.classList.remove("is-closing");
  }
  if (!projectEls.editor.hidden && !await saveProjectFields({ closeAfter: true })) return;
  if (!els.listEditor.hidden) {
    await saveActiveListName(null, { fromHistory: true });
    if (els.listEditorOpen.getAttribute("aria-expanded") === "true") return;
  }
  const task = tasks.find(item => item.id === id);
  if (!task) return;
  closeDuplicateMerge({ fromHistory: true });
  hideGlobalSearch();
  closeReminders({ fromHistory: true });
  closeStaleReview({ fromHistory: true });
  closeTrash({ fromHistory: true });
  if (!els.completedTasksScreen.hidden) closeCompletedTasks({ fromHistory: true });
  closeSettings({ fromHistory: true, returnFocus: false });
  closeMainMenu({ fromHistory: true });
  openTaskDetails(task);
}

function queueReminderCheck(delay = 0) {
  if (!remindersStarted) return;
  clearTimeout(reminderCheckTimer);
  reminderCheckTimer = setTimeout(checkReminders, delay);
}

function checkReminders() {
  const wait = nextReminderMoment(tasks, Date.now(), reminderDefaultTime) - Date.now();
  queueReminderCheck(Math.max(50, Math.min(wait, REMINDER_CHECK_INTERVAL)));
  if (reminderQueueBusy || document.hidden || reminderDayChanged()) return;
  if (reminderDueDialog.open) {
    const task = tasks.find(item => item.id === dueReminder?.id);
    if (!task || !hasActiveReminder(task, reminderDefaultTime) || task.reminder.stopped) void showNextReminder();
    return;
  }
  // Do not cover a reminder choice in progress. Closing that dialog repeats the check.
  if (!isReminderDialogOpen() && dueReminderTasks(tasks, Date.now(), reminderDefaultTime).length) void showNextReminder();
}

// Read the stored records, because another tab may have shown or changed a reminder.
async function findDueReminder() {
  tasks = (await taskDb.all()).sort(compareTasks);
  return dueReminderTasks(tasks, Date.now(), reminderDefaultTime).find(task => !unsavedReminders.has(reminderKey(task)));
}

function reminderKey(task) {
  return `${task.id} ${reminderMoment(task, reminderDefaultTime)}`;
}

// Stored only once the dialog is on screen. A day change before that leaves the reminder due.
// Another tab may reschedule the reminder meanwhile. Only the one on screen may be marked.
async function storeDueReminder(task) {
  try {
    const [stored] = await reminderDb.update([task.id], current => !dayChangePending
      && isReminderPending(current, reminderDefaultTime) && isSameReminder(current, task)
      ? presentedReminder(current, Date.now(), reminderDefaultTime) : undefined);
    if (stored) tasks = tasks.map(item => item.id === stored.id ? stored : item);
  } catch {
    // Without this a failed write would show the same reminder again on every check.
    unsavedReminders.add(reminderKey(task));
  }
}

function isSameReminder(current, shown) {
  return sameReminderSchedule(current.reminder, shown.reminder)
    && reminderMoment(current, reminderDefaultTime) === reminderMoment(shown, reminderDefaultTime);
}

function reminderDayChanged() {
  return dayChangePending || localDateValue() !== currentLocalDate;
}

async function showNextReminder() {
  if (reminderQueueBusy) return;
  reminderQueueBusy = true;
  try {
    const task = await findDueReminder();
    if (!task || reminderDayChanged()) { await hideDueReminder(); return; }
    const opened = reminderDueDialog.open;
    if (opened) await waitForMotion(reminderDueContent.animate({ opacity: [1, 0], transform: ["none", "translateX(-24px)"] },
      { ...motionOptions("motion-feedback"), fill: "forwards" }));
    if (reminderDayChanged()) { await hideDueReminder(); return; }
    dueReminder = task;
    document.querySelector("#reminder-custom-snooze").reset();
    document.querySelector("#reminder-snooze-error").hidden = true;
    document.querySelector("#reminder-snooze-duration").removeAttribute("aria-invalid");
    document.querySelector("#reminder-series-stop").hidden = !task.recurrence || !(task.reminder.kind === "before-due" || task.recurrence.repeatClock);
    document.querySelector("#reminder-stop").textContent = task.recurrence ? "Вимкнути цього разу" : "Більше не нагадувати";
    const shown = { ...task, reminder: presentedReminder(task, Date.now(), reminderDefaultTime) };
    document.querySelector("#reminder-due-time").textContent = reminderMomentLabel(shown);
    document.querySelector("#reminder-due-card").replaceChildren(createReminderCard(shown));
    reminderDueContent.getAnimations().forEach(animation => animation.cancel());
    if (opened && reminderDueDialog.open) {
      reminderDueContent.animate({ opacity: [0, 1], transform: ["translateX(24px)", "none"] }, motionOptions("motion-selection"));
    } else {
      dueReminderToastHome = { parent: els.toast.parentNode, next: els.toast.nextSibling };
      reminderDueDialog.append(els.toast);
      reminderDueDialog.showModal();
      reminderDueDialog.animate({ opacity: [0, 1], translate: ["0 24px", "0 0"] }, motionOptions("motion-selection"));
      scheduleMobileNavigationRecord();
    }
    await storeDueReminder(task);
    requestDateTaskRedraw(renderCurrentTasks);
  } catch {
    if (reminderDueDialog.open) reminderDueDialog.close();
  } finally {
    reminderQueueBusy = false;
  }
}

async function hideDueReminder() {
  if (!reminderDueDialog.open) return;
  await waitForMotion(reminderDueDialog.animate({ opacity: [1, 0], translate: ["0 0", "0 16px"] },
    { ...motionOptions("motion-feedback"), fill: "forwards" }));
  if (reminderDueDialog.open) reminderDueDialog.close();
}

reminderDueDialog.addEventListener("close", () => {
  dueReminder = null;
  reminderDueDialog.getAnimations().forEach(animation => animation.cancel());
  if (dueReminderToastHome) dueReminderToastHome.parent.insertBefore(els.toast, dueReminderToastHome.next);
  dueReminderToastHome = null;
});

// `change` returns the new reminder. The next due reminder follows once it is stored.
async function changeDueReminder(change, message) {
  if (reminderQueueBusy || !dueReminder) return;
  reminderQueueBusy = true;
  try {
    const shown = dueReminder;
    const [changed] = await reminderDb.update([shown.id], task => hasActiveReminder(task, reminderDefaultTime)
      && isSameReminder(task, shown) ? change(task) : undefined);
    await refresh();
    toast(changed ? message : "Це нагадування вже змінено");
  } catch {
    toast("Не вдалося змінити нагадування. Спробуйте ще раз.");
    return;
  } finally {
    reminderQueueBusy = false;
  }
  await showNextReminder();
}

async function completeDueReminder(toggle) {
  const id = dueReminder?.id;
  if (reminderQueueBusy || !id) return;
  if (!els.editor.hidden && els.editor.dataset.taskId === id) {
    // The open editor may hold unsaved text, so it completes the task itself.
    await hideDueReminder();
    els.detailToggle.click();
    return;
  }
  reminderQueueBusy = true;
  try { await completeTask(tasks.find(task => task.id === id), {}, toggle); }
  finally { reminderQueueBusy = false; }
  if (tasks.find(task => task.id === id)?.status !== "active") await showNextReminder();
}

reminderDueDialog.addEventListener("cancel", event => { event.preventDefault(); void showNextReminder(); });
document.querySelector("#reminder-due-close").addEventListener("click", showNextReminder);
document.querySelector("#reminder-series-stop").addEventListener("click", () => changeDueReminder(task => ({ ...stoppedReminder(task.reminder), seriesStopped: true }), "Нагадування для серії вимкнено"));
document.querySelector("#reminder-stop").addEventListener("click", () => changeDueReminder(task => stoppedReminder(task.reminder), "Більше не нагадуватимемо"));
function snoozeDueReminder(minutes) {
  const confirmedAt = Date.now();
  return changeDueReminder(task => snoozedReminder(task, minutes, confirmedAt, reminderDefaultTime), "Нагадування відкладено");
}

const customSnoozeForm = document.querySelector("#reminder-custom-snooze");
const customSnoozeDuration = document.querySelector("#reminder-snooze-duration");
const customSnoozeError = document.querySelector("#reminder-snooze-error");
customSnoozeForm.addEventListener("input", () => {
  customSnoozeError.hidden = true;
  customSnoozeDuration.removeAttribute("aria-invalid");
});
customSnoozeForm.addEventListener("submit", event => {
  event.preventDefault();
  const minutes = customSnoozeMinutes(customSnoozeDuration.value.trim(), document.querySelector("#reminder-snooze-unit").value);
  if (minutes === null) {
    customSnoozeError.textContent = "Введіть ціле число більше нуля (до 365 днів).";
    customSnoozeError.hidden = false;
    customSnoozeDuration.setAttribute("aria-invalid", "true");
    customSnoozeDuration.focus();
    return;
  }
  void snoozeDueReminder(minutes);
});

reminderDueDialog.addEventListener("click", event => {
  const minutes = Number(event.target.closest("[data-reminder-snooze]")?.dataset.reminderSnooze);
  if (minutes) { void snoozeDueReminder(minutes); return; }
  const card = event.target.closest("#reminder-due-card");
  if (!card || reminderQueueBusy) return;
  const toggle = event.target.closest(".toggle");
  if (toggle) { void completeDueReminder(toggle); return; }
  if (!event.target.closest(".task-open")) return;
  const id = dueReminder?.id;
  // Other due reminders wait until the task is on screen.
  reminderQueueBusy = true;
  const opening = openTaskFromReminder(id);
  reminderDueDialog.close();
  void opening.finally(() => { reminderQueueBusy = false; queueReminderCheck(); });
});

for (const dialog of reminderDialogs) {
  dialog.addEventListener("close", () => { scheduleMobileNavigationRecord(); queueReminderCheck(); });
  dialog.querySelector("[data-reminder-cancel]")?.addEventListener("click", () => dialog.close());
}

document.querySelector("#today-reminders-list").addEventListener("click", handleReminderCardClick);
document.querySelector("#today-reminders-toggle").addEventListener("click", toggleTodayReminders);
document.querySelector("#reminders-groups").addEventListener("click", async event => {
  const action = event.target.closest("[data-reminder-action]")?.dataset.reminderAction;
  if (!action) { handleReminderCardClick(event); return; }
  const task = reminderTask(event.target);
  if (!task) return;
  if (action === "delete") { await deleteReminder(task); return; }
  const result = await openReminderDialog({ reminder: task.reminder, dues: [task] });
  if (result?.reminder) await saveReminders([task.id], result.reminder);
  else if (result) await deleteReminder(task);
});
document.querySelector("#today-reminders-open").addEventListener("click", () => openReminders());
document.querySelector("#reminders-back").addEventListener("click", () => closeReminders());
remindersMenuTrigger.addEventListener("click", () => setRemindersMenu(remindersMenu.hidden));
remindersScreen.addEventListener("click", event => {
  if (!event.target.closest("#reminders-menu, #reminders-menu-trigger")) setRemindersMenu(false);
});
document.addEventListener("keydown", event => {
  if (event.key !== "Escape" || remindersScreen.hidden || document.querySelector("dialog:modal")) return;
  event.preventDefault();
  event.stopPropagation();
  if (!remindersMenu.hidden) { setRemindersMenu(false); remindersMenuTrigger.focus(); }
  else closeReminders();
}, true);

bindRequiredTimePicker(document.querySelector("#reminder-default-time"));

function openReminderTimeDialog() {
  setRemindersMenu(false);
  document.querySelector("#reminder-default-time").value = reminderDefaultTime;
  reminderTimeDialog.showModal();
  scheduleMobileNavigationRecord();
}
document.querySelector("#reminder-time-open").addEventListener("click", openReminderTimeDialog);
document.querySelector("#reminders-time-open").addEventListener("click", openReminderTimeDialog);
document.querySelector("#reminder-time-form").addEventListener("submit", async event => {
  event.preventDefault();
  const time = document.querySelector("#reminder-default-time").value;
  if (!time || !ensureCurrentDay()) return;
  try {
    await settingsDb.setReminderTime(time);
    reminderDefaultTime = time;
    reminderTimeDialog.close();
    await refresh();
    toast("Час нагадувань збережено");
  } catch { toast("Не вдалося зберегти час нагадувань"); }
});

function startReminders() {
  remindersStarted = true;
  document.addEventListener("visibilitychange", () => queueReminderCheck());
  window.addEventListener("focus", () => queueReminderCheck());
  window.addEventListener("pageshow", () => queueReminderCheck());
  queueReminderCheck();
}
