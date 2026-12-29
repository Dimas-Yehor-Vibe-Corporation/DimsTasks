const clearDataDialog = document.querySelector("#clear-data-dialog");
const clearDataPhrase = document.querySelector("#clear-data-phrase");
const clearDataConfirm = document.querySelector("#clear-data-confirm");
let clearDataSnapshot = null;
function resetClearDataDialog() {
  document.querySelector("#clear-data-form").reset();
  document.querySelector("#clear-data-error").hidden = true;
  clearDataConfirm.disabled = true;
}
document.querySelector("#clear-data-open").addEventListener("click", () => {
  resetClearDataDialog();
  clearDataDialog.showModal();
  clearDataPhrase.focus();
});
document.querySelector("#clear-data-cancel").addEventListener("click", () => {
  diagnostics.capture("operation.cancelled", diagnostics.start("data.clear"));
  clearDataDialog.close();
});
document.querySelectorAll('#clear-data-form input[type="checkbox"]').forEach(input => input.addEventListener("change", () => {
  clearDataConfirm.disabled = !document.querySelector('#clear-data-form input[type="checkbox"]:checked')
    || clearDataPhrase.value.trim().toLocaleLowerCase("uk-UA").replace(/\s+/g, " ") !== "так, видалити";
}));
clearDataPhrase.addEventListener("input", () => {
  clearDataConfirm.disabled = !document.querySelector('#clear-data-form input[type="checkbox"]:checked')
    || clearDataPhrase.value.trim().toLocaleLowerCase("uk-UA").replace(/\s+/g, " ") !== "так, видалити";
  document.querySelector("#clear-data-error").hidden = true;
});
document.querySelector("#clear-data-form").addEventListener("submit", async event => {
  const diagnosticOp = diagnostics.start("data.clear");
  event.preventDefault();
  if (clearDataConfirm.disabled) { diagnostics.capture("operation.rejected", diagnosticOp); document.querySelector("#clear-data-error").hidden = false; return; }
  clearDataConfirm.disabled = true;
  const selection = { completed: document.querySelector("#clear-completed").checked,
    active: document.querySelector("#clear-active").checked,
    lists: document.querySelector("#clear-lists").checked,
    projects: document.querySelector("#clear-projects").checked,
    settings: document.querySelector("#clear-settings").checked };
  try {
    diagnostics.capture("clear.selection", diagnosticOp, selection);
    const snapshot = await diagnostics.bind(diagnosticOp, appDb.clearUserData)(selection);
    clearDataSnapshot = { data: snapshot, expected: selection.lists
      ? placementInventory({ lists: [{ id: INBOX_LIST_ID }], sections: [] }) : placementInventory(snapshot) };
    clearDataDialog.close();
    await initializeApp();
    toast(selection.completed && !selection.active && !selection.lists && !selection.projects && !selection.settings ? "Історію видалено" : "Вибрані дані видалено", { duration: 3000, action: async () => {
      if (!clearDataSnapshot) return;
      const undoOp = diagnostics.start("action.undo", { parent: diagnosticOp?.id });
      const saved = clearDataSnapshot;
      clearDataSnapshot = null;
      try {
        await diagnostics.bind(undoOp, appDb.replaceAll)(saved.data, saved.expected);
        await initializeApp();
        toast("Очищення скасовано");
      } catch (_error) { diagnostics.error(undoOp, _error);
        clearDataSnapshot = saved;
        toast("Не вдалося відновити дані");
      }
    } });
    setTimeout(() => { if (clearDataSnapshot?.data === snapshot) clearDataSnapshot = null; }, 3000);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    clearDataConfirm.disabled = false;
    toast("Не вдалося очистити дані");
  }
});
clearDataDialog.addEventListener("click", event => { if (event.target === clearDataDialog) clearDataDialog.close(); });
 els.navUpcoming.addEventListener("click", openUpcoming);
els.settingsOpen.addEventListener("click", openSettings);
els.settingsClose.addEventListener("click", () => closeSettings());
const titleHelpDialog = document.querySelector("#title-help-dialog");
document.querySelector("#title-help-open").addEventListener("click", () => titleHelpDialog.showModal());
document.querySelector("#title-help-close").addEventListener("click", () => titleHelpDialog.close());
titleHelpDialog.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); titleHelpDialog.close(); }
});
document.querySelector("#interface-accent-options").addEventListener("change", async event => {
  const options = event.currentTarget;
  const previous = options.querySelector(".color-options").dataset.preferredAccent;
  const selected = event.target.value;
  options.disabled = true;
  try {
    await settingsDb.setInterfaceAccent(selected);
    renderInterfaceAccent(selected);
  } catch {
    renderInterfaceAccent(previous);
    toast("Не вдалося зберегти акцент");
  } finally {
    options.disabled = false;
  }
});

els.themeToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.theme_toggle");
  const previousTheme = manualTheme;
  manualTheme = els.themeToggle.checked ? "dark" : "light";
  renderAppearanceSettings();
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setTheme)(manualTheme);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    manualTheme = previousTheme;
    renderAppearanceSettings();
    toast("Не вдалося зберегти тему");
  }
});
els.systemThemeToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.system_theme_toggle");
  const previous = useSystemTheme;
  useSystemTheme = els.systemThemeToggle.checked;
  renderAppearanceSettings();
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setUseSystemTheme)(useSystemTheme);
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    useSystemTheme = previous;
    renderAppearanceSettings();
    toast("Не вдалося зберегти режим теми");
  }
});
els.returnOverdueToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.return_overdue_toggle");
  const previous = returnOverdueToInbox;
  returnOverdueToInbox = els.returnOverdueToggle.checked;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setReturnOverdueToInbox)(returnOverdueToInbox);
    if (await processOverdueTasks()) renderCurrentTasks();
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    returnOverdueToInbox = previous;
    els.returnOverdueToggle.checked = previous;
    toast("Не вдалося зберегти налаштування");
  }
});
els.searchActiveListsFirstToggle.addEventListener("change", async () => {
  const toggle = els.searchActiveListsFirstToggle;
  const diagnosticOp = diagnostics.start("settings.search_active_lists_first");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setSearchActiveListsFirst)(toggle.checked);
    searchActiveListsFirst = toggle.checked;
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = searchActiveListsFirst;
    toast("Не вдалося зберегти налаштування");
  } finally { toggle.disabled = false; }
});
els.showEarliestGroupTimeToggle.addEventListener("change", async () => {
  const toggle = els.showEarliestGroupTimeToggle;
  const diagnosticOp = diagnostics.start("settings.show_earliest_group_time");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setShowEarliestGroupTime)(toggle.checked);
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = showEarliestGroupTime;
    toast("Не вдалося зберегти налаштування");
    return;
  } finally { toggle.disabled = false; }
  showEarliestGroupTime = toggle.checked;
  renderCurrentTasks();
});
els.taskDescriptionExpandedToggle.addEventListener("change", async () => {
  const toggle = els.taskDescriptionExpandedToggle;
  const diagnosticOp = diagnostics.start("settings.task_description_expanded");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setTaskDescriptionExpanded)(toggle.checked);
    taskDescriptionExpanded = toggle.checked;
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = taskDescriptionExpanded;
    toast("Не вдалося зберегти налаштування");
  } finally { toggle.disabled = false; }
});
els.inboxContinuousAddToggle.addEventListener("change", async () => {
  const toggle = els.inboxContinuousAddToggle;
  const diagnosticOp = diagnostics.start("settings.inbox_continuous_add");
  toggle.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setInboxContinuousAdd)(toggle.checked);
    inboxContinuousAdd = toggle.checked;
  } catch (error) {
    diagnostics.error(diagnosticOp, error);
    toggle.checked = inboxContinuousAdd;
    toast("Не вдалося зберегти налаштування");
  } finally { toggle.disabled = false; }
});
els.todayTaskCreationSelect.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.today_task_creation_select");
  const select = els.todayTaskCreationSelect;
  select.disabled = true;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setTodayTaskCreationMode)(select.value);
    todayTaskCreationMode = select.value;
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    select.value = todayTaskCreationMode;
    toast("Не вдалося зберегти налаштування");
  } finally { select.disabled = false; }
});
els.showCompletedProjectsToggle.addEventListener("change", async () => {
  const toggle = els.showCompletedProjectsToggle;
  const enabled = toggle.checked;
  toggle.disabled = true;
  try {
    await settingsDb.setShowCompletedProjects(enabled);
    showCompletedProjects = enabled;
    renderProjects();
  } catch {
    toggle.checked = showCompletedProjects;
    toast("Не вдалося зберегти налаштування");
  } finally {
    toggle.disabled = false;
  }
});

els.projectPreviewToggle.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.project_preview_toggle");
  const previous = projectPreview;
  projectPreview = els.projectPreviewToggle.checked;
  try { await diagnostics.bind(diagnosticOp, settingsDb.setProjectPreview)(projectPreview); delete projectEls.steps.dataset.previewProjectId; }
  catch (_error) { diagnostics.error(diagnosticOp, _error); projectPreview = previous; els.projectPreviewToggle.checked = previous; toast("Не вдалося зберегти налаштування"); }
});
els.startScreenSelect.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.start_screen_select");
  const previous = startScreen;
  startScreen = els.startScreenSelect.value;
  try {
    await diagnostics.bind(diagnosticOp, settingsDb.setStartScreen)(startScreen);
    toast("Стартовий екран збережено");
  } catch (_error) { diagnostics.error(diagnosticOp, _error);
    startScreen = previous;
    els.startScreenSelect.value = previous;
    toast("Не вдалося зберегти стартовий екран");
  }
});
els.calendarRangeSelect.addEventListener("change", async () => {
  const diagnosticOp = diagnostics.start("settings.calendar_range_select");
  const previous = calendarRangeMode;
  calendarRangeMode = els.calendarRangeSelect.value;
  try { await diagnostics.bind(diagnosticOp, settingsDb.setCalendarRange)(calendarRangeMode); }
  catch (_error) { diagnostics.error(diagnosticOp, _error);
    calendarRangeMode = previous;
    els.calendarRangeSelect.value = previous;
    toast("Не вдалося зберегти період календаря");
  }
});
function renderAppearanceSettings() {
  const theme = useSystemTheme ? (systemThemeQuery.matches ? "dark" : "light") : manualTheme;
  applyTheme(theme, { manualTheme, useSystemTheme });
}

async function loadAppearanceSettings() {
  const appearance = await settingsDb.appearance();
  manualTheme = appearance.theme;
  useSystemTheme = appearance.useSystemTheme;
  renderOpenProps(appearance.accentPalette);
  renderInterfaceAccent(appearance.interfaceAccent);
  renderAppearanceSettings();
}
