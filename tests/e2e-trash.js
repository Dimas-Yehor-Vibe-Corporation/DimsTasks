const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp({ initScript: () => {
    if (sessionStorage.trashMigrationSeeded) return;
    sessionStorage.trashMigrationSeeded = "true";
    const open = indexedDB.open("dims-tasks-db", 3);
    open.onupgradeneeded = () => {
      const db = open.result;
      const stamp = "2026-01-01T00:00:00.000Z";
      const base = { createdAt: stamp, updatedAt: stamp, entityVersion: 1, customFields: {} };
      for (const name of ["lists", "sections", "projects", "tasks", "settings"]) db.createObjectStore(name, { keyPath: "id" });
      const taskStore = open.transaction.objectStore("tasks");
      for (const [name, key] of [
        ["by-list", "listId"], ["by-section", "sectionId"], ["by-project", "projectId"],
        ["by-status", "status"], ["by-due-date", "dueDate"], ["by-list-status", ["listId", "status"]],
        ["by-project-position", ["projectId", "projectPosition"]]
      ]) taskStore.createIndex(name, key);
      open.transaction.objectStore("lists").add({ ...base, id: "system-list-inbox", title: "Нові", description: "",
        kind: "inbox", position: 0 });
      taskStore.add({ ...base, id: "legacy-task", listId: "system-list-inbox", sectionId: null, projectId: null,
        title: "Завдання зі старої бази", description: "Збережений опис", status: "active", dueDate: null, dueTime: null,
        completedAt: null, position: 0, todayPosition: null, projectPosition: null, returnedToInboxAt: null });
    };
    open.onsuccess = () => open.result.close();
  } });
  page.setDefaultTimeout(8000);
  const waitReady = () => page.waitForFunction(() => Boolean(history.state?.dimsTasksNavigation));
  const byTitle = title => page.locator("#trash-list button").filter({ has: page.getByText(title, { exact: true }) });
  const waitTask = (id, present = true) => waitInPage(page, async ([id, present]) =>
    Boolean(await appDb.get("tasks", id)) === present, [id, present]);
  const settings = async () => {
    if (!await page.locator("#settings-screen").isVisible()) {
      if (!await page.locator("#main-menu").isVisible()) await page.click("#main-menu-open");
      await page.click("#settings-open");
    }
  };
  const openTrash = async () => {
    await settings();
    await page.click("#trash-open");
    await page.locator("#trash-screen").waitFor();
  };
  const leaveTrash = async () => {
    if (await page.locator("#trash-detail").isVisible()) await page.click("#trash-back");
    await page.click("#trash-back");
    await page.locator("#trash-screen").waitFor({ state: "hidden" });
  };
  const chooseDays = async days => {
    await page.click("#trash-retention-open");
    await page.check(`#trash-retention-form input[value="${days}"]`);
    await page.click("#trash-retention-form button[type=submit]");
  };
  const deleteProject = async (title, keep, cancel = false) => {
    await page.click("#nav-projects");
    await page.locator("#active-projects .project-card").filter({ hasText: title }).click();
    await page.click("#project-edit-open");
    await page.click("#project-actions-trigger");
    await page.click("#project-delete");
    await page.locator("#project-delete-dialog").waitFor();
    if (cancel) {
      await page.click("#project-delete-no");
      await page.locator("#project-delete-dialog").waitFor({ state: "hidden" });
      await page.click("#project-actions-trigger");
      await page.click("#project-delete");
    }
    if (!keep) await page.uncheck("#project-delete-keep-tasks");
    await page.click("#project-delete-yes");
    await page.locator("#active-projects .project-card").filter({ hasText: title }).waitFor({ state: "detached" });
  };
  const importBackup = async (name, payload) => {
    await page.locator("#backup-file").setInputFiles({ name, mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(payload)) });
    await page.locator("#backup-replace").waitFor();
    await page.click("#backup-replace");
    await page.waitForFunction(() => document.querySelector("#backup-status").textContent.startsWith("Дані замінено"));
  };

  try {
    await waitReady();
    assert.equal(await page.evaluate(async () => {
      const db = await openDatabase();
      try { return db.version; } finally { db.close(); }
    }), 4);
    await waitTask("legacy-task");
    assert.equal(await page.evaluate(async () => (await appDb.get("tasks", "legacy-task")).description), "Збережений опис");
    assert.equal(await page.evaluate(async () => (await appDb.all("trash")).length), 0);

    await page.click("#nav-inbox");
    const card = page.locator('.swipe-row[data-id="legacy-task"] .task-open');
    const removeTask = async () => {
      await card.click();
      await page.click("#task-actions-trigger");
      await page.click("#task-delete");
      await waitTask("legacy-task", false);
    };
    await removeTask();
    await page.click("#toast-action");
    await waitTask("legacy-task");
    await removeTask();
    await page.reload({ waitUntil: "networkidle" });
    await waitReady();
    await openTrash();
    await byTitle("Завдання зі старої бази").click();
    assert.match(await page.locator("#trash-detail-summary").innerText(), /Завдання · Нові/);
    await page.click("#trash-restore");
    await waitTask("legacy-task");
    await page.locator("#trash-empty").waitFor();
    await leaveTrash();

    await page.evaluate(async () => {
      const list = createList({ id: "old-list", title: "Робота" });
      const section = createSection({ id: "old-section", listId: list.id, title: "Підготовка" });
      const project = createProject({ id: "bundle", title: "Проєкт із кроками", defaultListId: list.id,
        defaultListSectionId: section.id, projectSections: [{ id: "phase", title: "Етап", collapsed: false }] });
      const detach = createProject({ id: "detach", title: "Проєкт окремо" });
      await listDb.put(list);
      await sectionDb.put(section);
      await projectDb.putMany([project, detach]);
      await taskDb.putMany([
        createTask({ id: "step", title: "Вкладений крок", projectId: project.id, projectSectionId: "phase",
          listId: list.id, sectionId: section.id, dueDate: localDateValue(), status: "completed", completedAt: nowIso() }),
        createTask({ id: "prior", title: "Раніше видалений крок", projectId: project.id, projectSectionId: "phase" }),
        createTask({ id: "detached", title: "Збережений крок", projectId: detach.id })
      ]);
      await taskDb.delete("prior");
      await loadLists();
      sections = await sectionDb.all();
      await loadProjects();
      await refresh();
    });
    await page.click("#settings-close");
    await deleteProject("Проєкт із кроками", false, true);
    await deleteProject("Проєкт окремо", true);
    await waitTask("step", false);
    assert.equal(await page.evaluate(async () => (await appDb.get("tasks", "detached")).projectId), null);
    await page.evaluate(async () => {
      await appDb.delete("sections", "old-section");
      await appDb.delete("lists", "old-list");
    });
    await openTrash();
    assert.match(await byTitle("Проєкт із кроками").innerText(), /Кількість кроків — 1/);
    await byTitle("Раніше видалений крок").click();
    await page.locator("#trash-parent").waitFor();
    await page.click("#trash-parent");
    await page.click("#trash-restore");
    await waitTask("step");
    const restored = await page.evaluate(() => appDb.get("tasks", "step"));
    assert.equal(restored.listId, "system-list-inbox");
    assert.equal(restored.sectionId, null);
    assert.equal(restored.projectSectionId, "phase");
    assert.equal(restored.status, "completed");
    await byTitle("Проєкт окремо").click();
    await page.click("#trash-restore");
    await byTitle("Раніше видалений крок").click();
    await page.click("#trash-restore");
    await waitTask("prior");
    assert.equal(await page.evaluate(async () => (await appDb.get("tasks", "detached")).projectId), null);
    await page.locator("#trash-empty").waitFor();

    const ageEntries = age => page.evaluate(async age => {
      for (const entry of await appDb.all("trash")) {
        const stamp = new Date(Date.now() - age * 86400000).toISOString();
        await appDb.put("trash", { ...entry, createdAt: stamp, updatedAt: stamp });
      }
      await inspectTrash();
    }, age);
    await page.evaluate(async () => {
      await taskDb.deleteMany(["legacy-task", "detached"]);
      await inspectTrash();
    });
    await ageEntries(3);
    await chooseDays(2);
    await page.locator("#trash-confirm").waitFor();
    assert.match(await page.locator("#trash-confirm-copy").innerText(), /2/);
    await page.click('#trash-confirm button[value="cancel"]');
    assert.equal(await page.evaluate(async () => (await appDb.all("trash")).length), 2);
    await page.click("#trash-retention-form button[type=submit]");
    await page.click("#trash-confirm-yes");
    await page.locator("#trash-empty").waitFor();
    assert.equal(await page.locator("#trash-days").innerText(), "2 дні");

    await page.evaluate(async () => {
      await taskDb.deleteMany(["prior", "step"]);
      await inspectTrash();
    });
    await byTitle("Вкладений крок").click();
    await page.click("#trash-remove");
    await page.click('#trash-confirm button[value="cancel"]');
    await page.click("#trash-remove");
    await page.click("#trash-confirm-yes");
    await page.locator("#trash-overview").waitFor();
    assert.equal(await page.evaluate(async () => (await appDb.all("trash")).length), 1);

    const backup = await page.evaluate(async () => JSON.parse(await (await prepareBackup()).blob.text()));
    assert.equal(backup.formatVersion, 38);
    assert.equal(backup.data.trash.length, 1);
    await page.click("#trash-menu-trigger");
    await page.click("#trash-clear");
    await page.locator("#trash-confirm").waitFor();
    assert.match(await page.locator("#trash-confirm-copy").innerText(), /вкладені кроки/);
    await page.click("#trash-confirm-yes");
    await page.locator("#trash-empty").waitFor();
    await leaveTrash();

    const legacy = structuredClone(backup);
    legacy.formatVersion = 33;
    delete legacy.data.trash;
    legacy.data.settings = legacy.data.settings.filter(record => record.id !== "trash-retention");
    await importBackup("old.json", legacy);
    await openTrash();
    await page.locator("#trash-empty").waitFor();
    assert.equal(await page.locator("#trash-days").innerText(), "7 днів");
    await leaveTrash();
    const expired = new Date(Date.now() - 4 * 86400000).toISOString();
    backup.data.trash.push({ ...backup.data.trash[0], id: "expired", createdAt: expired, updatedAt: expired });
    await importBackup("new.json", backup);
    await openTrash();
    await byTitle("Раніше видалений крок").waitFor();
    assert.equal(await page.evaluate(async () => (await appDb.all("trash")).length), 1);
    assert.equal(await page.evaluate(async () => (await appDb.all("trash"))[0].createdAt), backup.data.trash[0].createdAt);

    await page.evaluate(async () => {
      const [entry] = await appDb.all("trash");
      const stamp = new Date(Date.now() - 3 * 86400000).toISOString();
      await appDb.put("trash", { ...entry, createdAt: stamp, updatedAt: stamp });
      try { await trashDb.restore([entry.id]); }
      catch (error) { if (error.message !== "Запису вже немає в кошику") throw error; }
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.locator("#trash-empty").waitFor();
    await waitTask("prior", false);
    assert.deepEqual(errors, []);
    console.log("Trash browser scenario passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
