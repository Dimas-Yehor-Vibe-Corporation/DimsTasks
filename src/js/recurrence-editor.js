const repeatPanel = document.querySelector("#task-repeat");
const repeatControl = name => repeatPanel.querySelector("#repeat-" + name);
let manualRepeat = null;
let recognizedRepeat = null;
let overriddenRepeatPhrase = null;
let repeatTaskId = null;
// Repetition switched off together with the deadline. A new deadline brings it back.
let repeatWithoutDeadline = null;

for (const [index, label] of ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"].entries()) {
  const wrapper = document.createElement("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.value = (index + 1) % 7;
  wrapper.append(input, label);
  repeatControl("days").append(wrapper);
}

function applyRecurringDraft(task, rule) {
  if (!rule) return;
  task.dueDate ||= rule.anchor;
  task.recurrence = rule === manualRepeat ? { ...rule } : recurrenceFromDeadline(rule, task.dueDate);
}

function readManualRecurrence() { return manualRepeat; }
function readEditorRecurrence() {
  return recognizedRepeat ? recurrenceFromDeadline(recognizedRepeat, els.date.value) : manualRepeat;
}

// Repetition needs a deadline, so «Без дати» removes both.
function stopEditorRecurrence() {
  const rule = readEditorRecurrence();
  if (!rule) return;
  const fromTitle = Boolean(recognizedRepeat);
  manualRepeat = null;
  if (fromTitle) taskTitleRecognition.overrideRecurrence();
  // Dismissing the phrase updates the editor synchronously. Store the snapshot afterwards.
  repeatWithoutDeadline = { rule, fromTitle };
  renderRepeatControls(null);
  toast("Повторення вимкнено, бо терміну немає");
}

function renderRepeatControls(rule) {
  repeatControl("mode").value = rule?.mode || "";
  repeatControl("options").hidden = !rule;
  repeatControl("label").textContent = rule ? (rule.mode === "calendar" ? "За розкладом" : "Від виконання") : "Ніколи";
  repeatControl("skip").hidden = !repeatTaskId;
  if (!rule) {
    repeatControl("interval").value = 1;
    repeatControl("unit").value = "day";
    repeatControl("anchor").value = "";
    repeatControl("clock").checked = false;
    repeatControl("end").value = "";
    repeatControl("until").value = "";
    repeatControl("remaining").value = 3;
    for (const box of repeatControl("days").querySelectorAll("input")) box.checked = false;
    return;
  }
  repeatControl("clock").checked = Boolean(rule.repeatClock);
  for (const key of ["interval", "unit", "anchor"]) repeatControl(key).value = rule[key];
  repeatControl("anchor").parentElement.hidden = rule.mode !== "calendar";
  repeatControl("days").hidden = rule.unit !== "week" || rule.mode !== "calendar";
  for (const box of repeatControl("days").querySelectorAll("input")) box.checked = rule.days.includes(Number(box.value));
  repeatControl("end").value = rule.until ? "until" : rule.remaining ? "remaining" : "";
  repeatControl("until").hidden = !rule.until;
  repeatControl("remaining").hidden = !rule.remaining;
  repeatControl("until").value = rule.until || "";
  repeatControl("remaining").value = rule.remaining || 3;
  const date = nextRecurrenceDate(rule, els.date.value || rule.anchor, localDateValue());
  repeatControl("preview").textContent = date ? "Якщо виконати сьогодні, наступний термін — " + date.split("-").reverse().join(".") : "Це останнє повторення";
}

function loadEditorRecurrence(task) {
  overriddenRepeatPhrase = null;
  repeatWithoutDeadline = null;
  manualRepeat = task?.recurrence || null;
  recognizedRepeat = null;
  repeatTaskId = task?.id || null;
  repeatPanel.hidden = Boolean(task && task.status !== "active");
  repeatPanel.open = false;
  renderRepeatControls(manualRepeat);
}

els.input.addEventListener("titlerecurrence", event => {
  const phrase = JSON.stringify(event.detail);
  if (phrase !== overriddenRepeatPhrase) overriddenRepeatPhrase = null;
  recognizedRepeat = overriddenRepeatPhrase ? null : event.detail;
  if (repeatWithoutDeadline && els.date.value) {
    const { rule, fromTitle } = repeatWithoutDeadline;
    manualRepeat = fromTitle ? recurrenceFromDeadline(rule, els.date.value) : rule;
    repeatWithoutDeadline = null;
  }
  renderRepeatControls(readEditorRecurrence());
});
repeatPanel.addEventListener("change", event => {
  const activeRepeatPhrase = recognizedRepeat;
  repeatWithoutDeadline = null;
  const previousRule = readEditorRecurrence();
  const mode = repeatControl("mode").value;
  const anchor = repeatControl("anchor").value || els.date.value || localDateValue();
  const ending = repeatControl("end").value;
  manualRepeat = mode ? { mode, anchor, repeatClock: repeatControl("clock").checked, interval: Math.min(999, Math.max(1, Math.floor(Number(repeatControl("interval").value)) || 1)),
    unit: repeatControl("unit").value,
    ...(repeatControl("unit").value === "month" && previousRule?.monthDay && event.target !== repeatControl("anchor") && { monthDay: previousRule.monthDay }),
    days: [...repeatControl("days").querySelectorAll(":checked")].map(box => Number(box.value)),
    until: ending === "until" ? repeatControl("until").value || anchor : null,
    remaining: ending === "remaining" ? Math.max(1, Math.floor(Number(repeatControl("remaining").value)) || 1) : null } : null;
  if (activeRepeatPhrase) overriddenRepeatPhrase = JSON.stringify(activeRepeatPhrase);
  recognizedRepeat = null;
  if (activeRepeatPhrase && !manualRepeat) taskTitleRecognition.overrideRecurrence();
  renderRepeatControls(manualRepeat);
  updateDesktopSaveState();
});
repeatControl("skip").addEventListener("click", async () => {
  const task = tasks.find(item => item.id === repeatTaskId);
  const edits = openTaskTextEdits();
  if (task && edits) {
    await completeTask(task, edits, repeatControl("skip"), { skip: true });
    repeatControl("skip").disabled = false;
    hideTaskEditor();
  }
});
