const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

async function checkMotion(reducedMotion) {
  const { browser, page, errors } = await openTestApp();
  const reduced = reducedMotion === "reduce";
  page.setDefaultTimeout(6000);
  try {
    await page.emulateMedia({ reducedMotion });
    await page.waitForFunction(value => motionReduced.matches === value, reduced);
    const tokens = await page.evaluate(() => {
      const root = document.documentElement;
      const read = () => ["press", "feedback", "selection", "menu", "dialog", "navigation",
        "reorder", "expand", "reflow", "return", "complete"].map(key => motionTime(getComputedStyle(root), key));
      const initial = read();
      const attr = root.getAttribute("data-open-props");
      root.removeAttribute("data-open-props");
      const fallback = read();
      const options = motionOptions("expand");
      if (attr !== null) root.setAttribute("data-open-props", attr);
      return { initial, fallback, options, attr };
    });
    assert.notEqual(tokens.attr, null);
    assert.deepEqual(tokens.initial, [120, 150, 180, 200, 220, 240, 240, 260, 280, 300, 400]);
    assert.deepEqual(tokens.initial, tokens.fallback);
    assert.equal(tokens.options.duration, reduced ? 0 : 260);
    if (!reduced) assert.equal(tokens.options.easing, "cubic-bezier(.22,1,.36,1)");

    const ids = await page.evaluate(async () => {
      const list = createList({ title: "Перевірка" });
      const project = createProject({ title: "Рух" });
      await listDb.put(list);
      await projectDb.put(project);
      await taskDb.putMany([
        ...["one", "two", "three", "four"].map((id, position) =>
          createTask({ id, position, listId: list.id, title: "Рядок " + id })),
        createTask({ id: "step", title: "Крок", projectId: project.id, projectPosition: 0 })
      ]);
      await refresh();
      openList(list.id);
      window.writes = [];
      for (const key of ["edit", "delete"]) {
        const save = taskDb[key];
        taskDb[key] = function (task, ...rest) {
          writes.push([key, task.id || task, task.status]);
          return save.call(this, task, ...rest);
        };
      }
      return { list: list.id, project: project.id };
    });
    const row = id => page.locator('#task-list [data-id="' + id + '"]');
    const status = (id, state) => waitInPage(page, async ([key, expected]) =>
      (await taskDb.all()).find(task => task.id === key)?.status === expected, [id, state]);
    const undo = async () => {
      await page.locator(".toast.show.undoable").waitFor();
      await page.evaluate(() => els.toastAction.click());
    };
    console.log(reducedMotion, "navigation");
    await page.evaluate(() => {
      openMainMenu({ fromHistory: true });
      closeMainMenu({ fromHistory: true });
      openMainMenu({ fromHistory: true });
    });
    await page.waitForFunction(() => !els.mainMenu.hidden && document.activeElement === els.mainMenuClose);
    await page.evaluate(() => openSettings());
    await page.waitForFunction(() => document.activeElement === els.settingsClose);
    await page.evaluate(() => closeSettings({ fromHistory: true }));
    await page.waitForFunction(() => els.settingsScreen.hidden);
    await page.evaluate(() => closeMainMenu({ fromHistory: true }));
    await page.waitForFunction(() => els.mainMenu.hidden);
    await page.evaluate(() => openListEditor());
    await page.waitForFunction(() => document.activeElement === els.listEditorName);
    await page.evaluate(() => closeListEditor({ fromHistory: true }));
    await page.waitForFunction(() => els.listEditor.hidden);

    console.log(reducedMotion, "selection");
    await page.evaluate(() => selectTask("one"));
    await row("two").click();
    assert.equal(await page.locator("#task-list .swipe-row.selected").count(), 2);
    await row("two").click();
    await page.click("#task-selection-more-trigger");
    await page.locator("#task-selection-more-menu").waitFor();
    await page.click("#task-selection-more-trigger");
    await page.click("#list-selected");
    await page.locator("#selected-list-options").waitFor();
    await page.keyboard.press("Escape");
    await page.evaluate(() => clearTaskSelection());
    await page.locator("#selected-list-options").waitFor({ state: "hidden" });

    console.log(reducedMotion, "completion");
    const effects = await row("one").locator(".toggle").evaluate(button => {
      button.click();
      button.click();
      return button.closest(".task-card").getAnimations().map(a => a.effect.getTiming().duration);
    });
    assert.equal(effects.includes(400), !reduced);
    await status("one", "completed");
    await page.locator(".toast.show.undoable").waitFor();
    assert.deepEqual(await page.evaluate(() => writes), [["edit", "one", "completed"]]);
    await undo();
    await status("one", "active");
    await row("one").locator(".task-open").click();
    await page.click("#detail-toggle");
    await status("one", "completed");
    await page.waitForFunction(() => els.editor.hidden && !els.editor.classList.contains("is-closing"));
    await row("two").waitFor();
    assert.equal(await page.evaluate(() => writes.filter(w => w[2] === "completed").length), 2);
    await page.evaluate(id => { openProjects(); openProject(id); }, ids.project);
    await page.click('#project-task-list [data-id="step"] .toggle');
    await status("step", "completed");
    await page.waitForFunction(() => !completingTasks.size);
    assert.equal(await page.evaluate(() => writes.filter(w => w[1] === "step").length), 1);
    await page.evaluate(async id => { await closeProject(); closeProjects(); openList(id); }, ids.list);

    console.log(reducedMotion, "swipe");
    const swipe = async (id, dx, cancel = false) => {
      const box = await row(id).boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y, { steps: 6 });
      if (cancel) await row(id).locator(".task-card").dispatchEvent("pointercancel", { pointerId: 1 });
      await page.mouse.up();
      await page.waitForFunction(() => !document.querySelector(".settling,.adding-today,.deleting,.swiping,.swiping-today"));
      assert.equal(await page.locator('#task-list .task-card[style*="transform"]').count(), 0);
    };
    await swipe("two", -30);
    await swipe("two", -120, true);
    await status("two", "active");
    await swipe("two", 120);
    await waitInPage(page, async () => (await taskDb.all()).some(t => t.id === "two" && t.addedToTodayDate === localDateValue()));
    await swipe("three", -120);
    await waitInPage(page, async () => !(await taskDb.all()).some(t => t.id === "three"));
    assert.equal(await page.evaluate(() => writes.filter(w => w[1] === "two" || w[1] === "three").length), 2);
    await undo();
    await status("three", "active");
    console.log(reducedMotion, "toast");
    const countdown = await page.evaluate(() => {
      toast("Перевірка", { action() {} });
      return [els.toast.style.getPropertyValue("--toast-duration"),
        getComputedStyle(els.toast.querySelector(".toast-timer-progress")).animationName];
    });
    assert.deepEqual(countdown, ["3000ms", reduced ? "none" : "toast-countdown"]);
    const elapsed = await page.evaluate(async () => {
      const start = performance.now();
      toast("Перевірка", { action() {} });
      await new Promise(resolve => {
        const observer = new MutationObserver(() => {
          if (!els.toast.classList.contains("show")) { observer.disconnect(); resolve(); }
        });
        observer.observe(els.toast, { attributes: true });
      });
      return performance.now() - start;
    });
    assert.ok(elapsed >= 2990);
    console.log(reducedMotion, "groups");
    await page.evaluate(async () => {
      for (const date of [localDateValue(), nextLocalDate()]) {
        const task = createTask({ title: "Група", dueDate: date });
        await taskDb.put(task);
        await refresh();
        await settingsDb.saveTodayLayout(createTodayGroup(null, visibleTodayLayoutTasks(date), date,
          "#3A7BD5", [task.id], "group-" + date), date);
      }
      await refresh();
    });
    for (const tomorrow of [false, true]) {
      await page.evaluate(next => openList(next ? TOMORROW_LIST_ID : TODAY_LIST_ID), tomorrow);
      const toggle = page.locator(".today-group-toggle").first();
      await toggle.waitFor();
      const check = collapsed => page.waitForFunction(value => {
        const members = document.querySelector(".today-group-tasks");
        return members && members.hidden === value && !members.style.overflow && !members.style.height &&
          !document.querySelector(".today-group-toggle").disabled && todayLayout.groups[0].collapsed === value;
      }, collapsed);
      await toggle.evaluate(button => { button.click(); button.click(); });
      await check(true);
      await toggle.click();
      await check(false);
      await page.evaluate(() => selectTodayGroup(todayLayout.groups[0].id));
      await check(true);
      await page.evaluate(() => clearTaskSelection());
      await page.evaluate(() => listCollapseAll.click());
      await check(false);
      await page.evaluate(() => listCollapseAll.click());
      await check(true);
      if (tomorrow) { await toggle.click(); await check(false); }
    }
    await page.reload({ waitUntil: "networkidle" });
    await status("step", "completed");
    await status("one", "completed");
    assert.deepEqual(await page.evaluate(async () => Promise.all([localDateValue(), nextLocalDate()].map(async date =>
      (await settingsDb.todayLayout(date)).groups[0].collapsed))), [true, false]);
    assert.deepEqual(errors, []);
  } finally {
    if (errors.length) console.error(errors);
    await browser.close();
  }
}

(async () => {
  for (const mode of ["no-preference", "reduce"]) await checkMotion(mode);
})().catch(error => { console.error(error); process.exitCode = 1; });
