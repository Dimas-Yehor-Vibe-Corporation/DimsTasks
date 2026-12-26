const calendarMonthNames = ["січ", "лют", "бер", "квіт", "трав", "черв", "лип", "серп", "вер", "жов", "лист", "груд"];
let calendarRangeMode = "month";
let pendingDateValue = null;
let pendingTimeValue = "";
let draftTimeHour = 0;
let draftTimeMinute = 0;
let timePickerPhase = "hour";
let timeDialogReturnFocus = null;
let visibleCalendarStart = null;
let datePickerReturnFocus = null;
let calendarTransition = null;

function dateFromValue(value) {
  return value ? new Date(`${value}T12:00:00`) : null;
}

function setPendingDate(value) {
  pendingDateValue = value || "";
  document.querySelector("#project-date-countdown").hidden = !editingProjectDate || !pendingDateValue;
  if (!pendingDateValue) pendingTimeValue = "";
  els.datePickerValue.textContent = value ? `${fullDateFormatter.format(dateFromValue(value))}${pendingTimeValue ? ` · ${pendingTimeValue}` : ""}` : "Без дати";
  els.timePickerClear.hidden = !pendingTimeValue;
  els.timePickerLabel.textContent = pendingTimeValue || "Не задано";
  document.querySelectorAll("[data-date-shortcut]").forEach(button => {
    const shortcutValue = button.dataset.dateShortcut === "today" ? localDateValue()
      : button.dataset.dateShortcut === "tomorrow" ? localDateValue(new Date(Date.now() + 86400000)) : "";
    button.classList.toggle("selected", shortcutValue === pendingDateValue);
    button.setAttribute("aria-pressed", String(shortcutValue === pendingDateValue));
  });
  renderCalendar();
}

function renderTimeDial({ preserveDisplay = false } = {}) {
  const value = timePickerPhase === "hour" ? draftTimeHour : draftTimeMinute;
  if (!preserveDisplay) {
    els.timeDisplayHour.value = String(draftTimeHour).padStart(2, "0");
    els.timeDisplayMinute.value = String(draftTimeMinute).padStart(2, "0");
  }
  els.timeDisplayHour.classList.toggle("active", timePickerPhase === "hour");
  els.timeDisplayMinute.classList.toggle("active", timePickerPhase === "minute");
  els.timeDial.dataset.phase = timePickerPhase;
  const values = timePickerPhase === "hour" ? Array.from({ length: 24 }, (_, index) => index) : Array.from({ length: 12 }, (_, index) => index * 5);
  const options = values.map(optionValue => {
    const button = document.createElement("button");
    const angle = (timePickerPhase === "hour" ? optionValue % 12 : optionValue / 5) * 30;
    const radius = timePickerPhase === "hour" && optionValue >= 12 ? 74 : 108;
    button.type = "button";
    button.dataset.timeValue = String(optionValue);
    button.style.setProperty("--dial-angle", `${angle}deg`);
    button.style.setProperty("--dial-radius", `${radius}px`);
    button.textContent = timePickerPhase === "minute" ? String(optionValue).padStart(2, "0") : String(optionValue);
    button.classList.toggle("selected", optionValue === value);
    button.setAttribute("aria-label", timePickerPhase === "hour" ? `${optionValue} година` : `${optionValue} хвилин`);
    button.setAttribute("aria-pressed", String(optionValue === value));
    return button;
  });
  const handAngle = (timePickerPhase === "hour" ? draftTimeHour % 12 : draftTimeMinute / 5) * 30;
  const handRadius = timePickerPhase === "hour" && draftTimeHour >= 12 ? 74 : 108;
  els.timeDial.style.setProperty("--hand-angle", `${handAngle}deg`);
  els.timeDial.style.setProperty("--hand-radius", `${handRadius}px`);
  els.timeDialOptions.replaceChildren(...options);
}

function updateDraftTimeInput(input, phase) {
  const maximum = phase === "hour" ? 23 : 59;
  const digits = input.value.replace(/\D/g, "").slice(0, 2);
  const value = Math.min(Number(digits), maximum);
  const display = Number(digits) > maximum ? String(value) : digits;
  if (input.value !== display) input.value = display;
  if (!digits) return;
  timePickerPhase = phase;
  if (phase === "hour") draftTimeHour = value;
  else draftTimeMinute = value;
  renderTimeDial({ preserveDisplay: true });
  if (phase === "hour" && digits.length === 2) {
    els.timeDisplayMinute.focus();
    activateTimeInput(els.timeDisplayMinute, "minute");
  }
}

function normalizeDraftTimeInputs() {
  const hour = Number(els.timeDisplayHour.value);
  const minute = Number(els.timeDisplayMinute.value);
  if (els.timeDisplayHour.value !== "" && Number.isFinite(hour)) draftTimeHour = Math.min(Math.max(hour, 0), 23);
  if (els.timeDisplayMinute.value !== "" && Number.isFinite(minute)) draftTimeMinute = Math.min(Math.max(minute, 0), 59);
  renderTimeDial();
}

function syncTimeDialogViewport() {
  if (els.timeDialogBackdrop.hidden) return;
  const viewport = window.visualViewport;
  els.timeDialogBackdrop.style.setProperty("--time-viewport-top", `${viewport?.offsetTop ?? 0}px`);
  els.timeDialogBackdrop.style.setProperty("--time-viewport-height", `${viewport?.height ?? window.innerHeight}px`);
}

window.visualViewport?.addEventListener("resize", syncTimeDialogViewport);
window.visualViewport?.addEventListener("scroll", syncTimeDialogViewport);
window.addEventListener("resize", syncTimeDialogViewport);

let timeExit;
let timeDialogCommit = null;
const timeModal = document.createElement("dialog");
timeModal.className = "time-picker-modal";
timeModal.setAttribute("aria-labelledby", "time-dialog-title");
document.body.append(timeModal);
timeModal.addEventListener("cancel", event => { event.preventDefault(); closeTimeDialog(); });

function openTimeDialog({ value = pendingTimeValue, commit = null } = {}) {
  if (!els.timeDialogBackdrop.hidden) return;
  const now = new Date();
  const roundedMinutes = Math.ceil(now.getMinutes() / 5) * 5;
  const [hour, minute] = value ? value.split(":").map(Number) : [(now.getHours() + (roundedMinutes === 60 ? 1 : 0)) % 24, roundedMinutes % 60];
  draftTimeHour = hour;
  draftTimeMinute = minute;
  timePickerPhase = "hour";
  timeDialogReturnFocus = document.activeElement;
  timeDialogCommit = commit;
  renderTimeDial();
  if (commit) {
    timeModal.append(els.timeDialogBackdrop);
    timeModal.showModal();
  }
  els.timeDialogBackdrop.hidden = false;
  document.body.classList.add("time-dialog-open");
  syncTimeDialogViewport();
  els.timeDialog.scrollTop = 0;
  els.timeDisplayHour.focus({ preventScroll: true });
  els.timeDisplayHour.select();
}

async function closeTimeDialog({ restoreFocus = true, animate = false } = {}) {
  timeExit?.cancel();
  timeExit = null;
  if (animate && !motionReduced.matches) {
    const translate = getComputedStyle(els.timeDialog).translate;
    for (const effect of els.timeDialog.getAnimations()) {
      if (effect.animationName === "op-slide") effect.cancel();
    }
    const closing = els.timeDialog.animate([
      { opacity: 1, translate },
      { opacity: 0, translate: "0 12px" }
    ], motionOptions("menu", "ease-dismiss"));
    timeExit = closing;
    await waitForMotion(closing);
    if (timeExit !== closing) return;
    timeExit = null;
  }
  els.timeDialogBackdrop.hidden = true;
  if (timeModal.open) {
    timeModal.close();
    document.body.append(els.timeDialogBackdrop);
  }
  timeDialogCommit = null;
  document.body.classList.remove("time-dialog-open");
  if (restoreFocus) timeDialogReturnFocus?.focus();
}

async function saveTimeDialog() {
  normalizeDraftTimeInputs();
  const value = `${String(draftTimeHour).padStart(2, "0")}:${String(draftTimeMinute).padStart(2, "0")}`;
  if (timeDialogCommit) {
    const commit = timeDialogCommit;
    await closeTimeDialog({ animate: true });
    commit(value);
    return;
  }
  pendingTimeValue = value;
  setPendingDate(pendingDateValue || localDateValue());
  await closeTimeDialog({ restoreFocus: false, animate: true });
  await savePendingDateSelection();
}

// Required reminder times use the same picker without changing the deadline draft.
function bindRequiredTimePicker(field, onChange = () => {}) {
  field.addEventListener("click", () => openTimeDialog({ value: field.value, commit: value => {
    field.value = value;
    onChange();
  } }));
}

function calendarWeekStart(date) {
  const start = new Date(date);
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  return start;
}

function calendarRangeEnd(start) {
  const end = new Date(start);
  if (calendarRangeMode === "month") {
    const nextMonth = new Date(start.getFullYear(), start.getMonth() + 2, 0, 12);
    end.setMonth(end.getMonth() + 1, 1);
    end.setDate(Math.min(start.getDate(), nextMonth.getDate()));
  }
  else end.setDate(end.getDate() + ({ "1-week": 2, "2-weeks": 3, "3-weeks": 4 }[calendarRangeMode] || 2) * 7);
  end.setDate(end.getDate() - 1);
  return end;
}

function shiftCalendarRange(direction) {
  calendarTransition?.();
  calendarTransition = null;
  const grid = els.calendarGrid;
  const panel = grid.closest(".calendar-panel");
  const animate = !motionReduced.matches && !els.datePickerBackdrop.hidden;
  const previous = animate ? grid.cloneNode(true) : null;
  const oldHeight = grid.offsetHeight;
  if (calendarRangeMode === "month") {
    const target = new Date(visibleCalendarStart.getFullYear(), visibleCalendarStart.getMonth() + direction, 1, 12);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0, 12).getDate();
    target.setDate(Math.min(visibleCalendarStart.getDate(), lastDay));
    visibleCalendarStart = target;
  }
  else visibleCalendarStart.setDate(visibleCalendarStart.getDate() + direction * ({ "1-week": 2, "2-weeks": 3, "3-weeks": 4 }[calendarRangeMode] || 2) * 7);
  renderCalendar();
  if (previous) calendarTransition = animateCalendarSlide(grid, previous, panel, direction, oldHeight, () => {
    calendarTransition = null;
  });
}

function animateCalendarSlide(grid, previous, panel, direction, oldHeight, onFinish) {
  previous.removeAttribute("id");
  previous.setAttribute("aria-hidden", "true");
  previous.inert = true;
  previous.style.cssText = `position:absolute;top:${grid.offsetTop}px;left:${grid.offsetLeft}px;width:${grid.offsetWidth}px;height:${oldHeight}px;pointer-events:none;`;
  panel.append(previous);
  const distance = grid.offsetWidth * .28 * direction;
  const options = motionOptions("expand", "ease-swipe");
  const outgoing = previous.animate([
    { transform: "translateX(0)", opacity: 1 },
    { transform: `translateX(${-distance}px)`, opacity: 0 }
  ], options);
  const incoming = grid.animate([
    { transform: `translateX(${distance}px)`, opacity: 0 },
    { transform: "translateX(0)", opacity: 1 }
  ], options);
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    outgoing.cancel();
    incoming.cancel();
    previous.remove();
    onFinish();
  };
  waitForMotion(incoming).then(cleanup);
  return cleanup;
}

function enableCalendarSwipe() {
  const panel = els.calendarGrid.closest(".calendar-panel");
  let gesture = null;
  let suppressClick = false;

  panel.addEventListener("pointerdown", event => {
    suppressClick = false;
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)
      || event.target.closest(".calendar-toolbar button")) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });

  window.addEventListener("pointerup", event => {
    if (!gesture || event.pointerId !== gesture.id) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    gesture = null;
    if (els.datePickerBackdrop.hidden || Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    suppressClick = true;
    shiftCalendarRange(dx > 0 ? -1 : 1);
  });

  window.addEventListener("pointercancel", event => {
    if (gesture?.id === event.pointerId) gesture = null;
  });

  panel.addEventListener("click", event => {
    if (!suppressClick) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClick = false;
  }, true);
}

function enableDatePickerLongPress(container, selector, onLongPress) {
  let press = null;
  let suppressClick = false;
  container.addEventListener("pointerdown", event => {
    const button = event.target.closest(selector);
    if (!button || !event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    suppressClick = false;
    press = { button, id: event.pointerId, x: event.clientX, y: event.clientY, startedAt: event.timeStamp };
  });
  window.addEventListener("pointermove", event => {
    if (press?.id === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12) press = null;
  });
  window.addEventListener("pointerup", event => {
    if (press?.id !== event.pointerId) return;
    const { button, startedAt } = press;
    press = null;
    if (els.datePickerBackdrop.hidden || !button.isConnected || event.timeStamp - startedAt < 550) return;
    suppressClick = true;
    // Focus the time input during the release gesture so the touch keyboard can open.
    onLongPress(button);
  });
  window.addEventListener("pointercancel", event => { if (press?.id === event.pointerId) press = null; });
  container.addEventListener("contextmenu", event => {
    if (event.target.closest(selector)) event.preventDefault();
  });
  container.addEventListener("click", event => {
    if (!suppressClick || !event.detail) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClick = false;
  }, true);
}

function showCalendarDate(value) {
  visibleCalendarStart = calendarWeekStart(dateFromValue(value));
  renderCalendar();
}

function calendarRangeLabel(start, end) {
  const crossesYear = start.getFullYear() !== end.getFullYear();
  const label = date => `${date.getDate()} ${calendarMonthNames[date.getMonth()]}${crossesYear ? ` ${date.getFullYear()}` : ""}`;
  return `${label(start)} – ${label(end)}`;
}

function renderCalendar() {
  if (!visibleCalendarStart) return;
  const todayValue = localDateValue();
  const start = visibleCalendarStart;
  const end = calendarRangeEnd(start);
  els.calendarPrevious.disabled = false;
  els.calendarMonth.textContent = calendarRangeLabel(start, end);
  const firstWeekday = (start.getDay() + 6) % 7;
  const cells = Array.from({ length: firstWeekday }, () => {
    const spacer = document.createElement("span");
    spacer.className = "calendar-spacer";
    return spacer;
  });
  for (const date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
    const value = localDateValue(date);
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.date = value;
    if (value < todayValue) button.dataset.dateTone = "overdue";
    button.textContent = date.getDate();
    button.classList.toggle("outside-month", date.getMonth() !== start.getMonth() || date.getFullYear() !== start.getFullYear());
    button.setAttribute("role", "gridcell");
    button.setAttribute("aria-label", fullDateFormatter.format(dateFromValue(value)));
    if (value === todayValue) { button.classList.add("today"); button.setAttribute("aria-current", "date"); }
    if (value === pendingDateValue) { button.classList.add("selected"); button.setAttribute("aria-selected", "true"); }
    cells.push(button);
  }
  els.calendarGrid.replaceChildren(...cells);
}

function openDatePicker(initialValue = els.date.value, initialTime = els.time.value) {
  datePickerReturnFocus = document.activeElement;
  document.querySelector("#project-date-countdown").dataset.previous = String(projectEls.showCountdown.checked);
  const today = new Date();
  visibleCalendarStart = calendarWeekStart(dateFromValue(localDateValue()));
  els.todayWeekday.textContent = weekdayFormatter.format(today);
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  els.tomorrowWeekday.textContent = weekdayFormatter.format(tomorrow);
  els.datePickerBackdrop.hidden = false;
  document.body.classList.add("date-picker-open");
  pendingTimeValue = initialValue ? (initialTime || "") : "";
  setPendingDate(initialValue);
  requestAnimationFrame(() => els.datePicker.focus());
}

function closeDatePicker() {
  if (document.querySelector("#project-date-countdown").dataset.committed !== "true") {
    projectEls.showCountdown.checked = document.querySelector("#project-date-countdown").dataset.previous === "true";
  }
  delete document.querySelector("#project-date-countdown").dataset.committed;
  document.querySelector("#project-date-countdown").hidden = true;
  els.datePickerBackdrop.hidden = true;
  document.body.classList.remove("date-picker-open");
  datePickerReturnFocus?.focus();
  if (!els.editor.hidden) void resolveEditorReminderDeadline();
}
