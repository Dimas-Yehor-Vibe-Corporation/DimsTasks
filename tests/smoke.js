// Коротка перевірка головних дій у справжніх браузерах.
//   node tests/smoke.js            Chromium і Firefox
//   node tests/smoke.js firefox    лише один браузер
// Працює з dist/index.html через file://, у чистому тимчасовому профілі.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { waitInPage } = require("./e2e-helper");

const root = path.join(__dirname, "..");
const browserNames = ["chromium", "firefox"];
const scenarioTimeout = 60000;

const scenarios = [
  ...[390, 1280].flatMap(width => ["light", "dark"].map(theme =>
    [`Recurrence editor: ${width}px, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme: theme });
      await page.evaluate(() => taskDb.put(createTask({ title: "Recurring task", dueDate: localDateValue() })));
      await reload(page);
      await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, theme);
      await card(page, "Recurring task").locator(".task-open").click();
      await page.locator("#task-repeat summary").click();
      const panel = page.locator("#task-repeat");
      const mode = panel.locator("#repeat-mode");
      await mode.selectOption("calendar");
      await panel.locator("#repeat-unit").selectOption("week");
      await panel.locator("#repeat-days").waitFor();
      await panel.locator("#repeat-anchor").waitFor();
      await panel.locator("#repeat-end").selectOption("until");
      await panel.locator("#repeat-until").waitFor();
      await panel.locator("#repeat-end").selectOption("remaining");
      await panel.locator("#repeat-remaining").waitFor();
      assert.equal(await panel.locator("#repeat-until").isVisible(), false);
      await mode.selectOption("completion");
      assert.equal(await panel.locator("#repeat-days").isVisible(), false);
      assert.equal(await panel.locator("#repeat-anchor").isVisible(), false);
      await panel.locator("#repeat-clock").check();
      assert.ok(await panel.locator("#repeat-preview").textContent());
      assert.ok(await panel.evaluate(element => element.scrollWidth <= element.clientWidth + 1));
      const controls = panel.locator("select,input,button").filter({ visible: true });
      for (const control of await controls.all()) {
        const box = await control.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width + 1, "Control exceeds viewport width");
      }
    }])),

  ...[["7 minutes", "7", "minutes", 7], ["2 hours", "2", "hours", 120],
    ...[15, 60, 240].map(minutes => [`preset ${minutes} minutes`, null, null, minutes])]
    .map(([name, duration, unit, minutes]) => [`Reminder snooze: ${name}`, async ({ page }) => {
      await seedDueReminder(page);
      const dialog = page.locator("#reminder-due-dialog");
      const confirm = dialog.locator('#reminder-custom-snooze button[type="submit"]');
      if (duration !== null) {
        await dialog.locator("#reminder-snooze-duration").fill(duration);
        await dialog.locator("#reminder-snooze-unit").selectOption(unit);
      }
      // Advance after the dialog opened to distinguish confirmation from presentation time.
      const confirmedAt = await page.evaluate(() => Date.now() + 90_000);
      await page.clock.setFixedTime(confirmedAt);
      await (duration === null ? dialog.locator(`[data-reminder-snooze="${minutes}"]`) : confirm).click();
      const expected = new Date(confirmedAt + minutes * 60_000).toISOString();
      await waitInPage(page, async expected => (await taskDb.all())[0].reminder.delivery.snoozedUntil === expected, expected);
      await dialog.waitFor({ state: "hidden" });
      await reload(page);
      assert.equal(await page.evaluate(async () => (await taskDb.all())[0].reminder.delivery.snoozedUntil), expected);
      assert.equal(await page.evaluate(async () => reminderMoment((await taskDb.all())[0], reminderDefaultTime)), Date.parse(expected));
      assert.equal(await dialog.isVisible(), false);
    }]),

  ["Reminder snooze: invalid input and dismissal", async ({ page }) => {
    await seedDueReminder(page);
    const dialog = page.locator("#reminder-due-dialog");
    const duration = dialog.locator("#reminder-snooze-duration");
    const confirm = dialog.locator('#reminder-custom-snooze button[type="submit"]');
    const original = await page.evaluate(async () => (await taskDb.all())[0].reminder);
    for (const invalid of ["", "0", "-1", "1.5", "abc", "525601"]) {
      await duration.fill(invalid);
      await confirm.click();
      await dialog.locator("#reminder-snooze-error").waitFor();
      assert.equal(await duration.getAttribute("aria-invalid"), "true");
      assert.equal(await dialog.isVisible(), true);
      assert.deepEqual(await page.evaluate(async () => (await taskDb.all())[0].reminder), original);
    }
    await duration.fill("7");
    await dialog.locator("#reminder-due-close").click();
    await dialog.waitFor({ state: "hidden" });
    await reload(page);
    assert.deepEqual(await page.evaluate(async () => (await taskDb.all())[0].reminder), original);
    assert.equal(await dialog.isVisible(), false);
  }],

  ["Перемикання сонечка й терміну через МеДО в «Сьогодні»", async ({ page }) => {
    const date = await page.evaluate(async () => {
      const date = localDateValue();
      await taskDb.putMany([
        createTask({ title: "Сонечко", addedToTodayDate: date }),
        createTask({ title: "Термін", dueDate: date, dueTime: "10:00" }),
        createTask({ title: "Без змін", dueDate: date })
      ]);
      return date;
    });
    await reload(page);
    await page.click("#nav-today");
    await longPress(page, "Сонечко");
    await card(page, "Термін").locator(".task-open").click();
    const toggle = page.locator("#toggle-selected-today-mode");
    const open = () => page.click("#task-selection-more-trigger");
    await open();
    await page.keyboard.press("Escape");
    await toggle.waitFor({ state: "hidden" });
    await waitForTask(page, "Термін", { dueDate: date, dueTime: "10:00", addedToTodayDate: null });
    for (const [dueDate, addedToTodayDate] of [[null, date], [date, null], [null, date]]) {
      await open();
      await toggle.click();
      for (const title of ["Сонечко", "Термін"]) {
        await waitForTask(page, title, { dueDate, addedToTodayDate, dueTime: null });
        const icon = card(page, title).locator(".task-today-indicator");
        await icon.waitFor({ state: addedToTodayDate ? "visible" : "hidden" });
      }
    }
    await waitForTask(page, "Без змін", { dueDate: date, addedToTodayDate: null });
    await reload(page);
    await page.click("#nav-today");
    await card(page, "Термін").locator(".task-today-indicator").waitFor();
    await waitForTask(page, "Термін", { dueDate: null, addedToTodayDate: date });
  }],

  ["Видалення пункту чекліста свайпом і збереження змін", async ({ page }) => {
    const description = "- [ ] First\n- [ ] Second";
    await page.evaluate(description => taskDb.put(createTask({ title: "Checklist", description })), description);
    await reload(page);
    await card(page, "Checklist").locator(".task-open").click();
    await page.click("#task-description-edit");
    const row = page.locator("#task-description .checklist-item-text").first();
    await row.waitFor();
    const { x, y, width, height } = await row.boundingBox();
    const startX = x + width / 2;
    await page.mouse.move(startX, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(startX - 40, y + height / 2, { steps: 5 });
    await page.mouse.up();
    await page.locator("#task-description .checklist-swiping").waitFor({ state: "hidden" });
    assert.equal(await row.textContent(), "First");

    await page.mouse.move(startX, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(startX - 105, y + height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(() => document.querySelector("#task-description").value === "- [ ] Second");
    await page.locator(".checklist-delete-preview").waitFor({ state: "detached" });
    await page.click("#description-edit-save");
    await waitForTask(page, "Checklist", { description: "- [ ] Second" });
    await reload(page);
    await card(page, "Checklist").locator(".task-open").click();
    await page.click("#task-description-edit");
    assert.equal(await row.textContent(), "Second");
  }],

  ["Пошук дублікатів і злиття двох завдань", async ({ page }) => {
    await page.evaluate(() => taskDb.putMany([
      createTask({ id: "keep", title: "Купити фарбу", description: "Біла" }),
      createTask({ id: "extra", title: "фарбу купити", description: "- [x] Валик" })
    ]));
    await reload(page);
    await page.click("#main-menu-open");
    await page.click("#main-menu [data-open-search]");
    await page.click("#find-duplicates");
    await page.locator('[data-duplicate-select="keep"]').check();
    await page.locator('[data-duplicate-select="extra"]').check();
    await page.click('[data-duplicate-action="merge"]');
    await page.locator('#duplicate-merge-dialog input[value="keep"]').check();
    await page.click("#duplicate-merge-confirm");
    await page.locator("#duplicate-merge-dialog").waitFor({ state: "hidden" });
    await page.locator(".duplicate-group").waitFor({ state: "detached" });
    await reload(page);
    await waitForTask(page, "Купити фарбу", { description: "Біла\n\n- [x] Валик" });
    assert.equal(await page.evaluate(async () => (await taskDb.all()).length), 1);
  }],

  ["Відкриття меню перенесення в ПаВи без фокусу на пошуку", async ({ page }) => {
    await page.evaluate(() => listDb.putMany([createList({ id: "move-target", title: "Target" })]));
    await seedTasks(page, ["Move"]);
    await longPress(page, "Move");
    const picker = page.locator("#selected-list-options");
    await page.click("#list-selected");
    await picker.waitFor();
    assert.equal(await picker.locator(".list-dropdown-search").evaluate(input => input === document.activeElement), false);
    await page.click("#list-selected");
    await picker.waitFor({ state: "hidden" });
    await page.click("#list-selected");
    await picker.locator('[data-list-id="move-target"]').click();
    await waitForTask(page, "Move", { listId: "move-target" });
    await picker.waitFor({ state: "hidden" });
    await reload(page);
    await waitForTask(page, "Move", { listId: "move-target" });
  }],

  ["Запуск і перехід між екранами", async ({ page }) => {
    for (const [button, screen] of [["#nav-today"], ["#nav-upcoming", "#upcoming-screen"],
      ["#nav-projects", "#projects-overview"], ["#nav-inbox"]]) {
      await page.click(button);
      if (screen) await page.locator(screen).waitFor();
      await page.waitForFunction(button => document.querySelector(button).getAttribute("aria-current") === "page", button);
    }
    await page.click("#main-menu-open");
    await page.locator("#main-menu-heading:focus").waitFor();
    await page.click("#main-menu-open");
    await page.locator("#main-menu").waitFor({ state: "hidden" });
    await page.click("#main-menu-open");
    await page.click("#nav-projects");
    await page.locator("#main-menu").waitFor({ state: "hidden" });
    await page.locator("#projects-overview").waitFor();
    await page.click("#main-menu-open");
    await page.click("#settings-open");
    await page.locator("#backup-export").waitFor();
  }],

  ["Відкриття списку після завершення виділення у ГМ", async ({ page }) => {
    await page.evaluate(async () => {
      await listDb.putMany([
        createList({ id: "active-list", title: "Робота" }),
        createList({ id: "archived-list", title: "Ідеї", isListArchived: true })
      ]);
      await taskDb.putMany([
        createTask({ listId: "active-list", title: "Перше" }),
        createTask({ listId: "archived-list", title: "Друге" }),
        createTask({ listId: "archived-list", title: "Третє" })
      ]);
    });
    await reload(page);

    const menu = page.locator("#main-menu");
    for (const [id, title] of [["active-list", "Робота"], ["archived-list", "Ідеї"]]) {
      await page.click("#main-menu-open");
      assert.equal(await menu.locator("#main-menu-active-task-count").textContent(), "1");
      assert.equal(await menu.locator("#main-menu-archived-task-count").textContent(), "2");
      if (id === "archived-list") await menu.locator(".list-archive-trigger").click();
      const row = menu.locator(`[data-list-id="${id}"]`);
      await row.hover();
      await page.mouse.down();
      try {
        await row.and(page.locator('[aria-selected="true"]')).waitFor();
      } finally {
        await page.mouse.up();
      }
      assert.equal(await row.getAttribute("aria-selected"), "true");

      await page.click("#main-menu-selection-close");
      assert.equal(await row.getAttribute("aria-selected"), "false");
      await row.click();
      await menu.waitFor({ state: "hidden", timeout: 3000 });
      assert.equal(await page.locator("#current-list-heading").textContent(), title);
    }
  }],

  ["Секції списків у ГМ і ВС", async ({ page }) => {
    await page.evaluate(async () => {
      localStorage.setItem("dimsTasks.activeLists.mainMenu", "false");
      await listDb.putMany([
        createList({ id: "section-list", title: "Робота" }),
        createList({ id: "plain-list", title: "Дім" }),
        createList({ id: "archived-section-list", title: "Архів", isListArchived: true })
      ]);
      await sectionDb.applyChanges({ sections: [
        createSection({ id: "second-section", listId: "section-list", title: "Друга", position: 1 }),
        createSection({ id: "first-section", listId: "section-list", title: "Перша", position: 0 }),
        createSection({ id: "archive-section", listId: "archived-section-list", title: "Минуле", position: 0 })
      ] });
      await taskDb.insertBlock(() => ({ tasks: [
        createTask({ title: "Завдання секції", listId: "section-list", sectionId: "first-section" }),
        createTask({ title: "Інше завдання секції", listId: "section-list", sectionId: "first-section" }),
        createTask({ title: "Завершене завдання", status: "completed", listId: "section-list", sectionId: "second-section" }),
        createTask({ title: "Архівне завдання", listId: "archived-section-list", sectionId: "archive-section" })
      ] }));
    });
    await reload(page);
    const menu = page.locator("#main-menu");
    const links = menu.locator("[data-menu-section-id] .menu-list-section-title");
    const activeToggle = menu.locator(".active-lists-trigger");
    const gm = menu.locator("#main-menu-sections-toggle");
    const vs = menu.locator("#all-lists-sections-toggle");
    const desktopAllLists = menu.locator("#main-menu-all-lists-open");
    await page.click("#main-menu-open");
    assert.equal(await gm.getAttribute("aria-expanded"), "false");
    assert.equal(await activeToggle.count(), 0);
    assert.equal(await desktopAllLists.isVisible(), false);
    assert.equal(await gm.evaluate(button => button.closest("header")?.classList.contains("main-menu-header")), true);
    await menu.locator('[data-list-id="section-list"]').waitFor();
    assert.equal(await menu.locator(".menu-lists-heading").count(), 0);
    await gm.click();
    assert.equal(await menu.locator(".list-archive-trigger").getAttribute("aria-expanded"), "true");
    assert.deepEqual(await links.allTextContents(), ["Перша", "Друга", "Минуле"]);
    assert.deepEqual(await menu.locator(".menu-list-section-count").allTextContents(), ["2", "0", "1"]);
    assert.equal(await menu.locator('[data-list-id="plain-list"] [data-menu-section-id]').count(), 0);
    for (const id of ["first-section", "archive-section"]) {
      await menu.locator(`[data-menu-section-id="${id}"]`).waitFor();
    }
    await gm.click();
    assert.equal(await menu.locator(".menu-list-sections-panel:not([inert])").count(), 0);
    await menu.locator('[data-list-id="section-list"]').waitFor();
    await gm.click();
    await menu.locator('[data-menu-section-id="second-section"]').click();
    await menu.waitFor({ state: "hidden" });
    assert.equal(await page.locator("#current-list-heading").textContent(), "Робота");
    await page.locator('#task-list [data-section-id="second-section"]').waitFor();
    await page.click("#main-menu-open");
    await menu.locator("#settings-open").click();
    await page.click("#settings-all-lists-open");
    await page.locator("#settings-screen").waitFor({ state: "hidden" });
    assert.equal(await vs.getAttribute("aria-expanded"), "false");
    await vs.click();
    await activeToggle.click();
    await menu.locator('[data-list-id="section-list"]').waitFor({ state: "hidden" });
    await activeToggle.click();
    await menu.locator('[data-list-id="section-list"]').waitFor();
    await page.setViewportSize({ width: 1200, height: 900 });
    for (const view of ["stacked", "active-left"]) {
      await page.selectOption("#all-lists-view", view);
      for (const columns of ["0", "1", "2", "3", "4", "5"]) {
        await page.selectOption("#all-lists-columns", columns);
        await page.waitForFunction(() => document.querySelector(".all-lists-active").style.getPropertyValue("--column-count"));
        assert.deepEqual(await links.allTextContents(), ["Перша", "Друга", "Минуле"]);
      }
    }
    await page.fill("#all-lists-search", "Робота");
    assert.deepEqual(await links.allTextContents(), ["Перша", "Друга"]);
    await page.fill("#all-lists-search", "");
    await vs.click();
    assert.equal(await links.count(), 0);
    await page.click("#all-lists-back");
    assert.equal(await gm.getAttribute("aria-expanded"), "true");
    await reload(page);
    await page.evaluate(() => openMainMenu());
    assert.equal(await gm.getAttribute("aria-expanded"), "true");
    await desktopAllLists.click();
    assert.equal(await vs.getAttribute("aria-expanded"), "false");
    await vs.click();
    await menu.locator('[data-menu-section-id="archive-section"]').click();
    await menu.waitFor({ state: "hidden" });
    assert.equal(await page.locator("#current-list-heading").textContent(), "Архів");
  }],

  ["Створення, редагування й виконання завдання", async ({ page }) => {
    await page.openFullTaskEditor();
    await page.fill("#task-title", "Купити хліб");
    await page.click("#task-editor-back");
    await page.locator("#task-editor").waitFor({ state: "hidden" });
    await card(page, "Купити хліб").waitFor();
    await card(page, "Купити хліб").locator(".task-open").click();
    await page.fill("#task-title", "Купити хліб і молоко");
    await page.click("#task-editor-back");
    await card(page, "Купити хліб і молоко").waitFor();
    await reload(page);
    await card(page, "Купити хліб і молоко").locator(".toggle").click();
    await waitForTask(page, "Купити хліб і молоко", { status: "completed" });
    await card(page, "Купити хліб і молоко").waitFor({ state: "hidden" });
  }],

  ["Кольорова група в «Сьогодні»", async ({ page }) => {
    await seedTasks(page, ["Перше", "Друге"], { today: true });
    await page.click("#nav-today");
    await longPress(page, "Перше");
    await page.click("#group-selected");
    await page.click('#today-group-options [data-color="indigo"]');
    await page.locator(".today-group .task-card", { hasText: "Перше" }).waitFor();
    await page.click(".today-group-add");
    await page.fill("#quick-task-title", "У групі");
    await page.click('#quick-task-form [type="submit"]');
    await page.locator(".today-group .task-card", { hasText: "У групі" }).waitFor();
    await reload(page);
    await page.click("#nav-today");
    await page.locator(".today-group .task-card", { hasText: "У групі" }).waitFor();
    assert.equal(await page.locator(".today-group .task-card").count(), 2);
    assert.equal(await page.locator("#task-list .task-card").count(), 3);
  }],

  ["Перетягування завдання", async ({ page }) => {
    await seedTasks(page, ["Перше", "Друге", "Третє"], { today: true });
    await page.click("#nav-today");
    assert.deepEqual(await titles(page), ["Перше", "Друге", "Третє"]);
    await longPress(page, "Третє");
    const from = await center(card(page, "Третє"));
    const to = await card(page, "Перше").boundingBox();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y - 12);
    await page.locator(".drag-preview").waitFor();
    await page.mouse.move(from.x, to.y + 5, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(() => document.querySelector("#task-list .task-card")?.textContent.includes("Третє"));
    await reload(page);
    await page.click("#nav-today");
    // «Сьогодні» first renders the default order, then applies the saved day plan once it is read.
    await waitForTitles(page, ["Третє", "Перше", "Друге"]);
  }],

  ["Свайп: додати до «Сьогодні», видалити, скасувати", async ({ page }) => {
    await seedTasks(page, ["Праворуч", "Ліворуч"]);
    await swipe(page, "Праворуч", 95);
    await card(page, "Праворуч").locator(".task-today-indicator").waitFor();
    await swipe(page, "Ліворуч", -95);
    await page.waitForFunction(() => !tasks.some(task => task.title === "Ліворуч"));
    await card(page, "Ліворуч").waitFor({ state: "detached" });
    await page.click("#toast-action");
    await card(page, "Ліворуч").waitFor();
    await reload(page);
    assert.deepEqual(await titles(page), ["Праворуч", "Ліворуч"]);
  }],

  ["Дата для кількох вибраних завдань", async ({ page }) => {
    await seedTasks(page, ["Перше", "Друге", "Третє"]);
    await longPress(page, "Перше");
    await card(page, "Друге").locator(".task-open").click();
    await page.waitForFunction(() => selectedTaskIds.size === 2);
    await page.click("#date-selected");
    await page.click('[data-date-shortcut="tomorrow"]');
    const save = page.locator("#date-picker-save");
    if (await save.isVisible()) await save.click();
    await waitInPage(page, async () =>
      (await taskDb.all()).filter(task => task.dueDate === nextLocalDate()).length === 2);
    const dates = await page.evaluate(async () =>
      Object.fromEntries((await taskDb.all()).map(task => [task.title, task.dueDate])));
    assert.equal(dates["Третє"], null);
  }],

  ["Проєкт із кроками", async ({ page }) => {
    await page.click("#nav-projects");
    await page.click("#project-add");
    await page.fill("#project-create-title", "Ремонт");
    await page.click('#project-create-form button[type="submit"]');
    await page.locator("#project-screen").waitFor();
    await page.addProjectStep("Виміряти стіни");
    await page.addProjectStep("Купити фарбу");
    const step = title => page.locator("#project-task-list .swipe-row", { hasText: title });
    await step("Виміряти стіни").locator(".toggle").click();
    await waitForTask(page, "Виміряти стіни", { status: "completed" });
    await reload(page);
    await page.click("#nav-projects");
    await page.locator(".project-card", { hasText: "Ремонт" }).click();
    await page.locator("#project-screen").waitFor();
    await step("Купити фарбу").waitFor();
    await waitForTask(page, "Купити фарбу", { status: "active" });
  }],

  ["Резервна копія: експорт і відновлення", async ({ page }) => {
    await seedTasks(page, ["Збережене"]);
    await page.click("#main-menu-open");
    await page.click("#settings-open");
    const [download] = await Promise.all([page.waitForEvent("download"), page.click("#backup-export")]);
    const backup = fs.readFileSync(await download.path());
    await page.evaluate(async () => {
      for (const task of await taskDb.all()) await taskDb.put({ ...task, title: "Зіпсоване" });
    });
    await page.setInputFiles("#backup-file", { name: "backup.json", mimeType: "application/json", buffer: backup });
    await page.locator("#backup-preview").waitFor();
    await page.click("#backup-replace");
    await page.waitForFunction(() => document.querySelector("#backup-status").textContent.includes("Дані замінено"));
    await reload(page);
    await page.click("#nav-inbox");
    assert.deepEqual(await titles(page), ["Збережене"]);
  }]
];

const card = (page, title) => page.locator("#task-list .swipe-row", {
  has: page.locator(".task-text", { hasText: new RegExp(`^\\s*${title}\\s*$`) })
});
const titles = page => page.locator("#task-list .swipe-row .task-text").allTextContents();
const reload = page => page.reload({ waitUntil: "networkidle" });

// Після переходу список може перемалюватися ще раз, тож координати беремо лише тоді,
// коли та сама картка кілька кадрів поспіль стоїть на місці.
async function center(row) {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const point = await row.locator(".task-card").evaluate(async card => {
      let previous = "";
      for (let still = 0, frame = 0; frame < 120; frame += 1) {
        await new Promise(requestAnimationFrame);
        if (!card.isConnected) return null;
        const { x, y, width, height } = card.getBoundingClientRect();
        const current = [x, y, width, height].join();
        still = width && current === previous ? still + 1 : 0;
        if (still === 10) return { x: x + width / 2, y: y + height / 2 };
        previous = current;
      }
      return null;
    });
    if (point) return point;
  }
  throw new Error("Картка не зупинилася на місці за 10 с");
}

async function seedDueReminder(page) {
  await page.evaluate(() => taskDb.put(createTask({
    title: "Due reminder",
    reminder: createReminder({ kind: "at", at: localDateTimeValue(new Date(Date.now() - 60_000)) })
  })));
  await reload(page);
  await page.locator("#reminder-due-dialog").waitFor();
  await waitInPage(page, async () => Boolean((await taskDb.all())[0]?.reminder?.delivery?.presented));
  await page.waitForFunction(() => !reminderQueueBusy);
}

async function seedTasks(page, names, { today = false } = {}) {
  await page.evaluate(async ({ names, today }) => {
    await taskDb.putMany(names.map((title, position) => createTask({
      title, position, dueDate: today ? localDateValue() : null,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, names.length - position)).toISOString()
    })));
  }, { names, today });
  await reload(page);
}

async function waitForTitles(page, expected, timeout = 10000) {
  const deadline = Date.now() + timeout;
  let actual = await titles(page);
  while (JSON.stringify(actual) !== JSON.stringify(expected) && Date.now() < deadline) {
    await page.waitForTimeout(50);
    actual = await titles(page);
  }
  assert.deepEqual(actual, expected);
}

async function waitForTask(page, title, expected) {
  await waitInPage(page, async ({ title, expected }) => {
    const task = (await taskDb.all()).find(task => task.title === title);
    return Boolean(task) && Object.entries(expected).every(([key, value]) => task[key] === value);
  }, { title, expected });
}

async function longPress(page, title) {
  const point = await center(card(page, title));
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.waitForFunction(() => selectedTaskIds.size > 0);
  await page.mouse.up();
}

async function swipe(page, title, distance) {
  const point = await center(card(page, title));
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + distance, point.y, { steps: 8 });
  await page.mouse.up();
}

function newestChange(directory) {
  return Math.max(...fs.readdirSync(directory, { withFileTypes: true }).map(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? newestChange(file) : fs.statSync(file).mtimeMs;
  }));
}

function checkSetup() {
  const built = path.join(root, "dist", "index.html");
  if (!fs.existsSync(built)) return "Немає dist/index.html. Спершу запустіть scripts/build.py.";
  if (Math.max(newestChange(path.join(root, "src")), newestChange(path.join(root, "static"))) > fs.statSync(built).mtimeMs)
    return "dist/ старіший за src/ або static/. Спершу запустіть scripts/build.py.";
  try { require.resolve("playwright"); } catch {
    return "Не знайдено Playwright. У Codex задайте NODE_PATH (див. AGENTS.md), інакше: npm install --no-save playwright";
  }
  return null;
}

function withTimeout(promise) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Сценарій не завершився за ${scenarioTimeout / 1000} с`)), scenarioTimeout);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

async function runScenario(openTestApp, browserName, scenario) {
  // Застосунок перемальовує список щохвилини, а опівночі просить перезавантаження.
  // Годинник стоїть на полудні, щоб результат не залежав від часу запуску.
  const app = await openTestApp({ browserName, executablePath: null, fixedTime: new Date().setHours(12, 0, 0, 0) });
  app.page.setDefaultTimeout(10000);
  try {
    await withTimeout(scenario(app));
    assert.deepEqual(app.errors, [], "Помилки в консолі браузера");
  } catch (error) {
    if (app.errors.length) error.message += `\nКонсоль браузера: ${app.errors.join(" | ")}`;
    throw error;
  } finally { await app.browser.close(); }
}

async function main() {
  const requested = process.argv.slice(2);
  const unknown = requested.filter(name => !browserNames.includes(name));
  const problem = unknown.length ? `Невідомий браузер: ${unknown.join(", ")}. Є: ${browserNames.join(", ")}.` : checkSetup();
  if (problem) { console.error(problem); process.exitCode = 1; return; }

  const { openTestApp } = require("./e2e-helper");
  let failed = 0;
  for (const browserName of requested.length ? requested : browserNames) {
    console.log(`\n${browserName}`);
    for (const [name, scenario] of scenarios) {
      const started = Date.now();
      try {
        await runScenario(openTestApp, browserName, scenario);
        console.log(`  ok    ${name} (${((Date.now() - started) / 1000).toFixed(1)} с)`);
      } catch (error) {
        failed += 1;
        if (/Executable doesn't exist/.test(error.message)) {
          const cli = path.join(path.dirname(require.resolve("playwright/package.json")), "cli.js");
          console.log(`  ПОМИЛКА  Браузер не встановлено. Запустіть:\n           node "${cli}" install ${browserName}`);
          break;
        }
        console.log(`  ПОМИЛКА  ${name}\n${String(error.stack || error).replace(/^/gm, "           ")}`);
      }
    }
  }
  console.log(failed ? `\nНе пройшло: ${failed}` : "\nУсе пройшло");
  if (failed) process.exitCode = 1;
}

main().catch(error => { console.error(error); process.exitCode = 1; });
