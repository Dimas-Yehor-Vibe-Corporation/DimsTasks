const assert = require("node:assert/strict");
const { openTestApp, waitInPage } = require("./e2e-helper");

(async () => {
  const { browser, page, errors } = await openTestApp();
  try {
    await page.evaluate(async () => {
      await projectDb.putMany(["root", "a", "b"].map((id, position) => createProject({ id, title: id, position })));
      await settingsDb.changeProjectOverviewSections(() => ({ sections: [
        { id: "one", title: "Одна", collapsed: false, projectIds: ["a"] },
        { id: "two", title: "Друга", collapsed: false, projectIds: ["b"] },
        { id: "empty", title: "Порожня", collapsed: true, projectIds: [] }
      ] }));
      await loadProjects();
    });
    await page.click("#nav-projects");
    const list = page.locator("#active-projects");
    const card = id => list.locator(`[data-project-id="${id}"]`);
    const heading = id => list.locator(`[data-overview-section-id="${id}"]`);
    const drag = async (id, destination, selected = [id], yOffset = 5) => {
      await page.evaluate(ids => { selectedProjectIds = new Set(ids); renderProjects(); }, selected);
      const source = await card(id).boundingBox();
      const x = source.x + source.width / 2;
      const y = source.y + source.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 10, y);
      await page.locator(".project-drag-placeholder").waitFor();
      const target = await destination.boundingBox();
      await page.mouse.move(target.x + target.width / 2, target.y + yOffset, { steps: 8 });
      await page.mouse.up();
    };
    const waitForMembers = (sectionId, ids) => waitInPage(page, async ({ sectionId, ids }) => {
      const layout = await settingsDb.projectOverviewSections();
      return ids.every(id => (layout.sections.find(section => section.projectIds.includes(id))?.id ?? null) === sectionId);
    }, { sectionId, ids });

    await drag("a", card("b"));
    await waitForMembers("two", ["a"]);
    await page.waitForFunction(() => document.querySelector('[data-project-id="a"]').dataset.overviewSection === "two");
    assert.deepEqual(await list.locator('[data-overview-section="two"]').evaluateAll(cards => cards.map(card => card.dataset.projectId)), ["a", "b"]);
    await drag("root", heading("empty"), ["root", "a"]);
    await waitForMembers("empty", ["root", "a"]);
    await page.waitForFunction(() => !document.querySelector('[data-project-id="root"]'));
    await heading("empty").locator(".list-section-toggle").click();
    await card("root").waitFor();
    assert.deepEqual(await list.locator('[data-overview-section="empty"]').evaluateAll(cards => cards.map(card => card.dataset.projectId)), ["root", "a"]);
    await drag("root", list);
    await waitForMembers(null, ["root"]);
    await page.reload({ waitUntil: "networkidle" });
    await page.click("#nav-projects");
    assert.equal(await card("root").getAttribute("data-overview-section"), null);
    assert.equal(await card("a").getAttribute("data-overview-section"), "empty");
    assert.deepEqual(errors, []);
    console.log("overview project drag: insert before a card, move a selection into a collapsed section, return to root and reload");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
