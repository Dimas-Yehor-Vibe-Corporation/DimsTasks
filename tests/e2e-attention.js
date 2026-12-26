const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");
const browserName = process.argv[2] || "chromium";
const fixed = value => new Date(`${value}T12:00:00`);
const ready = page => page.waitForFunction(() => document.documentElement.dataset.appearanceReady !== undefined && attentionReady);
const reload = async page => { await page.reload({ waitUntil: "networkidle" }); await ready(page); };
const state = page => page.evaluate(() => appDb.get("settings", ATTENTION_SETTINGS_ID));
const today = async page => { await page.click("#nav-today"); await page.waitForFunction(() => activeListId === TODAY_LIST_ID); };
const settings = async page => { await page.click("#main-menu-open"); await page.click("#settings-open"); await page.locator("#settings-screen.is-open").waitFor(); };
const menu = async page => { await page.click("#main-menu-open"); await page.locator("#main-menu.is-open").waitFor(); };
const projectCard = (page, id) => page.locator(`#today-attention-list li[data-attention-id="${id}"]`);

const scenarios = {
  "Project reminders are actionable, resolve and recur only after a snooze interval": async page => {
    await page.evaluate(async () => {
      await projectDb.put(createProject({ id: "empty", title: "Empty project" }));
      await projectDb.put(createProject({ id: "snooze", title: "Snoozed project" }));
      await projectDb.put(createProject({ id: "with-step", title: "With a step" }));
      await projectDb.put(createProject({ id: "completed", title: "Completed", status: "completed" }));
      await taskDb.put(createTask({ id: "step", title: "Step", projectId: "with-step" }));
      await taskDb.put(createTask({ id: "regular-reminder", title: "Normal reminder", reminder: createReminder({ kind: "at", at: "2026-09-01T15:00" }) }));
    });
    await reload(page);
    await today(page);
    assert.equal(await page.locator("#today-attention-list li").count(), 2);
    await projectCard(page, "empty").locator('[data-attention-action="open"]').click();
    await page.locator("#project-screen").waitFor();
    assert.equal(await page.evaluate(() => activeProjectId), "empty");
    await page.addProjectStep("New next step");
    await page.click("#project-back");
    await today(page);
    await projectCard(page, "empty").waitFor({ state: "detached" });
    await projectCard(page, "snooze").locator('[data-attention-action="review"]').click();
    await page.locator("#today-attention").waitFor({ state: "hidden" });
    assert.equal((await state(page)).suppressed[0].id, "snooze");
    await reload(page);
    await today(page);
    assert.equal(await page.isVisible("#today-attention"), false);
    assert.equal(await page.evaluate(() => tasks.find(task => task.id === "regular-reminder").reminder.at), "2026-09-01T15:00");
    await page.context().clock.setFixedTime(fixed("2026-09-01"));
    await reload(page);
    await today(page);
    await projectCard(page, "snooze").waitFor();
    assert.equal(await projectCard(page, "empty").count(), 0);
    await settings(page);
    await page.uncheck("#attention-projects-enabled");
    await waitInPage(page, () => appDb.get("settings", ATTENTION_SETTINGS_ID).then(record => !record.preferences.projects.enabled));
    await page.click("#settings-close");
    await page.locator("#settings-screen").waitFor({ state: "hidden" });
    await page.evaluate(() => closeMainMenu({ fromHistory: true }));
    await page.locator("#today-attention").waitFor({ state: "hidden" });
  },

  "Individually postponed project reminders can be resumed from settings": async page => {
    await page.evaluate(async () => {
      await projectDb.put(createProject({ id: "first", title: "First project" }));
      await projectDb.put(createProject({ id: "second", title: "Second project" }));
    });
    await reload(page);
    await today(page);
    for (const id of ["first", "second"]) {
      await projectCard(page, id).locator('[data-attention-action="review"]').click();
      await projectCard(page, id).waitFor({ state: "detached" });
    }
    await reload(page);
    await settings(page);
    const resume = id => page.locator(`#attention-settings [data-attention-action="resume"][data-attention-id="${id}"]`);
    await resume("first").waitFor();
    await resume("second").waitFor();
    await resume("first").click();
    await resume("first").waitFor({ state: "detached" });
    assert.equal(await resume("second").isVisible(), true);
    assert.deepEqual((await state(page)).suppressed.map(item => item.id), ["second"]);
    await reload(page);
    await today(page);
    await projectCard(page, "first").waitFor();
    assert.equal(await projectCard(page, "second").count(), 0);
    await settings(page);
    await resume("second").click();
    await resume("second").waitFor({ state: "detached" });
    await reload(page);
    await today(page);
    await projectCard(page, "first").waitFor();
    await projectCard(page, "second").waitFor();
  },

  "Leaving an unchanged stale task restores its review tab": async page => {
    await page.evaluate(async () => {
      await listDb.put(createList({ id: "archive", title: "Archive", isListArchived: true }));
      await taskDb.putMany([
        createTask({ id: "active", title: "Active task", createdAt: "2025-01-01T00:00:00.000Z" }),
        createTask({ id: "archived", title: "Archived task", listId: "archive", createdAt: "2025-01-01T00:00:00.000Z" })
      ]);
    });
    await reload(page);
    await menu(page);
    await page.click("#main-menu-stale-review");
    for (const [tab, title] of [["active", "Active task"], ["archived", "Archived task"]]) {
      await page.click(`#stale-${tab}-tab`);
      for (const back of ["button", "history"]) {
        await page.locator(`[data-stale-id="${tab}"] .stale-task-open`).click();
        await page.locator("#task-editor").waitFor();
        await page.waitForFunction(id => history.state?.view?.taskEditor === id, tab);
        if (back === "button") await page.click("#task-editor-back");
        else await page.goBack();
        await page.locator("#task-editor").waitFor({ state: "hidden" });
        await page.locator("#stale-review-screen").waitFor();
        assert.equal(await page.getAttribute(`#stale-${tab}-tab`, "aria-selected"), "true");
        assert.deepEqual(await page.locator("#stale-review-list strong").allTextContents(), [title]);
        const current = await page.evaluate(async id => (await taskDb.all()).find(task => task.id === id), tab);
        assert.equal(current.lastEditedAt, null);
      }
    }
    await reload(page);
    await menu(page);
    assert.equal(await page.textContent("[data-stale-count]"), "2");
  },

  "Stale review sorts eligible tasks, selects the current tab, persists review and independent settings": async page => {
    await page.evaluate(async () => {
      await listDb.put(createList({ id: "archive", title: "Archive", isListArchived: true }));
      await projectDb.put(createProject({ id: "linked", title: "Project" }));
      const old = "2025-01-01T00:00:00.000Z";
      const middle = "2026-01-01T00:00:00.000Z";
      await taskDb.putMany([
        createTask({ id: "a", title: "Oldest", createdAt: old }),
        createTask({ id: "b", title: "Second", createdAt: middle }),
        createTask({ id: "archive-a", title: "Archived", listId: "archive", createdAt: old }),
        createTask({ id: "future", title: "Future deadline", createdAt: old, dueDate: "2026-09-20" }),
        createTask({ id: "edited", title: "Edited recently", createdAt: old, lastEditedAt: new Date().toISOString() }),
        createTask({ id: "completed", title: "Completed", status: "completed", createdAt: old }),
        createTask({ id: "next", title: "Next step", projectId: "linked", projectPosition: 0 }),
        createTask({ id: "hidden", title: "Hidden step", projectId: "linked", projectPosition: 1, createdAt: old })
      ]);
    });
    await reload(page);
    await today(page);
    assert.equal(await page.isVisible("#today-attention"), false);
    await menu(page);
    assert.equal(await page.textContent("[data-stale-count]"), "3");
    await page.click("#main-menu-stale-review");
    await page.locator("#stale-review-screen").waitFor();
    assert.deepEqual(await page.locator("#stale-review-list strong").allTextContents(), ["Oldest", "Second"]);
    await page.click("#stale-select-all");
    assert.equal(await page.locator("#stale-review-list input:checked").count(), 2);
    await page.click("#stale-archived-tab");
    assert.equal(await page.locator("#stale-review-list input:checked").count(), 0);
    assert.deepEqual(await page.locator("#stale-review-list strong").allTextContents(), ["Archived"]);
    await page.click("#stale-select-all");
    assert.equal(await page.locator("#stale-review-list input:checked").count(), 1);
    await page.click("#stale-review-selected");
    await waitInPage(page, () => appDb.get("settings", ATTENTION_SETTINGS_ID).then(record => record.suppressed.some(item => item.id === "archive-a")));
    await page.click("#stale-active-tab");
    assert.equal(await page.locator("#stale-review-list input:checked").count(), 2);
    await page.locator('[data-stale-id="a"] .stale-task-open').click();
    await page.locator("#task-editor").waitFor();
    assert.equal(await page.evaluate(() => els.editor.dataset.taskId), "a");
    await page.evaluate(() => saveAndLeaveTaskEditor());
    await page.locator("#stale-review-screen").waitFor();
    await page.click("#stale-review-back");
    await page.locator("#stale-review-screen").waitFor({ state: "hidden" });
    await page.click("#settings-open");
    await page.locator("#settings-screen.is-open").waitFor();
    await page.fill("#attention-active-age", "45");
    await page.locator("#attention-active-age").blur();
    await page.fill("#attention-active-repeat", "5");
    await page.locator("#attention-active-repeat").blur();
    await page.fill("#attention-archived-age", "7");
    await page.locator("#attention-archived-age").blur();
    await page.fill("#attention-archived-repeat", "2");
    await page.locator("#attention-archived-repeat").blur();
    await page.uncheck("#attention-active-enabled");
    await waitInPage(page, () => appDb.get("settings", ATTENTION_SETTINGS_ID).then(record => !record.preferences.active.enabled && record.preferences.archived.repeat === 2));
    await reload(page);
    await settings(page);
    assert.equal(await page.inputValue("#attention-active-age"), "45");
    assert.equal(await page.inputValue("#attention-active-repeat"), "5");
    assert.equal(await page.inputValue("#attention-archived-age"), "7");
    assert.equal(await page.inputValue("#attention-archived-repeat"), "2");
    assert.equal(await page.isChecked("#attention-active-enabled"), false);
    assert.equal(await page.isChecked("#attention-archived-enabled"), true);
    await page.check("#attention-active-enabled");
    await page.click('[data-attention-action="snooze"][data-attention-type="active"]');
    await waitInPage(page, () => appDb.get("settings", ATTENTION_SETTINGS_ID).then(record => record.suppressed.some(item => item.type === "active" && item.id === null && item.snoozedUntil)));
    await page.click('[data-attention-action="resume"][data-attention-type="active"]');
    await waitInPage(page, () => appDb.get("settings", ATTENTION_SETTINGS_ID).then(record => !record.suppressed.some(item => item.type === "active" && item.id === null)));
  },

  "Backup reminder survives canceled and failed exports and clears only on successful save": async page => {
    await page.evaluate(() => changeAttention(record => ({ ...record, createdAt: "2026-08-20T00:00:00.000Z" })));
    await today(page);
    await page.locator('#today-attention li[data-attention-type="backup"]').waitFor();
    await page.locator('#today-attention [data-attention-action="open"]').click();
    await page.locator("#settings-screen.is-open").waitFor();
    // A browser download can be canceled after a link click. The new confirmation is explicit.
    await page.click("#backup-export");
    await page.locator("#backup-confirm-saved").waitFor();
    await page.click("#backup-saved-no");
    assert.equal((await state(page)).lastBackupAt, null);
    await page.evaluate(() => {
      backupDirectoryHandle = { name: "Test folder" };
      window.showDirectoryPicker = async () => { throw new DOMException("Canceled", "AbortError"); };
    });
    await page.click("#backup-export");
    await page.waitForFunction(() => !backupBusy);
    assert.equal((await state(page)).lastBackupAt, null);
    await page.evaluate(() => {
      window.showDirectoryPicker = async () => ({ name: "Test folder", getFileHandle: async (_name, options) => {
        if (!options) throw new DOMException("Missing", "NotFoundError");
        return { createWritable: async () => ({ write: async () => { throw new Error("Write failed"); }, close: async () => {}, abort: async () => {} }) };
      } });
    });
    await page.click("#backup-export");
    await page.waitForFunction(() => !backupBusy && els.backupStatus.textContent.includes("Write failed"));
    assert.equal((await state(page)).lastBackupAt, null);
    await page.evaluate(() => { backupDirectoryHandle = null; clearPreparedBackupDownload(); });
    await page.click("#backup-export");
    await page.locator("#backup-confirm-saved").waitFor();
    await page.click("#backup-saved-yes");
    await waitInPage(page, () => appDb.get("settings", ATTENTION_SETTINGS_ID).then(record => record.lastBackupAt !== null));
    await reload(page);
    await today(page);
    assert.equal(await page.isVisible("#today-attention"), false);
    await page.context().clock.setFixedTime(fixed("2026-09-03"));
    await reload(page);
    await today(page);
    await page.locator('#today-attention li[data-attention-type="backup"]').waitFor();
    await page.locator('#today-attention [data-attention-action="open"]').click();
    await page.locator("#settings-screen.is-open").waitFor();
    await page.evaluate(() => {
      backupDirectoryHandle = { name: "Test folder" };
      window.showDirectoryPicker = async () => ({ name: "Test folder", getFileHandle: async (_name, options) => {
        if (!options) throw new DOMException("Missing", "NotFoundError");
        return { createWritable: async () => ({ write: async () => {}, close: async () => {}, abort: async () => {} }) };
      } });
    });
    await page.click("#backup-export");
    await waitInPage(page, () => appDb.get("settings", ATTENTION_SETTINGS_ID).then(record => record.lastBackupAt === new Date().toISOString()));
    assert.equal(await page.isVisible("#backup-confirm-saved"), false);
  },

  "Automatic changes preserve the stale clock and a manual edit resolves it": async page => {
    await page.evaluate(async () => {
      await listDb.put(createList({ id: "work", title: "Work" }));
      await taskDb.put(createTask({ id: "old", title: "Old", listId: "work", createdAt: "2025-01-01T00:00:00.000Z", dueDate: "2026-08-01" }));
      await settingsDb.setReturnOverdueToInbox(true);
    });
    await reload(page);
    const stored = () => page.evaluate(async () => (await taskDb.all()).find(task => task.id === "old"));
    assert.equal((await stored()).listId, "system-list-inbox");
    assert.equal((await stored()).lastEditedAt, null);
    await menu(page);
    assert.equal(await page.textContent("[data-stale-count]"), "1");
    await page.click("#main-menu-stale-review");
    await page.locator('[data-stale-id="old"]').waitFor();
    await page.locator('[data-stale-id="old"] .stale-task-open').click();
    await page.locator("#task-editor").waitFor();
    await page.evaluate(() => { els.input.value = "Updated"; els.input.dispatchEvent(new Event("input", { bubbles: true })); });
    await page.evaluate(() => saveAndLeaveTaskEditor());
    await page.locator("#stale-review-screen").waitFor();
    await page.locator("#stale-review-empty").waitFor();
    assert.equal((await stored()).lastEditedAt, await page.evaluate(() => new Date().toISOString()));
  }
};

(async () => {
  for (const [name, run] of Object.entries(scenarios)) {
    const { browser, page, errors } = await openTestApp({ browserName, fixedTime: fixed("2026-08-31") });
    try {
      await ready(page);
      await run(page);
      assert.deepEqual(errors, []);
      console.log(`ok    ${name}`);
    } catch (error) {
      console.error(`FAIL  ${name}`, error, errors);
      process.exitCode = 1;
    } finally { await browser.close(); }
  }
})();
