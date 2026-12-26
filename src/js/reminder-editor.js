// Reminder of the task open in the editor, the reminder dialog and the choice shown when a deadline goes away.
const reminderDialog = document.querySelector("#reminder-dialog");
const reminderForm = document.querySelector("#reminder-form");
const reminderDate = document.querySelector("#reminder-date");
const reminderTime = document.querySelector("#reminder-time");
const reminderPhrase = document.querySelector("#reminder-phrase");
bindRequiredTimePicker(reminderTime, () => { reminderPhrase.value = ""; renderReminderDialog(); });
const reminderAmount = document.querySelector("#reminder-amount");
const reminderUnit = document.querySelector("#reminder-unit");
const reminderError = document.querySelector("#reminder-error");
const reminderDeadlineDialog = document.querySelector("#reminder-deadline-dialog");
// `base` is the saved or manually chosen reminder, `phrase` is recognized in the title,
// `due` is the last deadline, so that a cancelled removal can bring it back.
let editorReminder = { base: null, phrase: null, due: null };
let editorReminderDeadline = null;
let reminderRequest = null;

function reminderOffsetLabel(minutes) {
  const [unit, one, few, many] = minutes % 1440 === 0 ? [1440, "день", "дні", "днів"]
    : minutes % 60 === 0 ? [60, "годину", "години", "годин"] : [1, "хвилину", "хвилини", "хвилин"];
  const amount = minutes / unit;
  const form = new Intl.PluralRules("uk").select(amount);
  return `за ${amount} ${form === "one" ? one : form === "few" ? few : many} до терміну`;
}

function reminderDateTimeLabel(value) {
  return value ? readableDueDate(value.slice(0, 10), value.slice(11)) : "";
}

function reminderLabel(reminder, due) {
  if (!reminder) return "Додати нагадування";
  const when = reminderDateTimeLabel(reminderBase(reminder, due, reminderDefaultTime));
  const text = reminder.kind === "at" ? when : [reminderOffsetLabel(reminder.offsetMinutes), when].filter(Boolean).join(" · ");
  return `${text[0].toLocaleUpperCase("uk")}${text.slice(1)}${reminder.stopped ? " · вимкнено" : ""}`;
}

function editorReminderRecord() {
  return editorReminder.phrase || editorReminder.base;
}

function editorReminderSchedule() {
  const reminder = editorReminderRecord();
  return reminder && { kind: reminder.kind, at: reminder.at, offsetMinutes: reminder.offsetMinutes, stopped: reminder.stopped };
}

function editorDue() {
  return { dueDate: els.date.value || null, dueTime: els.date.value && els.time.value || null };
}

function renderEditorReminder() {
  document.querySelector("#task-reminder-label").textContent = reminderLabel(editorReminderRecord(), editorDue());
}

function loadEditorReminder(task) {
  editorReminder = { base: task?.reminder || null, phrase: null, due: task?.dueDate ? editorDue() : null };
  document.querySelector("#task-reminder-row").hidden = Boolean(task) && task.status !== "active";
  renderEditorReminder();
}

function setEditorReminder(reminder) {
  taskTitleRecognition.overrideReminder();
  editorReminder.base = reminder;
  renderEditorReminder();
  updateDesktopSaveState();
}

els.input.addEventListener("titlereminder", event => {
  editorReminder.phrase = event.detail && createReminder(event.detail);
  if (els.date.value) editorReminder.due = editorDue();
  renderEditorReminder();
  updateDesktopSaveState();
});

document.querySelector("#task-reminder").addEventListener("click", async () => {
  const session = taskEditorSession;
  const result = await openReminderDialog({ reminder: editorReminderRecord(), dues: [editorDue()] });
  if (!result || session !== taskEditorSession) return;
  setEditorReminder(result.reminder);
});

// Returns false when the user keeps the deadline. Callers may overlap, so they share one answer.
function resolveEditorReminderDeadline() {
  editorReminderDeadline ??= askEditorReminderDeadline().finally(() => { editorReminderDeadline = null; });
  return editorReminderDeadline;
}

async function askEditorReminderDeadline() {
  if (els.date.value) {
    editorReminder.due = editorDue();
    renderEditorReminder();
    return true;
  }
  const reminder = editorReminderRecord();
  if (reminder?.kind !== "before-due" || !editorReminder.due) return true;
  const session = taskEditorSession;
  const decision = await chooseReminderWithoutDeadline(1);
  if (session !== taskEditorSession) return false;
  if (decision) {
    setEditorReminder(decision.reminder);
    return true;
  }
  taskTitleBaseDate = editorReminder.due.dueDate;
  taskTitleBaseTime = editorReminder.due.dueTime || "";
  taskTitleRecognition.snapshot();
  return false;
}

// A Map of task id to its new reminder, or null when the deadlines must stay.
async function resolveReminderDeadlines(records) {
  const affected = records.filter(task => task.dueDate && task.reminder?.kind === "before-due");
  if (!affected.length) return new Map();
  const decision = await chooseReminderWithoutDeadline(affected.length);
  return decision && new Map(affected.map(task => [task.id, decision.reminder]));
}

async function chooseReminderWithoutDeadline(count) {
  document.querySelector("#reminder-deadline-copy").textContent = count === 1
    ? "Нагадування прив’язане до терміну, який ви прибираєте."
    : `Нагадування прив’язані до термінів, які ви прибираєте. Завдань: ${count}.`;
  reminderDeadlineDialog.returnValue = "cancel";
  reminderDeadlineDialog.showModal();
  scheduleMobileNavigationRecord();
  await new Promise(resolve => reminderDeadlineDialog.addEventListener("close", resolve, { once: true }));
  if (reminderDeadlineDialog.returnValue === "delete") return { reminder: null };
  if (reminderDeadlineDialog.returnValue !== "move") return null;
  return openReminderDialog({ reminder: null, dues: [] });
}

function reminderDialogMode() {
  return reminderForm.dataset.mode;
}

function reminderDialogConfig() {
  if (reminderDialogMode() === "at") {
    const at = `${reminderDate.value}T${reminderTime.value}`;
    return validLocalDateTime(at) ? { kind: "at", at } : null;
  }
  const offsetMinutes = Number(reminderAmount.value) * Number(reminderUnit.value);
  return Number.isSafeInteger(offsetMinutes) && offsetMinutes > 0 && offsetMinutes <= REMINDER_MAX_OFFSET
    ? { kind: "before-due", offsetMinutes } : null;
}

function setReminderOffset(minutes) {
  const unit = [1440, 60, 1].find(value => minutes % value === 0);
  reminderAmount.value = minutes / unit;
  reminderUnit.value = unit;
}

function renderReminderDialog() {
  const mode = reminderDialogMode();
  for (const button of reminderForm.querySelectorAll("[data-reminder-mode]")) {
    button.setAttribute("aria-pressed", String(button.dataset.reminderMode === mode));
  }
  for (const panel of reminderForm.querySelectorAll("[data-reminder-panel]")) panel.hidden = panel.dataset.reminderPanel !== mode;
  const config = reminderDialogConfig();
  for (const button of reminderForm.querySelectorAll("[data-reminder-before]")) {
    button.setAttribute("aria-pressed", String(config?.offsetMinutes === Number(button.dataset.reminderBefore)));
  }
  const { dues } = reminderRequest;
  document.querySelector("#reminder-preview").textContent = !config ? ""
    : config.kind === "at" ? `Нагадаємо: ${reminderDateTimeLabel(config.at)}`
    : dues.length === 1 ? `Нагадаємо: ${reminderDateTimeLabel(reminderBase(config, dues[0], reminderDefaultTime))}${dues[0].dueTime ? "" : `. Термін без часу рахуємо від ${reminderDefaultTime}`}`
    : "Нагадаємо окремо перед терміном кожного завдання";
  reminderError.hidden = true;
}

// Resolves with { reminder } to save (null removes the reminder) or with null when nothing changes.
function openReminderDialog({ reminder, dues }) {
  const relative = dues.length > 0 && dues.every(due => due.dueDate);
  const initial = reminder?.kind === "at" && validLocalDateTime(reminder.at)
    ? reminder.at : localDateTimeValue(new Date(Date.now() + 3600000));
  reminderPhrase.value = "";
  reminderDate.value = initial.slice(0, 10);
  reminderTime.value = initial.slice(11);
  setReminderOffset(reminder?.offsetMinutes || 60);
  reminderForm.dataset.mode = relative && reminder?.kind === "before-due" ? "before-due" : "at";
  reminderForm.querySelector('[data-reminder-mode="before-due"]').disabled = !relative;
  document.querySelector("#reminder-due-hint").hidden = relative;
  document.querySelector("#reminder-delete").hidden = !reminder;
  return new Promise(resolve => {
    reminderRequest = { reminder, dues, resolve, result: null };
    renderReminderDialog();
    reminderDialog.showModal();
    scheduleMobileNavigationRecord();
  });
}

function submitReminder(config) {
  const { reminder, dues } = reminderRequest;
  if (!config) return showReminderError(reminderDialogMode() === "at" ? "Вкажіть дату й час" : "Вкажіть ціле число, не більше ніж рік");
  const next = createReminder(config);
  if (reminder && sameReminderSchedule(reminder, next)) { reminderDialog.close(); return; }
  const bases = next.kind === "at" ? [next.at] : dues.map(due => reminderBase(next, due, reminderDefaultTime));
  if (bases.some(base => new Date(`${base}:00`).getTime() <= Date.now())) return showReminderError("Цей час уже минув. Виберіть пізніший");
  reminderRequest.result = { reminder: next };
  reminderDialog.close();
}

function showReminderError(message) {
  reminderError.textContent = message;
  reminderError.hidden = false;
}

reminderForm.addEventListener("submit", event => {
  event.preventDefault();
  if (reminderPhrase.value.trim() && !reminderError.hidden) return;
  submitReminder(reminderDialogConfig());
});
reminderForm.addEventListener("input", event => {
  if (event.target !== reminderPhrase) {
    reminderPhrase.value = "";
    renderReminderDialog();
    return;
  }
  const phrase = reminderPhrase.value.trim();
  if (!phrase) { renderReminderDialog(); return; }
  const { dues } = reminderRequest;
  const config = parseReminderInput(phrase, localDateValue(), localTimeValue(new Date()), reminderDefaultTime,
    dues.length === 1 ? { date: dues[0].dueDate, time: dues[0].dueTime } : {});
  if (!config || (config.kind === "before-due" && reminderForm.querySelector('[data-reminder-mode="before-due"]').disabled)) {
    document.querySelector("#reminder-preview").textContent = "";
    showReminderError("Не вдалося розпізнати час нагадування. Уточніть фразу або виберіть час вручну");
    return;
  }
  reminderForm.dataset.mode = config.kind;
  if (config.kind === "at") {
    [reminderDate.value, reminderTime.value] = config.at.split("T");
  } else setReminderOffset(config.offsetMinutes);
  renderReminderDialog();
});
reminderForm.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.reminderMode) reminderForm.dataset.mode = button.dataset.reminderMode;
  else if (button.dataset.reminderBefore) setReminderOffset(Number(button.dataset.reminderBefore));
  else if (button.dataset.reminderAfter) {
    submitReminder({ kind: "at", at: localDateTimeValue(new Date(Date.now() + Number(button.dataset.reminderAfter) * 60000)) });
    return;
  } else return;
  reminderPhrase.value = "";
  renderReminderDialog();
});
document.querySelector("#reminder-delete").addEventListener("click", () => {
  reminderRequest.result = { reminder: null };
  reminderDialog.close();
});
reminderDialog.addEventListener("close", () => {
  const request = reminderRequest;
  reminderRequest = null;
  request?.resolve(request.result);
});

async function editSelectedReminders(closeMenu) {
  closeMenu();
  const selected = tasks.filter(task => selectedTaskIds.has(task.id) && task.status === "active");
  if (!selected.length) return;
  const shared = selected.every(task => sameReminderSchedule(task.reminder, selected[0].reminder)) ? selected[0].reminder : null;
  const result = await openReminderDialog({ reminder: shared || selected.find(task => task.reminder)?.reminder || null, dues: selected });
  if (result) await saveReminders(selected.map(task => task.id), result.reminder);
}

async function saveReminders(ids, reminder) {
  if (!ensureCurrentDay()) return false;
  try {
    await reminderDb.update(ids, () => reminder, { userEdited: true });
  } catch {
    toast("Не вдалося зберегти нагадування");
    return false;
  }
  await refresh();
  toast(reminder ? "Нагадування збережено" : "Нагадування видалено");
  return true;
}

document.querySelector("#selected-task-reminder").addEventListener("click", () => editSelectedReminders(() => closeTaskSelectionMore({ returnFocus: true })));
document.querySelector("#selected-upcoming-reminder").addEventListener("click", () => editSelectedReminders(() => closeUpcomingMenu({ restoreFocus: true })));
document.querySelector("#selected-step-reminder").addEventListener("click", () => editSelectedReminders(() => closeProjectSelectionMore({ focus: true })));
