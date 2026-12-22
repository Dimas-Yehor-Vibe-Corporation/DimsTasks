# List keyword acceptance checks (#43)

Use an isolated browser profile with existing single-phrase rules. Repeat the baseline after each stage. Record actual results and skipped checks in the PR.

1. **Baseline.** Verify root and section destinations, date and time parsing, dismissal, manual override, a subsequent match, missing targets, and persistence after reload. Check both typing and dictated text. A dismissed phrase stays in the title.
2. **Synonyms.** Route “Купити воду надворі”, “Купити воду на дворі” and “Купити воду на вулиці” to “Надворі” with the title “Купити воду”. Edit and delete one variant independently. Reject conflicting destinations without losing existing data. Verify card order and user-defined color dots.
3. **Picker.** Compare with manual move. For zero phrases show no microphone, count or disclosure button. For the three variants show a count of 3. Expand and collapse without selecting a row. Check section phrases, reopening, long names and removal of the last phrase.
4. **Archive.** Start with the archive group collapsed. Test both an existing rule after archiving and a new rule for an archived list. Compare the saved task with a manual move. Verify archive state, section, ordering, reload and conflicts with active lists.

## Current behavior after stage 4

The settings screen stores one IndexedDB record in `dims-tasks-db` version 4, in `settings` under `list-keywords`. It contains `entityVersion: 1`, timestamps and a `rules` array of `{ phrase, listId, sectionId }` entries. A null `sectionId` means the list root. Stable IDs survive renames. `app-start.js` wires the dialog and `app-core.js` loads its record at initialization, including after backup restore. `db.js` provides the storage operations. `import-export.js` carries the record as ordinary settings in backup format 35. A merge resolves the entire record by `updatedAt`, with local winning on a tie. A replace uses the incoming snapshot.

[`list-keywords.js`](../src/js/list-keywords.js) owns settings CRUD and matching. The form trims and collapses whitespace, disallows case-insensitive duplicate phrases and groups independent rules by list and section IDs. Matching treats regular expression metacharacters literally, accepts variable whitespace and case, and uses Unicode whole-word boundaries including numbers, combining marks, underscores and apostrophes. It matches each line separately. Among available, non-dismissed matches, the occurrence ending furthest right wins. With the same end offset, the longer occurrence wins. Missing lists and invalid sections leave the rule in settings, marked “Потребує оновлення”, and leave the phrase in the task title.

[`title-date-field.js`](../src/js/title-date-field.js) runs `title-parser.js` before keyword matching and excludes overlapping date/time spans from keyword candidates. It paints the accepted ranges over the native textarea and removes only accepted ranges when saving. Dismissal preserves the original text. A manual placement change dismisses current keyword occurrences without dismissing recognized dates. Editing elsewhere preserves the dismissal, while a new occurrence can take over. A title emptied by accepting spans requires adding title text or dismissing recognition.

[`app-editors.js`](../src/js/app-editors.js) handles quick entry from Inbox, lists, sections, scheduled views and project steps. It also transfers the title and dismissal state when opening the full editor from quick entry. [`app-task-actions.js`](../src/js/app-task-actions.js) applies per-line drafts in the full create editor and updates placement in the existing-task editor. Opening an existing task keeps its pre-existing title literal. The task and project editors use separate fields. The keyword recognizer attaches only to the two task title fields.

### Known date/time gap

The #41 example “Надіслати звіт офіс завтра о 10” produces “Надіслати звіт” in the root of “Робота” tomorrow at 10:00. When a relative date and its time are interrupted by a keyword, as in “завтра офіс о 10 Надіслати звіт”, the date and destination are recognized but “о 10” remains in the title and the time is unset. The model suite records the expected result as a TODO. The date parser runs against the original title before any keyword text is stripped.

### Automated checks

- `node tests/list-keywords.test.js` exercises the application matcher, title parser and shared title field through the VM harness. It covers literal word/phrase matches, offsets, priority, dismissal, manual overrides, independent lines, renamed or unavailable targets and date/time combinations.
- `node tests/import-export.test.js` exercises format 35 export and parse with existing root and section rules, and merging a format 34 snapshot without rules.
- `node tests/e2e-list-keywords.js` covers the original settings cancel flow, quick save, manual section override followed by a new trigger, existing-task movement and project placement.
- `node tests/e2e-list-keyword-regressions.js` checks visible highlights and destination labels, save prevention when the keyword is the entire title, manual list override, and CRUD, reload, rename, archive and backup replacement behavior. Run both browser scripts with Playwright Chromium after the build.

### Native dictation manual check

Headless Chromium covers input, composition and pasted text through the application field. Native keyboard speech recognition needs a device with Ukrainian dictation and a microphone. DimsTasks consumes the resulting textarea text through ordinary input/composition events, so the keyboard or OS controls the transcription.

1. Use a clean profile on the device. Create “Робота” with section “Дзвінки” and set “офіс” to “Робота · Без секції” and “робочі дзвінки” to the section.
   1. Open “Нові” → “+”, focus the title and dictate “Надіслати звіт офіс завтра о 10”. Confirm the keyboard transcribed those words. Check the highlighted spans and “Робота · Без секції”, then save. Expect “Надіслати звіт” in the root tomorrow at 10:00.
   2. Open “Нові” → “+” → full editor. Dictate “Передзвонити робочі дзвінки клієнту”, confirm the transcription, and check the highlighted phrase and “Дзвінки”. Tap the highlighted phrase and save. Expect the complete transcript in “Нові”. Repeat without dismissing and expect “Передзвонити клієнту” in “Дзвінки”.
   3. Open an existing task whose title already contains “офіс”. Check that the old occurrence stays literal, then append a new trigger by dictation and confirm that the new trigger alone drives the destination and is stripped on save.

### Archive and compatibility

Each phrase retains the existing rule shape. Archiving only changes list metadata. The keyword picker starts with its own collapsed archive group, and the cards mark archived destinations. Task creation resolves the accepted destination against the write transaction snapshot before computing positions. When the destination disappears, the title retains the phrase and applies any recognized schedule. Existing-task moves use the same move-to-front operation as manual moves.

Run `node tests/e2e-keyword-synonyms.js`, `node tests/e2e-keyword-picker.js`, `node tests/e2e-keyword-archive.js` and `node tests/e2e-archived-lists.js` alongside the baseline. The archive scenario compares manual and recognized placement in isolated profiles, ignoring generated IDs and edit timestamps. It checks archiving, restoring, mixed project steps and destination deletion during editing.

1. On a phone, set the three outdoor phrases in a test profile and archive “Надворі”.
   1. Open the keyword picker, expand the archive and the preview. Expect three phrases. Close and reopen to check that the group starts collapsed.
   2. Dictate “Купити воду на вулиці завтра о 10” in “Нові”. Check the transcription, highlight and destination. Save and reopen the archived list. Expect one active “Купити воду” due tomorrow at 10:00.
   3. After loading the installed PWA online, enable airplane mode and reopen it. Repeat with “на дворі”, then restore the list and verify the three phrases remain.
