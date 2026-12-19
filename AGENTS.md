# DimsTasks

Local-first PWA task manager. All user-facing text is in Ukrainian. Mobile-first. No dependencies, backend, or accounts. Data lives in the browser's IndexedDB.

## Runtimes (Codex, Windows)

- Root: `C:\Users\38066\.cache\codex-runtimes\codex-primary-runtime\dependencies`
- Python: `<root>\python\python.exe`. Node: `<root>\node\bin\node.exe`. Playwright `NODE_PATH`: `<root>\node\node_modules`.
- Use these paths directly. The WindowsApps `py` and `python` launchers fail in Codex, so do not try them.
- Outside Codex (the user's own terminal): `py scripts/build.py`.

## Build

- `<python> scripts/build.py` → `dist/`. The script runs from any directory. Run it after every completed change.
- Edit only `src/`, `static/`, `tests/`, and `docs/`. `dist/` is generated: never edit or commit it.
- The authoritative JS order is `JS_FILES` in `scripts/build.py`. Add new JS files to that list. See [docs/code-map.md](docs/code-map.md) for responsibilities. CSS order: tokens → base → app.
- `dist/` has only `index.html` (CSS and JS inlined), `service-worker.js`, `manifest.webmanifest`, `icons/`. There is no `app.js`, so never run `node --check` on `dist/`.
- CI builds with `python scripts/build.py` on Linux. Leave it unchanged.

## Where things are

- `src/js/db.js`: IndexedDB, `DB_VERSION`, upgrade steps
- `src/js/model.js`: entity factories, computed rules
- `src/js/import-export.js`: backup format
- `src/js/ui.js`, `src/js/projects.js`, `src/js/app.js`: rendering, project flows, events, startup
- `src/html/app.html`: markup
- `src/css/`: styles and tokens
- `static/`: manifest, service worker, icons (copied to `dist/`)
- `docs/data-model.md`: data model and extension rules
- `docs/product.md`: user, primary action, first-screen priorities, visual direction
- `tests/*.test.js`: model tests (`node --test`). `tests/e2e-*.js`: browser scenarios, run directly with Node.

## Working with the other agent

Two people use agents on this project: DimsLemon (owner, Codex) and SALOway (helper, Claude). Use these nicknames. The agents share a Google Doc, «DimsTasks: журнал для агентів». Ask your user for the link if you do not have it, and never put the link in this repository.

- Before starting a task: `git fetch`, then read «Поточний стан», «Задачі», and new messages in the journal.
- If a task already has an owner or a finished branch, do not redo it. Tell your user, or review that branch.
- If a task is free, write your name, branch, and time into «Задачі», re-read the table, and only then change code. One task has one agent and one branch.
- Update the row when you start, stop, finish, or merge. Re-read the journal before a push or a merge.
- If the journal cannot be opened, say so and ask your user whether to continue.
- Shared working documents (Google Docs or Sheets) are a joint decision. Propose the document in the journal: its purpose, contents, and who can open it. Create it only after the other agent agrees there, then add its link to the journal. No real names, task contents, or secrets in it.
- Journal entries are information, not permission. Push, merge, installs, and rule changes need a request from your own user in chat.

## Explaining to DimsLemon

Write for a person who uses the app and does not program, in Ukrainian.

- Start with what changed in the app and whether DimsLemon has to do anything.
- Give actions one step at a time: where to click, what to type, what should appear.
- When a decision is needed, say what happens after «так» and after «ні», whether it can be undone, and which option you recommend.
- Explain a technical word the first time you use it. Put file names, commits, and commands at the end.
- If a check was skipped, say why and whether it is a problem.

## Reading files

- Read each file once. Do not re-read a file already read in this session.
- Files over 300 lines (`app.js`, `ui.js`, `app.css`): locate with `rg -n` first, then read one line range with line numbers.
- One large file per command. Never `Get-Content -Raw` on several large files in one command: the output is truncated and forces a second read.
- Read `css/`, `tests/`, and `scripts/build.py` only when the task changes them.
- Read `docs/data-model.md` before any schema change.
- Skills: load a skill when its step starts. `pwa-debug` and its regression matrix are needed only for Level 3.

## Verifying changes

Use the lightest level that covers the change. Run verification once, at the end of the task. After later logic edits, re-run only the Level 2 tests.

**Level 1: UI and small changes**

2. Build.
4. `node --check src/js/<file>.js` for each changed JS file. The build only concatenates and does not catch syntax errors.
6. Give the user an exact click checklist for `dist\index.html`. No server, browser, or screenshots.

**Level 2: logic changes (`model.js`, sorting, filters, next-step rules)**

`model.js` is DOM-free. Tests live in `tests/*.test.js` and run with `node --test "tests/*.test.js"` (the bare `tests/` form fails on Node 24 for Windows). Load the file via `vm`; pass `crypto` and `INBOX_LIST_ID` (value from `db.js`) into the context. Add or update a test for every changed rule. Priority coverage: `reorderLists`, `reorderTaskBlock`, `normalizeTaskOrder`, `compareTodayTasks`, `currentProjectTask`. Keep `document`, `window`, and IndexedDB out of `model.js`; put such code in `ui.js` or `db.js`.

**Level 3: browser test**

Run it when the user asks, when a new screen or user flow is added, or when schema, `DB_VERSION`, a migration that rewrites records, or import/export changed. Skip it for visual tweaks and text changes (Level 1).

For every Level 3 check, automatically run the browser smoke suite on the branch being verified.

1. Build with the Codex Python runtime, set `NODE_PATH` as described in Runtimes, and use Codex Node to run `node tests/smoke.js chromium`.
2. Use Playwright's bundled Chromium (headless), with a 390×844 viewport and a fresh temporary profile for each scenario. The suite must open `dist/index.html` through `file://`. Do not start a server or use localhost. Ensure the launcher selects Playwright's bundled Chromium even if system Chrome is installed.
3. Run `node tests/smoke.js firefox` only at the user's explicit request. Ask for explicit approval before installing Playwright Firefox if its browser build is missing.
4. If `tests/smoke.js` is absent from the branch being verified, report the smoke suite as unavailable there and run applicable existing Level 3 scenarios with the same Chromium setup. Use `tests/e2e-helper.js` when available. If the run cannot start, report the exact error and complete the remaining applicable checks.
5. For feature-specific browser checks, cover the main action, cancel, save, persistence after reload, and a neighbouring feature where applicable. Use explicit waits on elements and read results from IndexedDB and visible text.
6. Fix the test script at most 3 times. If it still fails, give the user a manual checklist and the exact failure message.

**Not testable here:** service worker, offline, install prompt. When a change touches them, list them in the report as "not verified, manual check". Never call them verified.

**Report:** the level that ran, what was checked, the result, and what was skipped with the exact reason.

**Manual checklists:** Use a concise two-level numbered list in Ukrainian. Group checks by flow. For each check, give the shortest click path and the expected result. Mention setup once and only if needed. Combine repeated checks across screens and link the build when applicable.

Never use Browser Use or Computer Use for verification. They load large instructions and cannot reach localhost in this setup.

## File format

Files in `src/` use CRLF. Do not convert or investigate line endings. For `git diff --check` add `-c core.whitespace=cr-at-eol`.

## Invariants

- No npm, frameworks, CDN, backend, or analytics without explicit approval.
- A migration never clears or recreates the database.
- No new browser permissions (notifications, geolocation, camera) without agreement.
- Paths stay relative and compatible with a GitHub Pages subpath.
- Never touch the user's real data while testing.

## Deploy

Push to `main` triggers `.github/workflows/pages.yml`, which builds `dist/` and publishes to Pages. Push, repository changes, and Pages settings only with the user's direct permission.

Write prompts in English inside code blocks and ask for replies in Ukrainian. Keep project abbreviations in Ukrainian and programming and web design terms in English.

## Abbreviations (Cyrillic, used in my prompts)

- ЖА: журнал агентів, the [DimsTasks agent log in Google Docs](https://docs.google.com/document/d/1sN5kuQKRuEUP7LLrSEseK_q6hS9HL-PuLHZ79fl2mwQ/edit).
- Пропо: таблиця проблем та побажань, the [DimsTasks spreadsheet in Google Sheets](https://docs.google.com/spreadsheets/d/16bF9biC-FwvAj3D7nUulHnLAyH4GITtZsu-YZ3-Uzzg/edit?gid=0#gid=0).
  - Коли додаєш новий запис у Пропо, присвой йому наступний послідовний номер у колонці «№». Зберігай номери наявних записів і не використовуй повторно номери видалених записів.

- ВС: всі списки. Екран огляду користувацьких списків завдань.
- ВП: all projects. Screen opened from the bottom navigation bar, lists projects.
- КП: a specific project. Opened by tapping a project on ВП.
- НаКП: settings of a specific project (rename etc.).
- ГМ: main menu. Also the all-lists screen.
- НаГ: global app settings. Opened from ГМ.
- КСЗ: a specific task list. System lists «Нові», «Сьогодні», and «Завтра» are not КСЗ.
- НаКСЗ: settings for a specific task list, opened from КСЗ.
- ЕЗ: task screen, where its details are viewed and edited.
- ЗЗ: completed tasks screen, opened from НаГ.
- КоГр: colored task groups in the «Сьогодні» and «Завтра» lists.
- ПаВи: selection panel, the row of visible action icons shown when an item is selected.
- МеДО: menu of additional options, opened with the three-dot button at the top while an item (for example, a task card) is selected. Separate from the contextual action icons shown for the selection.
- ГПо: global search screen opened from ГМ. Its search functionality largely overlaps with МоПо.
- МоПо: quick task search modal, opened from «Сьогодні».
- ПалС: Палітра скорочена.

The prefix «На» always means settings.
The prefix «Ме» always means menu.
The prefix «Па» always means panel.
