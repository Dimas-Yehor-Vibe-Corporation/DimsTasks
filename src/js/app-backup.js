function clearBackupSelection() {
  pendingBackup = null;
  els.backupFile.value = "";
  els.backupPreview.hidden = true;
  els.backupFileList.hidden = true;
  els.backupFileList.replaceChildren();
}

function openBackupDirectoryDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("dims-tasks-local-files", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("handles");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storedBackupDirectory(value) {
  const db = await openBackupDirectoryDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("handles", value === undefined ? "readonly" : "readwrite");
      const request = value === undefined
        ? transaction.objectStore("handles").get("backup-directory")
        : transaction.objectStore("handles").put(value, "backup-directory");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally { db.close(); }
}

function showBackupDirectory() {
  const supported = typeof window.showDirectoryPicker === "function";
  els.backupFolderChoose.hidden = !supported;
  els.backupLatest.closest("label").hidden = !supported;
  els.backupFolderName.hidden = !supported || !backupDirectoryHandle;
  if (backupDirectoryHandle) els.backupFolderName.textContent = `Папка: ${backupDirectoryHandle.name}`;
}

async function loadBackupDirectory() {
  if (typeof window.showDirectoryPicker !== "function") {
    showBackupDirectory();
    return;
  }
  try { backupDirectoryHandle = await storedBackupDirectory(); }
  catch (_error) { backupDirectoryHandle = null; }
  showBackupDirectory();
}

async function pickBackupDirectory(mode = "readwrite") {
  const options = { mode, id: "dimstasks-backups" };
  if (backupDirectoryHandle) options.startIn = backupDirectoryHandle;
  const handle = await window.showDirectoryPicker(options);
  backupDirectoryHandle = handle;
  showBackupDirectory();
  try { await storedBackupDirectory(handle); }
  catch (_error) { els.backupStatus.textContent = "Папку відкрито, але її не вдалося запам’ятати для наступного запуску."; }
  return handle;
}

async function writeBackupToDirectory(handle, fileName, blob) {
  const baseName = fileName.slice(0, -5);
  let selectedName = fileName;
  let suffix = 2;
  while (true) {
    try { await handle.getFileHandle(selectedName); }
    catch (error) {
      if (error.name === "NotFoundError") break;
      throw error;
    }
    selectedName = `${baseName} (${suffix++}).json`;
  }
  const file = await handle.getFileHandle(selectedName, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    try { await writable.abort(); } catch (_ignored) { /* Keep the original write error. */ }
    throw error;
  }
  return selectedName;
}

async function importFromBackupDirectory() {
  const diagnosticOp = diagnostics.start("backup.pick");
  if (backupBusy || backupImportPending) return;
  if (typeof window.showDirectoryPicker !== "function") {
    els.backupFile.click();
    return;
  }
  backupImportPending = true;
  let ownsBackupBusy = false;
  clearBackupSelection();
  els.backupStatus.textContent = "Відкриваємо папку бекапів… Перевірте діалог вибору папки браузера.";
  try {
    const handle = await pickBackupDirectory("read");
    if (backupBusy) {
      els.backupStatus.textContent = "Зачекайте завершення експорту та повторіть імпорт.";
      return;
    }
    backupBusy = true;
    ownsBackupBusy = true;
    els.backupStatus.textContent = "Пошук бекапів у папці…";
    const files = [];
    for await (const entry of handle.values()) {
      if (entry.kind !== "file" || !entry.name.toLowerCase().endsWith(".json")) continue;
      try { files.push({ file: await entry.getFile(), entry }); }
      catch (_error) { diagnostics.error(diagnosticOp, _error); /* A file may disappear while Syncthing updates the folder. */ }
    }
    if (!files.length) {
      els.backupStatus.textContent = "У вибраній папці немає JSON-файлів.";
      return;
    }
    if (els.backupLatest.checked) {
      let newest = null;
      for (const item of files) {
        try {
          const parsed = await readBackup(item.file);
          const time = parsed.exportedAt ? Date.parse(parsed.exportedAt) : item.file.lastModified;
          if (!newest || time > newest.time) newest = { ...item, time };
        } catch (_error) { diagnostics.error(diagnosticOp, _error); /* Ignore unrelated or damaged JSON files. */ }
      }
      if (!newest) {
        els.backupStatus.textContent = "У папці немає придатних бекапів DimsTasks.";
        return;
      }
      await chooseBackup(newest.file);
    } else {
      files.sort((a, b) => b.file.lastModified - a.file.lastModified || a.file.name.localeCompare(b.file.name));
      for (const item of files) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = item.file.name;
        button.addEventListener("click", () => chooseBackup(item.file));
        els.backupFileList.append(button);
      }
      els.backupFileList.hidden = false;
      els.backupStatus.textContent = "Оберіть файл із папки бекапів.";
    }
  } catch (error) { diagnostics.error(diagnosticOp, error);
    els.backupStatus.textContent = error.name === "AbortError" ? "Вибір папки скасовано." : error.message || "Не вдалося відкрити папку бекапів.";
  } finally { if (ownsBackupBusy) backupBusy = false; backupImportPending = false; }
}

function backupSummary(data) {
  const counts = backupCounts(data);
  return `${counts.tasks} завдань, ${counts.projects} проєктів, ${counts.lists} списків, ${counts.sections} секцій, ${counts.settings} налаштувань, записів у кошику — ${counts.trash}`;
}

async function chooseBackup(file) {
  const diagnosticOp = diagnostics.start("backup.validate");
  clearBackupSelection();
  if (!file) return;
  els.backupStatus.textContent = "Перевірка файлу…";
  try {
    const parsed = await readBackup(file);
    pendingBackup = parsed;
    diagnostics.capture("backup.validated", diagnosticOp, { count: parsed.data.tasks.length });
    const date = parsed.exportedAt ? new Date(parsed.exportedAt).toLocaleString("uk-UA") : "дата невідома";
    els.backupSummary.textContent = `${file.name}. Копія від ${date}. ${backupSummary(parsed.data)}. Формат ${parsed.formatVersion}.`;
    els.backupPreview.hidden = false;
    els.backupStatus.textContent = "Файл перевірено. Оберіть спосіб відновлення.";
  } catch (error) {
    diagnostics.capture("operation.rejected", diagnosticOp);
    diagnostics.error(diagnosticOp, error, "validation");
    els.backupStatus.textContent = error.message || "Не вдалося перевірити файл";
  }
}

async function applyBackup(mode) {
  const diagnosticOp = diagnostics.start("backup.import", { method: mode });
  if (!pendingBackup || backupBusy) return;
  backupBusy = true;
  els.backupStatus.textContent = "Відновлення даних…";
  try {
    let previous;
    let result = normalizeBackupTodayLayout(pendingBackup.data);
    let report = "Дані замінено";
    if (mode === "merge") {
      const merged = await diagnostics.bind(diagnosticOp, appDb.mergeAll)(result, (local, incoming) => mergeBackupData(completeBackupFields(local), incoming));
      previous = merged.previous;
      result = merged.data;
      report = `Дані злито: додано ${merged.changes.added}, оновлено ${merged.changes.updated}, збережено локальних ${merged.changes.kept}`;
    } else {
      result = preserveBackupNaming(result, await appDb.get("settings", BACKUP_NAMING_SETTINGS_ID));
      previous = await diagnostics.bind(diagnosticOp, appDb.replaceAll)(result);
    }
    clearPreparedBackupDownload();
    clearBackupSavedConfirmation();
    clearBackupSelection();
    selectedTaskIds = new Set();
    selectedListIds = new Set();
    selectedProjectIds = new Set();
    activeProjectId = null;
    await initializeApp();
    els.backupStatus.textContent = `${report}. ${backupSummary(result)}.`;
    toast(report, { duration: 3000, action: async () => {
      const undoOp = diagnostics.start("action.undo", { parent: diagnosticOp?.id });
      backupBusy = true;
      try {
        await diagnostics.bind(undoOp, appDb.replaceAll)(previous, placementInventory(result));
        clearPreparedBackupDownload();
        clearBackupSavedConfirmation();
        await initializeApp();
        els.backupStatus.textContent = "Імпорт відмінено. Попередні дані відновлено.";
        toast("Імпорт відмінено");
      } catch (error) { diagnostics.error(undoOp, error);
        els.backupStatus.textContent = error.message || "Не вдалося відмінити імпорт";
        toast("Не вдалося відмінити імпорт");
      } finally {
        backupBusy = false;
      }
    } });
  } catch (error) { diagnostics.error(diagnosticOp, error);
    els.backupStatus.textContent = error.message || "Не вдалося відновити дані";
  } finally {
    backupBusy = false;
  }
}

const backupSavedConfirmation = document.querySelector("#backup-confirm-saved");
let pendingBackupConfirmation = null;
function offerBackupSavedConfirmation() {
  pendingBackupConfirmation = Date.now();
  backupSavedConfirmation.hidden = false;
}
function clearBackupSavedConfirmation() {
  pendingBackupConfirmation = null;
  backupSavedConfirmation.hidden = true;
}
document.querySelector("#backup-saved-yes").addEventListener("click", async () => {
  if (pendingBackupConfirmation === null) return;
  const time = pendingBackupConfirmation;
  clearBackupSavedConfirmation();
  await markAttentionBackupSaved(time);
});
document.querySelector("#backup-saved-no").addEventListener("click", clearBackupSavedConfirmation);

els.backupExport.addEventListener("click", async () => {
  const diagnosticOp = diagnostics.start("backup.export");
  if (backupBusy) return;
  clearBackupSavedConfirmation();
  const useFolder = !!backupDirectoryHandle && typeof window.showDirectoryPicker === "function";
  if (!useFolder && els.backupDownloadLink.href) {
    els.backupDownloadLink.click();
    clearPreparedBackupDownload();
    els.backupStatus.textContent = "Завантаження бекапу повторено.";
    offerBackupSavedConfirmation();
    return;
  }
  backupBusy = true;
  els.backupStatus.textContent = "Підготовка копії…";
  try {
    const exportDirectory = useFolder ? await pickBackupDirectory("readwrite") : null;
    const prefix = normalizeBackupPrefix(els.backupPrefix.value);
    els.backupPrefix.value = prefix;
    const version = backupNextVersion;
    let counts;
    let savedName;
    if (useFolder) {
      clearPreparedBackupDownload();
      const prepared = await prepareBackup({ prefix, version });
      savedName = await writeBackupToDirectory(exportDirectory, prepared.fileName, prepared.blob);
      counts = prepared.counts;
      clearBackupSavedConfirmation();
      await markAttentionBackupSaved();
    } else {
      counts = await downloadBackup(els.backupDownloadLink, { prefix, version });
      offerBackupSavedConfirmation();
    }
    diagnostics.capture("backup.prepared", diagnosticOp, { count: counts.tasks });
    backupNextVersion = version + 1;
    try { await diagnostics.bind(diagnosticOp, settingsDb.setBackupNaming)(prefix, backupNextVersion); } catch (_error) { diagnostics.error(diagnosticOp, _error);
      // The file is ready; keep the next number for this session.
    }
    els.backupStatus.textContent = useFolder
      ? `Бекап ${savedName} збережено в папці ${backupDirectoryHandle.name}: ${counts.tasks} завдань, ${counts.projects} проєктів, ${counts.lists} списків.`
      : `Бекап підготовлено: ${counts.tasks} завдань, ${counts.projects} проєктів, ${counts.lists} списків. Якщо завантаження не почалося, натисніть «Експорт бекапу» ще раз.`;
  } catch (error) { diagnostics.error(diagnosticOp, error);
    els.backupStatus.textContent = error.name === "NotAllowedError"
      ? "Не вдалося записати бекап у папку. Перевірте дозвіл Chrome або виберіть папку ще раз."
      : error.message || "Не вдалося створити копію";
  } finally { backupBusy = false; }
});
els.backupImportOpen.addEventListener("click", importFromBackupDirectory);
els.backupFolderChoose.addEventListener("click", async () => {
  if (backupBusy || backupImportPending) return;
  els.backupStatus.textContent = "Відкриваємо вибір папки… Перевірте діалог браузера.";
  try {
    await pickBackupDirectory();
    clearBackupSelection();
    els.backupStatus.textContent = "Папку бекапів вибрано.";
  } catch (error) {
    els.backupStatus.textContent = error.name === "AbortError" ? "Вибір папки скасовано." : error.message || "Не вдалося вибрати папку.";
  }
});
els.backupPrefix.addEventListener("input", clearPreparedBackupDownload);
els.backupFile.addEventListener("change", () => chooseBackup(els.backupFile.files[0]));
els.backupMerge.addEventListener("click", () => applyBackup("merge"));
els.backupReplace.addEventListener("click", () => applyBackup("replace"));
els.backupCancel.addEventListener("click", () => { diagnostics.capture("operation.cancelled", diagnostics.start("backup.import")); clearBackupSelection(); els.backupStatus.textContent = "Імпорт скасовано"; });
function clearPreparedBackupDownload() {
  if (!els.backupDownloadLink?.href) return;
  const url = els.backupDownloadLink.href;
  els.backupDownloadLink.removeAttribute("href");
  els.backupDownloadLink.removeAttribute("download");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
