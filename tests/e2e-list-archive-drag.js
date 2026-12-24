const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    const touch = await page.context().newCDPSession(page);
    const menu = page.locator("#main-menu-lists");
    const header = menu.locator(".list-archive-trigger");
    const preview = page.locator(".list-drag-preview");
    const placeholder = menu.locator(".list-drag-placeholder");
    const row = id => menu.locator(`[data-list-id="${id}"]`);
    const send = (type, ...touchPoints) => touch.send("Input.dispatchTouchEvent", { type, touchPoints });

    async function point(locator, fraction) {
      const box = await locator.boundingBox();
      assert.ok(box, "Drag target has a layout box");
      return { x: box.x + box.width / 2, y: box.y + box.height * fraction };
    }
    async function start(id) {
      await row(id).scrollIntoViewIfNeeded();
      const origin = await point(row(id), .5);
      await send("touchStart", origin);
      await page.waitForFunction(id => selectedListIds.has(id), id);
      await send("touchMove", { ...origin, y: origin.y + 10 });
      await preview.waitFor();
    }
    async function move(target, fraction = .5) {
      await send("touchMove", await point(target, fraction));
      await placeholder.waitFor();
    }
    async function groupOrder(archived, ids) {
      await waitInPage(page, async ({ archived, ids }) =>
        (await listDb.all()).filter(list => list.kind === "regular" && isListArchived(list) === archived)
          .sort(compareLists).map(list => list.id).join() === ids.join(), { archived, ids });
      const rows = menu.locator(`[data-list-kind="regular"][data-list-archived="${archived}"]`);
      assert.deepEqual(await rows.evaluateAll(elements => elements.map(element => element.dataset.listId)), ids);
    }

    await page.evaluate(async () => {
      await listDb.putMany([
        createList({ id: "keep", title: "Залишається", position: 0 }),
        createList({ id: "a", title: "Альфа", position: 1 }),
        createList({ id: "b", title: "Бета", position: 2 })
      ]);
      await loadLists();
    });
    await page.click("#main-menu-open");
    assert.equal(await header.isVisible(), false);

    await start("a");
    await header.waitFor();
    await move(header);
    await menu.locator(".list-archive-items > .list-drag-placeholder").waitFor();
    await send("touchEnd");
    await groupOrder(true, ["a"]);
    assert.equal(await header.getAttribute("aria-expanded"), "true");

    await header.click();
    assert.equal(await header.getAttribute("aria-expanded"), "false");
    await start("b");
    await move(header);
    await send("touchEnd");
    await groupOrder(true, ["b", "a"]);

    await start("a");
    await move(row("b"), .15);
    assert.equal(await placeholder.evaluate(slot => slot.nextElementSibling?.dataset.listId), "b");
    await send("touchEnd");
    await groupOrder(true, ["a", "b"]);

    await start("a");
    await move(row("keep"), .15);
    assert.equal(await placeholder.evaluate(slot => slot.parentElement.id), "menu-active-lists");
    await send("touchCancel");
    await preview.waitFor({ state: "detached" });
    await groupOrder(true, ["a", "b"]);

    await start("a");
    await move(row("keep"), .15);
    await send("touchEnd");
    await groupOrder(false, ["a", "keep"]);
    await groupOrder(true, ["b"]);

    await page.reload({ waitUntil: "networkidle" });
    await page.click("#main-menu-open");
    await groupOrder(false, ["a", "keep"]);
    await groupOrder(true, ["b"]);
    for (const [id, checked] of [["b", true], ["a", false]]) {
      if (checked) assert.equal(await header.getAttribute("aria-expanded"), "true");
      await row(id).click();
      await page.click("#list-editor-open");
      assert.equal(await page.locator("#list-editor-archived").isChecked(), checked);
      await page.click("#list-editor-save");
      await page.locator("#list-editor").waitFor({ state: "hidden" });
      if (checked) await page.click("#main-menu-open");
    }
    assert.deepEqual(errors, []);
    console.log("List drag and drop across archive groups: passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
