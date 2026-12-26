function localTimeValue(date = new Date()) {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

async function processOverdueTasks() {
  if (overdueProcessing) return overdueProcessing;
  overdueProcessing = (async () => {
    const returnedAt = new Date().toISOString();
    const updated = returnOverdueTasksToInbox(tasks, { enabled: returnOverdueToInbox, localDate: localDateValue(), localTime: localTimeValue(), returnedAt });
    const changed = updated.filter((task, index) => task !== tasks[index]);
    if (!changed.length) return false;
    await taskDb.editMany(changed, tasks, undefined, { userEdited: false });
    tasks = updated.sort(compareTasks);
    return true;
  })().finally(() => { overdueProcessing = null; });
  return overdueProcessing;
}

async function refreshDateDependentUI() {
  const today = localDateValue();
  const minute = localTimeValue();
  if (today === currentLocalDate && minute === currentLocalMinute) return;
  const dayChanged = today !== currentLocalDate;
  if (dayChanged) { showDayChangePrompt(); return; }
  currentLocalDate = today;
  currentLocalMinute = minute;
  await processOverdueTasks();
  requestDateTaskRedraw(renderCurrentTasks);
  if (!els.editor.hidden) {
    els.dateLabel.textContent = readableDueDate(els.date.value, els.time.value);
    applyDateTone(els.datePickerOpen, els.date.value, els.time.value);
  }
  if (!els.datePickerBackdrop.hidden) {
    const now = new Date();
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    els.todayWeekday.textContent = weekdayFormatter.format(now);
    els.tomorrowWeekday.textContent = weekdayFormatter.format(tomorrow);
    setPendingDate(pendingDateValue);
  }
}

function scheduleDateChangeCheck() {
  clearTimeout(dateChangeTimer);
  const now = new Date();
  const nextMinute = new Date(now);
  nextMinute.setSeconds(60, 0);
  dateChangeTimer = setTimeout(() => {
    refreshDateDependentUI();
    scheduleDateChangeCheck();
  }, nextMinute.getTime() - now.getTime() + 50);
}

function checkForDateChange() {
  refreshDateDependentUI().catch(() => { todayLayout = null; });
  scheduleDateChangeCheck();
}

