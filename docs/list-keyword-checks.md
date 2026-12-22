# List keyword acceptance checks (#43)

Use an isolated browser profile with existing single-phrase rules. Repeat the baseline after each stage. Record actual results and skipped checks in the PR.

1. **Baseline.** Verify root and section destinations, date and time parsing, dismissal, manual override, a subsequent match, missing targets, and persistence after reload. Check both typing and dictated text. A dismissed phrase stays in the title.
2. **Synonyms.** Route “Купити воду надворі”, “Купити воду на дворі” and “Купити воду на вулиці” to “Надворі” with the title “Купити воду”. Edit and delete one variant independently. Reject conflicting destinations without losing existing data. Verify card order and user-defined color dots.
3. **Picker.** Compare with manual move. For zero phrases show no microphone, count or disclosure button. For the three variants show a count of 3. Expand and collapse without selecting a row. Check section phrases, reopening, long names and removal of the last phrase.
4. **Archive.** Start with the archive group collapsed. Test both an existing rule after archiving and a new rule for an archived list. Compare the saved task with a manual move. Verify archive state, section, ordering, reload and conflicts with active lists.
