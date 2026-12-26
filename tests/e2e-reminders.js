// Reminders end to end: node tests/e2e-reminders.js (needs dist from scripts/build.py).
const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

const at = value => new Date(`${value}:00`);
const browserName = process.argv[2] || "chromium";
const shots = process.env.DIMSTASKS_SHOTS;

async function app(time) {
  const session = await openTestApp({ fixedTime: at(time), browserName });
  const { page } = session;
  await page.waitForFunction(() => document.documentElement.dataset.appearanceReady !== undefined);
  session.shot = async name => {
    if (!shots) return;
    await page.waitForTimeout(350);
    await page.screenshot({ path: `${shots}/${name}.png` });
  };
  session.setTime = async value => {
    await page.context().clock.setFixedTime(at(value));
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  };
  session.seed = records => page.evaluate(async records => {
    for (const { reminder, ...fields } of records) {
      await taskDb.put(createTask({ ...fields, reminder: reminder && createReminder(reminder) }));
    }
    await refresh();
  }, records);
  session.stored = title => page.evaluate(async title => (await taskDb.all()).find(task => task.title === title) || null, title);
  session.showToday = () => page.evaluate(() => openList(TODAY_LIST_ID));
  session.dueTitle = title => page.locator("#reminder-due-card .task-text", { hasText: title }).waitFor();
  session.noDue = () => page.locator("#reminder-due-dialog").waitFor({ state: "hidden" });
  session.settled = () => page.waitForFunction(() => !reminderQueueBusy);
  session.openTask = async title => {
    await page.evaluate(title => openTaskDetails(tasks.find(task => task.title === title)), title);
    await page.locator("#task-reminder-row").waitFor();
  };
  session.leaveEditor = async () => {
    await page.evaluate(() => saveAndLeaveTaskEditor());
    await page.locator("#task-editor").waitFor({ state: "hidden" });
  };
  session.pickTime = async (selector, time) => {
    await page.click(selector);
    await page.fill("#time-display-hour", time.slice(0, 2));
    await page.fill("#time-display-minute", time.slice(3));
    await page.click("#time-dialog-save");
    await page.locator("#time-dialog-backdrop").waitFor({ state: "hidden" });
  };
  session.setReminder = async (date, time) => {
    await page.fill("#reminder-date", date);
    await session.pickTime("#reminder-time", time);
    await page.click("#reminder-form [type=submit]");
  };
  session.label = pattern => page.locator("#task-reminder-label", { hasText: pattern }).waitFor();
  session.reload = async () => {
    // Closing a dialog steps back in history. A reload during that step is aborted.
    await page.waitForFunction(() => !history.state?.view?.reminderDialog);
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.appearanceReady !== undefined);
  };
  return session;
}

const scenarios = {
  "Creating, editing and deleting in the task editor": async ({ page, seed, stored, openTask, leaveEditor, setReminder, label, shot }) => {
    await seed([{ title: "Report", dueDate: "2026-03-12" }]);
    await openTask("Report");
    await shot("editor-empty");
    await page.click("#task-reminder");
    await shot("dialog-at");
    await setReminder("2026-03-10", "11:00");
    assert.match(await page.textContent("#reminder-error"), /минув/);
    await setReminder("2026-03-10", "15:30");
    await label(/15:30/);
    await leaveEditor();
    assert.equal((await stored("Report")).reminder.at, "2026-03-10T15:30");
    assert.equal(await page.locator("#task-list .task-reminder-indicator:visible").count(), 1);

    await openTask("Report");
    await page.click("#task-reminder");
    await page.click('[data-reminder-mode="before-due"]');
    await page.click('[data-reminder-before="1440"]');
    assert.match(await page.textContent("#reminder-preview"), /10:00/);
    await shot("dialog-before-due");
    await page.click("#reminder-form [type=submit]");
    await label(/^За 1 день до терміну/);
    await shot("editor-relative");
    await leaveEditor();
    assert.equal((await stored("Report")).reminder.offsetMinutes, 1440);

    await openTask("Report");
    await page.click("#task-reminder");
    await page.click("#reminder-delete");
    await label(/^Додати нагадування/);
    await leaveEditor();
    assert.equal((await stored("Report")).reminder, null);

    await openTask("Report");
    await page.click("#task-reminder");
    await page.click('[data-reminder-after="15"]');
    await label(/12:15/);
    await leaveEditor();
    assert.equal((await stored("Report")).reminder.at, "2026-03-10T12:15");
  },

  "Shared picker and recognized values are drafts until saved": async ({ page, seed, stored, openTask, leaveEditor, reload }) => {
    await seed([{ title: "Smart", dueDate: "2026-03-12", dueTime: "18:00" }]);
    await openTask("Smart");
    await page.click("#task-reminder");
    await page.fill("#reminder-phrase", "завтра о 14:00");
    assert.equal(await page.inputValue("#reminder-date"), "2026-03-11");
    assert.equal(await page.inputValue("#reminder-time"), "14:00");
    assert.match(await page.textContent("#reminder-preview"), /14:00/);
    await page.click("#reminder-time");
    await page.fill("#time-display-hour", "16");
    await page.click("#time-dialog-cancel");
    assert.equal(await page.inputValue("#reminder-time"), "14:00");
    await page.click("#reminder-time");
    await page.click('[data-time-value="17"]');
    await page.click('[data-time-value="25"]');
    await page.click("#time-dialog-save");
    await page.locator("#time-dialog-backdrop").waitFor({ state: "hidden" });
    assert.equal(await page.inputValue("#reminder-time"), "17:25");
    await page.fill("#reminder-phrase", "за 2 години до терміну");
    assert.match(await page.textContent("#reminder-preview"), /16:00/);
    await page.click("#reminder-form [type=submit]");
    await page.locator("#task-reminder-label", { hasText: /16:00/ }).waitFor();
    await leaveEditor();
    await reload();
    const task = await stored("Smart");
    assert.equal(task.reminder.offsetMinutes, 120);
    assert.equal(task.dueTime, "18:00");
  },

  "Closing the reminder dialog steps back in history once": async ({ page, seed, openTask }) => {
    await seed([{ title: "Back" }]);
    await openTask("Back");
    await page.click("#task-reminder");
    await page.waitForFunction(() => history.state?.view?.reminderDialog);
    const steps = await page.evaluate(async () => {
      let count = 0;
      const back = history.back.bind(history);
      history.back = () => { count++; setTimeout(back, 60); };
      reminderDialog.close();
      for (let i = 0; i < 20; i++) {
        await new Promise(resolve => setTimeout(resolve, 10));
        document.body.classList.toggle("navigation-test");
      }
      return count;
    });
    assert.equal(steps, 1);
    assert.equal(await page.locator("#task-editor").isVisible(), true);
    await page.goBack();
    await page.locator("#task-editor").waitFor({ state: "hidden" });
  },

  "A new task keeps a reminder chosen in its editor": async ({ page, stored, setReminder, label }) => {
    await page.openFullTaskEditor();
    await page.fill("#task-title", "Fresh");
    await page.click("#task-reminder");
    await setReminder("2026-03-11", "08:00");
    await label(/08:00/);
    await page.evaluate(() => saveAndLeaveTaskEditor());
    await page.locator("#task-list .task-text", { hasText: "Fresh" }).waitFor();
    assert.equal((await stored("Fresh")).reminder.at, "2026-03-11T08:00");
    await page.openFullTaskEditor();
    assert.equal(await page.textContent("#task-reminder-label"), "Додати нагадування");
  },

  "Removing the deadline offers move, delete and cancel": async ({ page, seed, stored, openTask, leaveEditor, setReminder, label, shot }) => {
    const relative = { dueDate: "2026-03-12", dueTime: "18:00", reminder: { kind: "before-due", offsetMinutes: 60 } };
    await seed([{ title: "Move", ...relative }, { title: "Delete", ...relative }]);
    const clearDate = async () => {
      await page.click("#date-picker-open");
      await page.click('[data-date-shortcut="none"]');
      if (await page.locator("#date-picker-backdrop").isVisible()) await page.click("#date-picker-save, #date-picker-close");
      await page.locator("#reminder-deadline-dialog").waitFor();
    };
    await openTask("Move");
    await clearDate();
    await shot("deadline-dialog");
    assert.deepEqual(await page.locator("#reminder-deadline-dialog button").allTextContents(), ["Перенести", "Видалити", "Скасувати"]);
    await page.click('#reminder-deadline-dialog [value="cancel"]');
    await page.waitForFunction(() => els.date.value === "2026-03-12" && els.time.value === "18:00");
    await clearDate();
    await page.click('#reminder-deadline-dialog [value="move"]');
    await page.click("#reminder-dialog [data-reminder-cancel]");
    await page.waitForFunction(() => els.date.value === "2026-03-12");
    await clearDate();
    await page.click('#reminder-deadline-dialog [value="move"]');
    await setReminder("2026-03-11", "09:00");
    await label(/09:00/);
    await leaveEditor();
    const moved = await stored("Move");
    assert.equal(moved.dueDate, null);
    assert.equal(moved.reminder.at, "2026-03-11T09:00");

    await page.evaluate(() => { selectedTaskIds = new Set([tasks.find(task => task.title === "Delete").id]); void updateSelectedTaskDates("", ""); });
    await page.click('#reminder-deadline-dialog [value="cancel"]');
    assert.equal((await stored("Delete")).dueDate, "2026-03-12");
    await page.evaluate(() => { void updateSelectedTaskDates("", ""); });
    await page.click('#reminder-deadline-dialog [value="delete"]');
    await page.waitForFunction(() => !tasks.find(task => task.title === "Delete").dueDate);
    assert.equal((await stored("Delete")).reminder, null);
  },

  "Natural language sets reminders and leaves deadlines alone": async ({ page, stored, openTask, leaveEditor, seed }) => {
    const add = async (text, title) => {
      await page.click("#add-task-btn");
      await page.fill("#quick-task-title", text);
      await page.click("#quick-task-form button[type=submit]");
      await page.waitForFunction(title => tasks.some(task => task.title === title), title);
      if (await page.locator("#quick-task-backdrop").isVisible()) await page.evaluate(() => closeQuickTask());
      return stored(title);
    };
    let task = await add("Call mum нагадай завтра о 9", "Call mum");
    assert.equal(task.reminder.at, "2026-03-11T09:00");
    assert.equal(task.dueDate, null);
    task = await add("Tea нагадай через 20 хвилин", "Tea");
    assert.equal(task.reminder.at, "2026-03-10T12:20");
    task = await add("Pay rent завтра о 18:00 нагадай за годину до терміну", "Pay rent");
    assert.equal(task.dueDate, "2026-03-11");
    assert.equal(task.reminder.offsetMinutes, 60);
    task = await add("Report у понеділок о 12. Нагадай за годину", "Report");
    assert.deepEqual([task.dueDate, task.dueTime, task.reminder.offsetMinutes], ["2026-03-16", "12:00", 60]);
    task = await add("Нагадай send invoice завтра о 10", "send invoice");
    assert.deepEqual([task.dueDate, task.reminder.at], [null, "2026-03-11T10:00"]);
    await seed([{ title: "Plain" }]);
    await openTask("Plain");
    await page.fill("#task-title", "Plain нагадай у п’ятницю о 18:00");
    assert.match(await page.textContent("#task-reminder-label"), /18:00/);
    await leaveEditor();
    assert.equal((await stored("Plain")).reminder.at, "2026-03-13T18:00");
  },

  "The selection menu sets one reminder for several tasks": async ({ page, seed, stored, shot }) => {
    await seed([{ title: "One" }, { title: "Two" }]);
    await page.evaluate(() => { selectedTaskIds = new Set(tasks.map(task => task.id)); renderCurrentTasks(); });
    await page.click("#task-selection-more-trigger");
    await shot("selection-menu");
    await page.click("#selected-task-reminder");
    assert.equal(await page.isDisabled('[data-reminder-mode="before-due"]'), true);
    await page.click('[data-reminder-after="60"]');
    await page.waitForFunction(() => tasks.every(task => task.reminder));
    assert.equal((await stored("Two")).reminder.at, "2026-03-10T13:00");
  },

  "Due queue: order, snooze, stop, dismissal and completion": async ({ page, seed, stored, showToday, setTime, dueTitle, noDue, settled, reload, shot }) => {
    await seed([
      { title: "Third", reminder: { kind: "at", at: "2026-03-10T12:30" } },
      { title: "First", reminder: { kind: "at", at: "2026-03-10T12:10" }, dueDate: "2026-03-10" },
      { title: "Second", reminder: { kind: "at", at: "2026-03-10T12:20" } },
      { title: "Fourth", reminder: { kind: "at", at: "2026-03-10T12:40" } }
    ]);
    await showToday();
    await setTime("2026-03-10T12:45");
    await dueTitle("First");
    await settled();
    await shot("due-dialog");
    await page.click('[data-reminder-snooze="15"]');
    await dueTitle("Second");
    await settled();
    await page.click("#reminder-stop");
    await dueTitle("Third");
    await settled();
    await page.click("#reminder-due-close");
    await dueTitle("Fourth");
    await settled();
    await page.click("#reminder-due-card .toggle");
    await noDue();
    assert.equal((await stored("Fourth")).status, "completed");
    assert.equal((await stored("Second")).status, "active");
    assert.equal((await stored("First")).dueDate, "2026-03-10");
    const section = page.locator("#today-reminders-list > li");
    assert.deepEqual((await section.locator(".task-text").allTextContents()).sort(), ["First", "Third"]);
    assert.match(await section.filter({ hasText: "First" }).locator(".reminder-card-time").textContent(), /Відкладено.*13:00/);
    assert.equal((await stored("Third")).addedToTodayDate ?? null, null);
    await shot("today-section");
    const toggle = page.locator("#today-reminders-toggle");
    assert.equal(await page.locator("#today-reminders-count").textContent(), "2");
    await toggle.click();
    await page.locator("#today-reminders-list").waitFor({ state: "hidden" });
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await reload();
    await showToday();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    await toggle.click();
    await section.first().waitFor();
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    await page.waitForTimeout(400);
    assert.equal(await page.locator("#reminder-due-dialog").isVisible(), false);
    assert.equal(await section.count(), 2);

    await setTime("2026-03-10T13:00");
    await dueTitle("First");
    await settled();
    await page.keyboard.press("Escape");
    await noDue();
    await section.filter({ hasText: "First" }).locator(".toggle").click();
    await page.waitForFunction(() => document.querySelectorAll("#today-reminders-list > li").length === 1);
  },

  "Opening the task from the due dialog keeps typed text": async ({ page, seed, stored, setTime, dueTitle, noDue, openTask, shot }) => {
    await seed([{ title: "Ring", reminder: { kind: "at", at: "2026-03-10T12:10" } }, { title: "Draft" }]);
    await openTask("Draft");
    await page.fill("#task-title", "Draft edited");
    await setTime("2026-03-10T12:10");
    await dueTitle("Ring");
    await page.waitForFunction(() => !reminderQueueBusy);
    await page.click("#reminder-due-card .task-open");
    await noDue();
    await page.waitForFunction(() => els.input.value === "Ring" && !els.editor.hidden);
    assert.ok(await stored("Draft edited"));
    await page.waitForTimeout(400);
    await shot("task-from-due");
    assert.equal(await page.locator("#task-editor").isVisible(), true);
    await page.goBack();
    await page.waitForFunction(() => els.input.value === "Draft edited");
    await page.goBack();
    await page.locator("#task-editor").waitFor({ state: "hidden" });
  },

  "All reminders: groups, editing, deletion with undo, default time": async ({ page, seed, stored, setReminder, reload, shot, pickTime }) => {
    await seed([
      { title: "Later", reminder: { kind: "at", at: "2026-03-12T09:00" } },
      { title: "Soon", reminder: { kind: "at", at: "2026-03-10T18:00" } },
      { title: "Relative", dueDate: "2026-03-13", reminder: { kind: "before-due", offsetMinutes: 60 } },
      { title: "Old", reminder: { kind: "at", at: "2026-03-13T07:00" } }
    ]);
    await page.evaluate(async () => {
      const old = tasks.find(task => task.title === "Old");
      await reminderDb.update([old.id], task => ({ ...presentedReminder({ ...task, reminder: { ...task.reminder, at: "2026-03-09T07:00" } }, Date.now() - 86400000, "10:00"), stopped: true }));
      await refresh();
    });
    await page.evaluate(() => openMainMenu());
    assert.equal(await page.textContent("#main-menu-reminders .main-menu-count"), "3");
    await shot("main-menu");
    await page.click("#main-menu-reminders");
    const group = key => page.locator(`.reminders-group[data-group="${key}"] .task-text`).allTextContents();
    assert.deepEqual([await group("past"), await group("today"), await group("later")], [["Old"], ["Soon"], ["Later", "Relative"]]);
    const count = key => page.locator(`.reminders-group[data-group="${key}"] .list-section-count`).textContent();
    assert.deepEqual([await count("past"), await count("today"), await count("later")], ["1", "1", "2"]);
    assert.equal(await page.locator("#reminders-groups [data-reminder-action] svg").count(), 8);
    await shot("all-reminders");

    await page.locator("#reminders-groups li", { hasText: "Soon" }).locator('[data-reminder-action="edit"]').click();
    await setReminder("2026-03-11", "09:00");
    await page.waitForFunction(() => !document.querySelector('.reminders-group[data-group="today"]'));
    assert.equal(await count("later"), "3");
    await page.locator("#reminders-groups li", { hasText: "Later" }).locator('[data-reminder-action="delete"]').click();
    await page.waitForFunction(() => !tasks.find(task => task.title === "Later").reminder);
    assert.equal(await count("later"), "2");
    await page.click("#toast-action");
    await page.waitForFunction(() => tasks.find(task => task.title === "Later").reminder);

    await page.click("#reminders-menu-trigger");
    await page.click("#reminders-time-open");
    await pickTime("#reminder-default-time", "08:30");
    await page.click("#reminder-time-form [type=submit]");
    await page.waitForFunction(() => /07:30/.test(document.querySelector("#reminders-groups").textContent));
    await reload();
    await page.waitForFunction(() => reminderDefaultTime === "08:30");
    assert.equal((await stored("Relative")).reminder.offsetMinutes, 60);

    await page.evaluate(() => openMainMenu());
    await page.click("#main-menu-reminders");
    await page.goBack();
    await page.locator("#reminders-screen").waitFor({ state: "hidden" });
    assert.equal(await page.locator("#main-menu").isVisible(), true);
  },

  "Compact reminder cards keep metadata clear of actions on narrow screens": async ({ page, seed }) => {
    await page.evaluate(async () => {
      await listDb.put(createList({ id: "long-list", title: "Довга назва списку для перевірки вузького екрана" }));
    });
    await seed([{
      title: "Long reminder task title", listId: "long-list", dueDate: "2026-03-13", dueTime: "17:30",
      addedToTodayDate: "2026-03-10", reminder: { kind: "at", at: "2026-03-11T18:00" }
    }]);
    await page.evaluate(() => openMainMenu());
    await page.click("#main-menu-reminders");
    const card = page.locator("#reminders-groups .task-card");
    await card.waitFor();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const fits = await card.evaluate(element => {
        const bounds = element.getBoundingClientRect();
        const content = element.querySelector(".task-open").getBoundingClientRect();
        const actions = element.querySelector(".reminder-item-footer").getBoundingClientRect();
        const metadata = [...element.querySelectorAll(".task-meta-primary > *")].filter(item => !item.hidden);
        return metadata.length === 4 && metadata.every(item => {
          const rectangle = item.getBoundingClientRect();
          return rectangle.width > 0 && rectangle.right <= content.right + 1;
        }) && content.right <= actions.left && actions.right <= bounds.right + 1
          && [...element.querySelectorAll("[data-reminder-action]")].every(button => {
            const rectangle = button.getBoundingClientRect();
            return rectangle.width >= 44 && rectangle.height >= 44;
          });
      });
      assert.equal(fits, true, `Reminder card content overlaps at ${width}px`);
    }
  },

  "A day change while a reminder is being stored keeps it due": async ({ page, seed, stored, setTime, dueTitle }) => {
    await seed([{ title: "Race", reminder: { kind: "at", at: "2026-03-10T23:59" } }]);
    await page.evaluate(() => {
      const update = reminderDb.update;
      reminderDb.update = (ids, change) => update(ids, task => { showDayChangePrompt(); return change(task); });
    });
    await setTime("2026-03-10T23:59");
    await page.locator("#day-change-backdrop").waitFor();
    await page.waitForFunction(() => !reminderQueueBusy);
    assert.equal(await page.locator("#reminder-due-dialog").isVisible(), false);
    assert.equal((await stored("Race")).reminder.delivery, null);
    await setTime("2026-03-11T00:00");
    await page.click("#day-change-confirm");
    await dueTitle("Race");
  },

  "A reminder rescheduled elsewhere is not marked as shown or snoozed": async ({ page, seed, stored, setTime, dueTitle, noDue, settled }) => {
    await seed([{ title: "Moved", reminder: { kind: "at", at: "2026-03-10T12:10" } }]);
    // Another tab moves the reminder just before this tab stores that it was shown.
    await page.evaluate(() => {
      const update = reminderDb.update;
      reminderDb.update = async (ids, change) => {
        reminderDb.update = update;
        await update(ids, () => createReminder({ kind: "at", at: "2026-03-10T18:00" }));
        return update(ids, change);
      };
    });
    await setTime("2026-03-10T12:10");
    await dueTitle("Moved");
    await settled();
    assert.equal((await stored("Moved")).reminder.at, "2026-03-10T18:00");
    assert.equal((await stored("Moved")).reminder.delivery, null);
    await page.click('[data-reminder-snooze="15"]');
    await noDue();
    assert.equal((await stored("Moved")).reminder.delivery, null);
    await setTime("2026-03-10T18:00");
    await dueTitle("Moved");
    await settled();
    assert.equal((await stored("Moved")).reminder.delivery.presented, true);
  },

  "Day rollover: missed reminders appear, the section starts empty": async ({ page, seed, showToday, setTime, dueTitle, noDue, settled }) => {
    await seed([
      { title: "Shown", reminder: { kind: "at", at: "2026-03-10T12:10" } },
      { title: "Missed", reminder: { kind: "at", at: "2026-03-10T23:30" } }
    ]);
    await showToday();
    await setTime("2026-03-10T12:10");
    await dueTitle("Shown");
    await settled();
    await page.click("#reminder-due-close");
    await noDue();
    await setTime("2026-03-11T08:00");
    await page.locator("#day-change-backdrop").waitFor();
    assert.equal(await page.locator("#reminder-due-dialog").isVisible(), false);
    await page.click("#day-change-confirm");
    await dueTitle("Missed");
    await settled();
    await page.click("#reminder-due-close");
    await noDue();
    await showToday();
    assert.deepEqual(await page.locator("#today-reminders-list .task-text").allTextContents(), ["Missed"]);
  }
};

async function main() {
  const failures = [];
  await Promise.all(Object.entries(scenarios).map(async ([name, run]) => {
    const session = await app("2026-03-10T12:00");
    try {
      session.page.setDefaultTimeout(8000);
      await run(session);
      assert.deepEqual(session.errors, []);
      console.log(`ok    ${name}`);
    } catch (error) {
      failures.push(name);
      console.log(`FAIL  ${name}\n${error.stack}\n${session.errors.join("\n")}`);
      if (shots) await session.page.screenshot({ path: `${shots}/FAIL-${name.slice(0, 20)}.png` }).catch(() => {});
    } finally {
      await session.browser.close();
    }
  }));
  if (failures.length) process.exitCode = 1;
}

main();
