const assert = require("node:assert/strict");
const { openTestApp } = require("./e2e-helper");

async function scenario(desktop) {
  const { browser, page, errors } = await openTestApp();
  page.setDefaultTimeout(6000);
  try {
    if (desktop) await page.setViewportSize({ width: 1150, height: 720 });
    await page.waitForFunction(() => lists.length > 0);
    await page.evaluate(async () => {
      const fixtures = Array.from({ length: 46 }, (_, i) => createList({
        id: "test-" + i, title: "Перелік " + i + (i === 3 ? " довга назва".repeat(5) : ""),
        position: i, isListArchived: i >= 42
      }));
      await listDb.putMany(fixtures);
      await taskDb.put(createTask({ title: "Лише завдання", listId: "test-0" }));
    });
    await page.reload();
    const open = async () => {
      if (!desktop) await page.click("#main-menu-open");
      await page.click((desktop ? ".desktop-nav-list-header" : "#main-menu") + " [data-all-lists-open]");
      await page.locator("#all-lists-search").waitFor();
    };
    await open();
    const nav = page.locator("#main-menu-lists");
    const rows = nav.locator("[data-list-id]");
    const row = i => nav.locator('[data-list-id="test-' + i + '"]');
    const query = page.locator("#all-lists-search");
    assert.equal(await rows.count(), 46);
    assert.equal(await row(0).locator(".main-menu-count").innerText(), "1");
    assert.equal(await row(3).locator(".main-menu-count").innerText(), "0");
    assert.equal(await nav.locator(".list-archive-trigger").getAttribute("aria-expanded"), "false");
    const columns = () => nav.locator(".all-lists-active").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    if (desktop) {
      assert.ok(await columns() > 1);
      const handle = await page.locator("#desktop-nav-resize").boundingBox();
      const x = handle.x + 2;
      await page.mouse.move(x, 350);
      await page.mouse.down();
      await page.mouse.move(x + 80, 350, { steps: 6 });
      await page.mouse.up();
      assert.ok((await page.locator("#desktop-nav-resize").boundingBox()).x > handle.x);
      await page.click("#desktop-nav-toggle");
      await page.waitForSelector("body.desktop-nav-collapsed");
      await page.click("#desktop-nav-toggle");
    } else assert.equal(await columns(), 1);
    await query.fill("Лише завдання");
    assert.equal(await rows.count(), 0);
    await query.fill("перелік 45");
    assert.equal(await rows.count(), 1);
    assert.equal(await nav.locator(".list-archive-trigger").getAttribute("aria-expanded"), "true");
    await row(45).click();
    await page.waitForFunction(() => activeListId === "test-45");
    await page.goBack();
    await query.waitFor();
    assert.equal(await query.inputValue(), "перелік 45");
    await query.fill("");
    await nav.locator(".list-archive-trigger").click();
    await nav.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished)));
    await row(44).scrollIntoViewIfNeeded();
    const scroll = await nav.evaluate(el => el.scrollTop);
    assert.ok(scroll > 0);
    await row(44).click();
    await page.waitForFunction(() => activeListId === "test-44");
    await page.goBack();
    await query.waitFor();
    assert.equal(await nav.locator(".list-archive-trigger").getAttribute("aria-expanded"), "true");
    const restored = await nav.evaluate(el => ({ actual: el.scrollTop, saved: allListsScroll }));
    assert.ok(Math.abs(scroll - restored.actual) <= 2, JSON.stringify({ scroll, restored }));
    await page.click("#new-list-open");
    await page.fill("#new-list-title", "Скасований");
    await page.click("#new-list-cancel");
    assert.equal(await rows.count(), 46);
    await page.click("#new-list-open");
    await page.fill("#new-list-title", "Створений");
    await page.press("#new-list-title", "Enter");
    await nav.getByText("Створений").waitFor();
    await row(0).scrollIntoViewIfNeeded();
    const b = await row(0).boundingBox();
    await page.mouse.move(b.x + 30, b.y + 15);
    await page.mouse.down();
    await page.waitForFunction(() => selectedListIds.size === 1);
    await page.mouse.up();
    await row(1).click();
    assert.match(await page.locator("#main-menu-selection-count").innerText(), /2/);
    await page.click("#list-conversion-more");
    await page.click("#main-menu-delete-selected");
    await page.click("#list-selection-delete-cancel");
    await page.click("#main-menu-selection-close");
    const first = await row(0).boundingBox();
    const next = await row(1).boundingBox();
    await page.mouse.move(next.x + 25, next.y + 15);
    await page.mouse.down();
    await page.waitForFunction(() => selectedListIds.size === 1);
    await page.mouse.move(first.x + 12, first.y + 8, { steps: 12 });
    await page.mouse.up();
    await page.waitForFunction(async () => (await listDb.all()).find(l => l.id === "test-1").position < (await listDb.all()).find(l => l.id === "test-0").position);
    await page.reload();
    await open();
    assert.equal(await rows.first().getAttribute("data-list-id"), "test-1", JSON.stringify(await page.evaluate(() => lists.filter(l => ["test-1", "test-0"].includes(l.id)))));
    assert.equal(await nav.locator(".list-archive-trigger").getAttribute("aria-expanded"), "true");
    if (desktop) {
      const control = page.locator("#all-lists-columns");
      await control.selectOption("3");
      await page.waitForFunction(async () => await settingsDb.allListsColumns() === 3);
      assert.equal(await columns(), 3);
      var positions = await rows.evaluateAll(elements => elements.filter(el => el.dataset.listArchived === "false").map(el => ({ x: el.offsetLeft, y: el.offsetTop })));
      assert.equal(positions[0].x, positions[1].x);
      assert.ok(positions[0].y < positions[1].y);
      await nav.locator(".list-archive-trigger").click();
      await page.waitForFunction(async () => !(await settingsDb.listArchiveExpansion()).allLists);
      await page.reload();
      await open();
      assert.equal(await control.inputValue(), "3");
      assert.equal(await columns(), 3);
      var positions = await rows.evaluateAll(elements => elements.filter(el => el.dataset.listArchived === "false").map(el => ({ x: el.offsetLeft, y: el.offsetTop })));
      assert.equal(positions[0].x, positions[1].x);
      assert.ok(positions[0].y < positions[1].y);
      assert.equal(await nav.locator(".list-archive-trigger").getAttribute("aria-expanded"), "false");
      const view = page.locator("#all-lists-view");
      assert.equal(await view.inputValue(), "stacked");
      await view.selectOption("active-left");
      await page.waitForFunction(async () => await settingsDb.allListsView() === "active-left");
      await page.waitForFunction(() => document.querySelector("#main-menu-lists").classList.contains("all-lists-split"));
      const archiveColumns = () => nav.locator(".list-archive-items").evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
      assert.equal(await columns(), 1);
      assert.equal(await archiveColumns(), 2);
      const activeBox = await row(1).boundingBox();
      await nav.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished)));
      const archiveBox = await row(42).boundingBox();
      assert.ok(archiveBox.x > activeBox.x);
      assert.ok(Math.abs(archiveBox.y - activeBox.y) <= 2, JSON.stringify({ activeBox, archiveBox }));
      async function dragBefore(source, target, archived, cancel = false) {
        await row(source).scrollIntoViewIfNeeded();
        const origin = await row(source).boundingBox();
        await page.mouse.move(origin.x + origin.width / 2, origin.y + origin.height / 2);
        await page.mouse.down();
        await page.waitForFunction(id => selectedListIds.has(`test-${id}`), source);
        const destination = await row(target).boundingBox();
        await page.mouse.move(destination.x + destination.width / 2, destination.y + 8, { steps: 12 });
        const group = archived ? ".list-archive-items" : ".all-lists-active";
        const slot = nav.locator(`${group} > .list-drag-placeholder`);
        await slot.waitFor();
        assert.equal(await slot.evaluate(el => el.nextElementSibling?.dataset.listId), `test-${target}`);
        if (cancel) await page.keyboard.press("Escape");
        await page.mouse.up();
        await page.locator(".list-drag-preview").waitFor({ state: "detached" });
        if (!cancel) await page.waitForFunction(async ({ source, target, archived }) => {
          const records = await listDb.all();
          const moved = records.find(list => list.id === `test-${source}`);
          const next = records.find(list => list.id === `test-${target}`);
          return isListArchived(moved) === archived && moved.position < next.position;
        }, { source, target, archived });
        if (await page.locator("#main-menu-selection-close").isVisible()) await page.click("#main-menu-selection-close");
      }
      await dragBefore(0, 1, false);
      await dragBefore(1, 0, false);
      await dragBefore(0, 42, true, true);
      assert.equal(await row(0).getAttribute("data-list-archived"), "false");
      await dragBefore(0, 42, true);
      await dragBefore(0, 1, false);
      await dragBefore(1, 0, false);
      await dragBefore(43, 42, true);
      await dragBefore(42, 43, true);
      await control.selectOption("4");
      assert.equal(await columns(), 1);
      assert.equal(await archiveColumns(), 3);
      await query.fill("перелік 45");
      assert.equal(await rows.count(), 1);
      assert.equal(await row(45).isVisible(), true);
      await query.fill("");
      assert.equal(await row(0).locator(".main-menu-count").innerText(), "1");
      await page.reload();
      await open();
      assert.equal(await view.inputValue(), "active-left");
      assert.equal(await control.inputValue(), "4");
      assert.equal(await archiveColumns(), 3);
      const lightBackground = await view.evaluate(el => getComputedStyle(el).backgroundColor);
      await page.emulateMedia({ colorScheme: "dark" });
      await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
      assert.notEqual(await view.evaluate(el => getComputedStyle(el).backgroundColor), lightBackground);
      assert.equal(await archiveColumns(), 3);
      await control.selectOption("1");
      assert.equal(await columns(), 1);
      assert.equal(await archiveColumns(), 1);
      assert.equal(await nav.evaluate(el => el.classList.contains("all-lists-split")), false);
      await control.selectOption("3");
      await view.selectOption("stacked");
      await page.waitForFunction(async () => await settingsDb.allListsView() === "stacked");
      assert.equal(await columns(), 3);
      assert.equal(await archiveColumns(), 3);
      await control.selectOption("0");
      await page.waitForFunction(async () => await settingsDb.allListsColumns() === 0);
      assert.equal(await page.locator("#desktop-nav-lists [data-list-id]").first().getAttribute("data-list-id"), "test-1");
    } else {
      assert.equal(await page.locator("#all-lists-columns").isVisible(), false);
      const view = page.locator("#all-lists-view");
      await view.selectOption("active-left");
      await page.waitForFunction(async () => await settingsDb.allListsView() === "active-left");
      assert.equal(await columns(), 1);
      assert.equal(await nav.evaluate(el => el.scrollWidth <= el.clientWidth), true);
      await page.reload();
      await open();
      assert.equal(await view.inputValue(), "active-left");
      assert.equal(await columns(), 1);
    }
    await page.click("#all-lists-back");
    assert.equal(await nav.locator('[data-list-kind="regular"]').first().getAttribute("data-list-id"), "test-1");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}
(async () => {
  for (const desktop of [false, true]) {
    await scenario(desktop);
    console.log(desktop ? "ВС — ПК: успішно" : "ВС — телефон: успішно");
  }
})().catch(error => { console.error(error); process.exitCode = 1; });



