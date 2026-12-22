const path = require("node:path");
const { pathToFileURL } = require("node:url");

// Firefox always needs the Playwright build: an ordinary Firefox cannot be driven this way.
function launchBrowser(browserName, executablePath) {
  // Required here, not at the top, so tests/smoke.js can load this file and report a missing Playwright itself.
  const playwright = require("playwright");
  if (browserName !== "chromium") return playwright[browserName].launch({ headless: true });
  return playwright.chromium.launch({ executablePath: executablePath || undefined, headless: true, args: ["--no-proxy-server"] });
}

async function openTestApp({ executablePath = process.env.DIMSTASKS_CHROMIUM_PATH, initScript, browserName = "chromium", fixedTime } = {}) {
  const browser = await launchBrowser(browserName, executablePath);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    const serviceWorker = new EventTarget();
    serviceWorker.controller = {};
    serviceWorker.register = () => Promise.resolve({ update: () => Promise.resolve() });
    Object.defineProperty(navigator, "serviceWorker", { value: serviceWorker });
  });
  if (initScript) await context.addInitScript(initScript);
  if (fixedTime) await context.clock.setFixedTime(fixedTime);
  const page = await context.newPage();
  if (process.env.DIMSTASKS_MOTION) await page.emulateMedia({ reducedMotion: process.env.DIMSTASKS_MOTION });
  const errors = [];
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(pathToFileURL(path.join(__dirname, "..", "dist", "index.html")).href, { waitUntil: "networkidle" });
  page.openFullTaskEditor = async () => {
    await page.locator("#add-task-btn").click();
    const details = page.locator("#quick-task-details");
    const editor = page.locator("#task-editor");
    await details.or(editor).filter({ visible: true }).first().waitFor();
    if (await details.isVisible()) await details.click();
    await editor.waitFor();
  };
  page.addProjectStep = async (title, sectionId = null) => {
    const selector = sectionId ? `[data-section-id="${sectionId}"] .list-section-add` : ".project-root-heading .list-section-add";
    await page.locator(selector).click();
    await page.fill("#quick-task-title", title);
    await page.click("#quick-task-form button[type=submit]");
    await page.locator("#quick-task-backdrop").waitFor({ state: "hidden" });
  };
  page.holdProjectSectionAdd = async (sectionId = null) => {
    const selector = sectionId ? `[data-section-id="${sectionId}"] .list-section-add` : ".project-root-heading .list-section-add";
    const button = page.locator(selector);
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.locator("#project-attach-backdrop").waitFor({ state: "visible" });
    await page.mouse.up();
  };
  return { browser, page, errors };
}

async function seedProjectSections(page, titles) {
  await page.locator("#project-screen").waitFor({ state: "visible" });
  return page.evaluate(async titles => {
    const original = projects.find(project => project.id === activeProjectId);
    const sections = titles.map(title => ({ id: crypto.randomUUID(), title, collapsed: false }));
    const updated = { ...original, projectSections: sections, updatedAt: new Date().toISOString() };
    await projectDb.put(updated);
    projects = projects.map(project => project.id === updated.id ? updated : project);
    renderOpenProject();
    return sections.map(section => section.id);
  }, titles);
}
async function holdProjectSection(page, id) {
  const header = page.locator(`#project-task-list [data-project-section-toggle="${id}"]`);
  await header.scrollIntoViewIfNeeded();
  const box = await header.boundingBox();
  await page.mouse.move(box.x + 30, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForFunction(id => selectedProjectSectionIds.has(id), id);
  await page.mouse.up();
}

// page.waitForFunction does not await an async predicate: the returned promise is truthy,
// so it resolves at once. Poll page.evaluate instead, which awaits the result.
async function waitInPage(page, predicate, arg, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (!await page.evaluate(predicate, arg)) {
    if (Date.now() > deadline) throw new Error(`Умова не виконалася за ${timeout / 1000} с: ${predicate}`);
    await page.waitForTimeout(50);
  }
}
module.exports = { openTestApp, seedProjectSections, holdProjectSection, waitInPage };
