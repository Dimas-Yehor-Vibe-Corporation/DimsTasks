let tasks = [];
let lists = [];
let sections = [];
const selectedListSectionIds = new Set();
let activeListId = INBOX_LIST_ID;
let todayDefaultListId = INBOX_LIST_ID;
let returnOverdueToInbox = false;
let projectPreview = false;
let showCompletedProjects = false;
let inboxContinuousAdd = false;
let taskDescriptionExpanded = true;
let searchActiveListsFirst = true;
let showEarliestGroupTime = true;
let todayTaskCreationMode = "sun";
let startScreen = "inbox";
let manualTheme = "light";
let useSystemTheme = true;
const systemThemeQuery = matchMedia("(prefers-color-scheme: dark)");
let selectedTaskIds = new Set();
let selectedTodayGroupIds = new Set();
let selectedListIds = new Set();
const allListsSearch = document.querySelector("#all-lists-search");
const listSectionVisibility = { mainMenu: false, allLists: false };
for (const key of Object.keys(listSectionVisibility)) {
  try { listSectionVisibility[key] = localStorage.getItem(`dimsTasks.listSections.${key}`) === "true"; } catch {}
}
function menuSectionsExpanded() {
  return listSectionVisibility[isAllLists() ? "allLists" : "mainMenu"];
}
function toggleMenuSections() {
  const key = isAllLists() ? "allLists" : "mainMenu";
  listSectionVisibility[key] = !listSectionVisibility[key];
  try { localStorage.setItem(`dimsTasks.listSections.${key}`, String(listSectionVisibility[key])); } catch {}
  renderListMenu();
}
const activeListVisibility = { mainMenu: true, allLists: true };
for (const key of Object.keys(activeListVisibility)) {
  try { activeListVisibility[key] = localStorage.getItem(`dimsTasks.activeLists.${key}`) !== "false"; } catch {}
}
function activeMenuListsExpanded() {
  return allListsFiltered() || activeListVisibility[isAllLists() ? "allLists" : "mainMenu"];
}
function rememberActiveMenuLists(expanded) {
  const key = isAllLists() ? "allLists" : "mainMenu";
  activeListVisibility[key] = expanded;
  try { localStorage.setItem(`dimsTasks.activeLists.${key}`, String(expanded)); } catch {}
}
const allListsArchive = { expanded: false, preference: "allListsArchiveExpanded", onToggle: updateArchiveListSelection };
const allListsSearchArchive = { expanded: true, onToggle: updateArchiveListSelection };
let allListsScroll = 0;
function isAllLists() { return els.mainMenu.classList.contains("all-lists"); }
function allListsFiltered() { return isAllLists() && Boolean(allListsSearch.value.trim()); }
const mainMenuArchive = { expanded: false, preference: "mainMenuArchiveExpanded", onToggle: updateArchiveListSelection };
const desktopArchive = { expanded: false, onToggle: updateArchiveListSelection };
const listPickerArchive = { expanded: false, preference: "listPickerArchiveExpanded" };
let completionAudioContext;
let editingSelectedTaskDates = false;
let editingProjectDate = false;
let currentLocalDate = localDateValue();
let todayLayout = null;
let dayChangePending = false;
let currentLocalMinute = localTimeValue();
let overdueProcessing;
let dateChangeTimer;
let listEditorOpenFrame;
let pendingBackup = null;
let backupBusy = false;
let backupImportPending = false;
let backupNextVersion = 1;
let backupDirectoryHandle = null;
let completedWeekOffset = 0;
let completedDetailId = null;
let skipCompletedPopstate = false;
let pendingTaskRestore = null;

