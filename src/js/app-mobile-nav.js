// Android Back traverses real views. Keep browser history limited to this session's UI states.
let mobileNavSession = null;
let mobileNavEntries = [];
let mobileNavIndex = 0;
let mobileNavApplying = false;
let mobileNavTimer = null;
// True between our own history.back() and its popstate. A second step back then would leave the app.
let mobileNavReturning = false;

function mobileNavigationEnabled() {
  return matchMedia("(max-width: 759px)").matches;
}

function mobileNavigationState() {
  const menuOpen = els.mainMenuOpen.getAttribute("aria-expanded") === "true";
  const settingsOpen = els.settingsOpen.getAttribute("aria-expanded") === "true";
  const listEditorOpen = els.listEditorOpen.getAttribute("aria-expanded") === "true";
  return {
    screen: projectEls.shell.classList.contains("projects-mode") ? "projects" : !upcoming.screen.hidden ? "upcoming" : "list",
    upcomingDate,
    listId: activeListId,
    projectId: !projectEls.screen.hidden ? activeProjectId : null,
    menu: menuOpen,
    allLists: menuOpen && isAllLists(),
    search: openSearchDialogMode(),
    duplicateMerge: duplicates.dialog.open,
    settings: settingsOpen,
    trash: !trashScreen.hidden,
    trashDetail: trashScreen.hidden ? null : trashDetailId,
    reminders: !remindersScreen.hidden,
    staleReview: staleReviewScreen.hidden ? null : staleReviewTab,
    reminderDialog: isReminderDialogOpen(),
    completed: !els.completedTasksScreen.hidden,
    completedWeek: !els.completedTasksScreen.hidden ? completedWeekOffset : 0,
    completedDetail: !els.completedTasksScreen.hidden ? completedDetailId : null,
    listEditor: listEditorOpen,
    projectEditor: !projectEls.editor.hidden,
    projectSections: projectEls.sectionsDialog.open,
    projectSectionAction: projectEls.sectionActionDialog.open ? { action: projectEls.sectionActionDialog.dataset.action, ids: [...(sectionDialogScope?.kind === "list" ? selectedListSectionIds : selectedProjectSectionIds)], scope: sectionDialogScope } : null,
    projectDescription: projectEls.descriptionDialog.open,
    taskEditor: !els.editor.hidden && !els.editor.classList.contains("is-closing")
      ? (els.editor.dataset.taskId || "new") : null,
    taskListId: !els.editor.hidden && !els.editor.classList.contains("is-closing")
      ? (editorPlacementBeforeKeyword?.listId || els.taskListSelect.value) : null,
    datePicker: !els.datePickerBackdrop.hidden,
    upcomingCalendar: !upcoming.backdrop.hidden,
    timeDialog: !els.timeDialogBackdrop.hidden,
    attachDialog: !projectEls.attachBackdrop.hidden,
    attachSectionId: attachTargetSectionId,
    convertDialog: !projectEls.convertDialogBackdrop.hidden,
    createFromStepsDialog: !projectEls.createFromStepsBackdrop.hidden,
    createFromStepsMode: projectEls.createFromStepsDialog.dataset.mode,
    completeDialog: !projectEls.completeDialogBackdrop.hidden,
    deleteDialog: !projectEls.deleteDialogBackdrop.hidden,
    overdueDialog: !projectEls.overdueDialogBackdrop.hidden,
    detachDialog: !els.taskDetachDialogBackdrop.hidden,
    taskAttachDialog: !els.taskAttachDialogBackdrop.hidden,
    listDeleteDialog: !els.listSelectionDeleteBackdrop.hidden
  };
}

function sameMobileNavigation(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function mobileNavigationEntry(index, view) {
  return { dimsTasksNavigation: mobileNavSession, index, view };
}

function recordMobileNavigation(alwaysPush = false) {
  if (!mobileNavSession || mobileNavApplying || mobileNavReturning || !mobileNavigationEnabled()) return;
  const view = mobileNavigationState();
  if (sameMobileNavigation(view, mobileNavEntries[mobileNavIndex])) return;
  if (!alwaysPush && mobileNavIndex > 0 && sameMobileNavigation(view, mobileNavEntries[mobileNavIndex - 1])) {
    mobileNavReturning = true;
    history.back();
    return;
  }
  mobileNavEntries = mobileNavEntries.slice(0, mobileNavIndex + 1);
  mobileNavEntries.push(view);
  mobileNavIndex++;
  history.pushState(mobileNavigationEntry(mobileNavIndex, view), "");
}

function replaceMobileNavigation() {
  if (!mobileNavSession || !mobileNavigationEnabled()) return;
  const view = mobileNavigationState();
  mobileNavEntries[mobileNavIndex] = view;
  history.replaceState(mobileNavigationEntry(mobileNavIndex, view), "");
}

function scheduleMobileNavigationRecord() {
  if (!mobileNavSession || mobileNavApplying || !mobileNavigationEnabled()) return;
  clearTimeout(mobileNavTimer);
  mobileNavTimer = setTimeout(recordMobileNavigation, 0);
}

async function restoreMobileNavigation(view) {
  const diagnosticOp = diagnostics.start("navigation.history");
  mobileNavApplying = true;
  clearTimeout(mobileNavTimer);
  try {
    const current = mobileNavigationState();
    if (current.duplicateMerge && !view.duplicateMerge) closeDuplicateMerge({ fromHistory: true });
    if (current.search && current.search !== view.search) hideGlobalSearch();
    const sameParent = ["screen", "listId", "projectId", "menu", "allLists", "settings", "completed",
      "listEditor", "projectEditor", "taskEditor"].every(key => current[key] === view[key]);
    if (current.reminderDialog && !view.reminderDialog) closeReminderDialogs();
    if (sameParent) {
      if (current.staleReview && !view.staleReview) closeStaleReview({ fromHistory: true });
      if (view.staleReview && view.staleReview !== current.staleReview) openStaleReview({ fromHistory: true, tab: view.staleReview });
      if (current.reminders && !view.reminders) closeReminders();
      if (view.reminders && !current.reminders) openReminders();
      if (current.trash && !view.trash) closeTrash({ fromHistory: true });
      if (view.trash && !current.trash) openTrash({ fromHistory: true, detailId: view.trashDetail });
      else if (view.trash && view.trashDetail !== current.trashDetail) showTrashView(view.trashDetail);
      if (current.projectSectionAction && !view.projectSectionAction) closeProjectSectionAction();
      if (view.projectSectionAction && !current.projectSectionAction) restoreProjectSectionAction(view.projectSectionAction);
      if (current.projectSections && !view.projectSections) closeProjectSections();
      if (current.projectDescription && !view.projectDescription) closeProjectDescription();
      if (view.projectSections && !current.projectSections) await openProjectSections();
      if (view.projectDescription && !current.projectDescription) openProjectDescription();
      if (current.timeDialog && !view.timeDialog) closeTimeDialog();
      if (current.datePicker && !view.datePicker) closeDatePicker();
      if (current.upcomingCalendar && !view.upcomingCalendar) closeUpcomingCalendar();
      if (view.upcomingCalendar && !current.upcomingCalendar) openUpcomingCalendar();
      if (current.attachDialog && !view.attachDialog) closeAttachDialog();
      if (current.convertDialog && !view.convertDialog) closeProjectConvertDialog();
      if (current.createFromStepsDialog && !view.createFromStepsDialog) closeCreateFromStepsDialog();
      if (current.detachDialog && !view.detachDialog) closeTaskDetachDialog();
      if (current.taskAttachDialog && !view.taskAttachDialog) closeTaskAttachDialog();
      if (current.listDeleteDialog && !view.listDeleteDialog) closeSelectedListsDeleteDialog();
      if (current.completeDialog && !view.completeDialog) closeProjectCompleteDialog(null);
      if (current.deleteDialog && !view.deleteDialog) closeProjectDeleteDialog(null);
      if (current.overdueDialog && !view.overdueDialog) closeProjectOverdueDialog();
      if (view.completed) {
        completedWeekOffset = view.completedWeek;
        completedDetailId = tasks.some(task => task.id === view.completedDetail && task.status === "completed")
          ? view.completedDetail : null;
        renderCompletedTasks();
      }
      if (view.datePicker && !current.datePicker) {
        editingProjectDate = view.projectEditor;
        openDatePicker(view.projectEditor ? projectEls.dueDate.value : els.date.value,
          view.projectEditor ? projectEls.dueTime.value : els.time.value);
      }
      if (view.timeDialog && !current.timeDialog) {
        if (reminderDialog.open) reminderTime.click();
        else if (reminderTimeDialog.open) document.querySelector("#reminder-default-time").click();
        else if (view.datePicker) openTimeDialog();
      }
      if (view.attachDialog && !current.attachDialog) openAttachDialog(view.attachSectionId || null,
        projectEls.taskList.querySelector(`[data-section-id="${view.attachSectionId || PROJECT_ROOT_SECTION_ID}"] .list-section-add`) || projectEls.editOpen);
      if (view.convertDialog && !current.convertDialog) openProjectConvertDialog();
      if (view.createFromStepsDialog && !current.createFromStepsDialog) openCreateFromStepsDialog(view.createFromStepsMode);
      if (view.detachDialog && !current.detachDialog) openTaskDetachDialog();
      if (view.taskAttachDialog && !current.taskAttachDialog) els.taskAttachProject.click();
      if (view.completeDialog && !current.completeDialog) requestProjectCompletion(Math.max(1, selectedProjectIds.size));
      if (view.deleteDialog && !current.deleteDialog) requestProjectDeletion(Math.max(1, selectedProjectIds.size));
      if (view.overdueDialog && !current.overdueDialog) openProjectOverdueDialog();
      if (view.listDeleteDialog && !current.listDeleteDialog) els.mainMenuDeleteSelected.click();
      if (view.search) showGlobalSearch({ mode: view.search });
      return;
    }
    if (projectEls.sectionActionDialog.open) closeProjectSectionAction();
    if (projectEls.sectionsDialog.open) closeProjectSections();
    if (projectEls.descriptionDialog.open) closeProjectDescription();
    if (!els.timeDialogBackdrop.hidden) closeTimeDialog();
    if (!els.datePickerBackdrop.hidden) closeDatePicker();
    if (!projectEls.attachBackdrop.hidden) closeAttachDialog();
    if (!projectEls.convertDialogBackdrop.hidden) closeProjectConvertDialog();
    if (!projectEls.createFromStepsBackdrop.hidden) closeCreateFromStepsDialog();
    if (!els.taskDetachDialogBackdrop.hidden) closeTaskDetachDialog();
    if (!els.taskAttachDialogBackdrop.hidden) closeTaskAttachDialog();
    if (!els.listSelectionDeleteBackdrop.hidden) closeSelectedListsDeleteDialog();
    if (!projectEls.completeDialogBackdrop.hidden) closeProjectCompleteDialog(null);
    if (!projectEls.deleteDialogBackdrop.hidden) closeProjectDeleteDialog(null);
    if (!projectEls.overdueDialogBackdrop.hidden) closeProjectOverdueDialog();
    if (!els.editor.hidden && !els.editor.classList.contains("is-closing")) {
      await saveAndLeaveTaskEditor({ allowEmptyNew: true });
      if (!els.editor.classList.contains("is-closing")) {
        history.pushState(mobileNavigationEntry(mobileNavIndex, mobileNavigationState()), "");
        return;
      }
    }
    if (!projectEls.editor.hidden) {
      await saveProjectFields({ closeAfter: true });
      if (!projectEls.editor.hidden) return;
    }
    if (!els.listEditor.hidden && els.listEditor.classList.contains("is-open")) {
      await saveActiveListName(null, { fromHistory: true });
      if (els.listEditor.classList.contains("is-open")) return;
    }
    if (!staleReviewScreen.hidden) closeStaleReview({ fromHistory: true });
    if (!remindersScreen.hidden) closeReminders();
    if (!trashScreen.hidden) closeTrash({ fromHistory: true });
    if (!els.completedTasksScreen.hidden) closeCompletedTasks({ fromHistory: true });
    if (!els.settingsScreen.hidden) closeSettings({ fromHistory: true });
    if (!els.mainMenu.hidden) closeMainMenu({ fromHistory: true });
    if (!projectEls.screen.hidden) await closeProject();

    if (view.screen === "projects") {
      openProjects();
      if (view.projectId && projects.some(project => project.id === view.projectId)) openProject(view.projectId, { showOverdue: false });
    } else if (view.screen === "upcoming") {
      openUpcoming({ date: view.upcomingDate || localDateValue() });
    } else {
      openList(lists.some(list => list.id === view.listId) || isDayList(view.listId)
        ? view.listId : INBOX_LIST_ID);
    }
    if (view.menu) openMainMenu({ allLists: view.allLists });
    if (view.settings) openSettings();
    if (view.reminders) openReminders();
    if (view.staleReview) openStaleReview({ fromHistory: true, tab: view.staleReview });
    if (view.trash) openTrash({ fromHistory: true, detailId: view.trashDetail });
    if (view.completed) {
      openCompletedTasks();
      completedWeekOffset = view.completedWeek;
      completedDetailId = tasks.some(task => task.id === view.completedDetail && task.status === "completed")
        ? view.completedDetail : null;
      renderCompletedTasks();
    }
    if (view.listEditor && activeList()?.kind === "regular") openListEditor();
    if (view.projectEditor && view.projectId && !projectEls.screen.hidden) openProjectEditor();
    if (view.projectSections) await openProjectSections();
    if (view.projectSectionAction) restoreProjectSectionAction(view.projectSectionAction);
    if (view.projectDescription && !projectEls.editor.hidden) openProjectDescription();
    if (view.taskEditor) {
      const task = tasks.find(item => item.id === view.taskEditor);
      if (task) openTaskDetails(task);
      else if (view.taskEditor === "new") openNewTaskEditor(view.taskListId || activeListId, view.screen === "upcoming" ? "upcoming" : activeListId);
    }
    if (view.datePicker) openDatePicker();
    if (view.upcomingCalendar) openUpcomingCalendar();
    if (view.timeDialog && view.datePicker) openTimeDialog();
    if (view.attachDialog && view.projectId) openAttachDialog(view.attachSectionId || null,
      projectEls.taskList.querySelector(`[data-section-id="${view.attachSectionId || PROJECT_ROOT_SECTION_ID}"] .list-section-add`) || projectEls.editOpen);
    if (view.convertDialog && view.projectId) openProjectConvertDialog();
    if (view.createFromStepsDialog && view.projectId) openCreateFromStepsDialog(view.createFromStepsMode);
    if (view.detachDialog && view.taskEditor) openTaskDetachDialog();
    if (view.taskAttachDialog && view.taskEditor) els.taskAttachProject.click();
    if (view.completeDialog) requestProjectCompletion(Math.max(1, selectedProjectIds.size));
    if (view.deleteDialog) requestProjectDeletion(Math.max(1, selectedProjectIds.size));
    if (view.overdueDialog && view.projectId) openProjectOverdueDialog();
    if (view.listDeleteDialog) els.mainMenuDeleteSelected.click();
    if (view.search) showGlobalSearch({ mode: view.search });
  } finally {
    // The snapshot ignores closing animation frames, so the next user action can be recorded immediately.
    setTimeout(() => { mobileNavApplying = false; scheduleMobileNavigationRecord(); }, 0);
  }
}

function initializeMobileNavigation() {
  if (!mobileNavigationEnabled()) return;
  mobileNavSession = crypto.randomUUID();
  const initial = mobileNavigationState();
  mobileNavEntries = [initial];
  mobileNavIndex = 0;
  history.replaceState(mobileNavigationEntry(0, initial), "");
  new MutationObserver(scheduleMobileNavigationRecord).observe(document.body, {
    subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class"]
  });
}

window.addEventListener("popstate", event => {
  const returning = mobileNavReturning;
  mobileNavReturning = false;
  if (!mobileNavigationEnabled() || !mobileNavSession) return;
  const entry = event.state;
  if (entry?.dimsTasksNavigation !== mobileNavSession) return;
  const taskId = mobileNavigationState().taskEditor || mobileNavEntries[mobileNavIndex]?.taskEditor;
  const searchOrigin = entry.index < mobileNavIndex && !entry.view.taskEditor && !entry.view.search
    ? searchOriginForTask(taskId) : null;
  mobileNavIndex = entry.index;
  if (searchOrigin) {
    restoreMobileNavigation(searchOrigin).then(() => {
      if (openSearchDialogMode()) replaceMobileNavigation();
    });
  } else if (returning) {
    // The view was closed before the step back. Anything opened or closed since then stays as it is.
    scheduleMobileNavigationRecord();
  } else {
    restoreMobileNavigation(entry.view);
  }
});


