from hashlib import sha256
import re
from subprocess import check_output, CalledProcessError, DEVNULL
from pathlib import Path
from shutil import copy2, copytree

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
CSS_FILES = [ROOT / "src/css/tokens.css", ROOT / "src/css/base.css", ROOT / "src/css/app.css"]
JS_FILES = [ROOT / "src/js/diagnostics.js", ROOT / "src/js/db.js", ROOT / "src/js/model.js", ROOT / "src/js/reminder-model.js", ROOT / "src/js/attention-model.js", ROOT / "src/js/title-commands.js", ROOT / "src/js/title-parser.js", ROOT / "src/js/recurrence.js", ROOT / "src/js/title-date-field.js", ROOT / "src/js/import-export.js", ROOT / "src/js/search.js", ROOT / "src/js/duplicate-tasks.js", ROOT / "src/js/ui.js", ROOT / "src/js/rich-description.js", ROOT / "src/js/gestures.js", ROOT / "src/js/date-picker.js", ROOT / "src/js/projects.js", ROOT / "src/js/upcoming.js", ROOT / "src/js/search-dialog.js", ROOT / "src/js/duplicates-dialog.js", ROOT / "src/js/app-state.js", ROOT / "src/js/app-core.js", ROOT / "src/js/app-backup.js", ROOT / "src/js/app-day-change.js", ROOT / "src/js/app-lists.js", ROOT / "src/js/app-today-groups.js", ROOT / "src/js/app-task-actions.js", ROOT / "src/js/app-shell.js", ROOT / "src/js/app-settings.js", ROOT / "src/js/app-completed-tasks.js", ROOT / "src/js/app-task-menus.js", ROOT / "src/js/app-editors.js", ROOT / "src/js/app-quick-task.js", ROOT / "src/js/app-task-project.js", ROOT / "src/js/app-update.js", ROOT / "src/js/app-mobile-nav.js", ROOT / "src/js/app-trash.js", ROOT / "src/js/app-favorites.js", ROOT / "src/js/list-keywords.js", ROOT / "src/js/recurrence-editor.js", ROOT / "src/js/reminder-editor.js", ROOT / "src/js/reminders.js", ROOT / "src/js/attention.js", ROOT / "src/js/duration-editor.js", ROOT / "src/js/group-finish.js", ROOT / "src/js/app-start.js"]
HTML_FILE = ROOT / "src/html/app.html"
STATIC = ROOT / "static"

required = [HTML_FILE, *CSS_FILES, *JS_FILES, STATIC / "manifest.webmanifest", STATIC / "service-worker.js", STATIC / "icons/icon.svg"]
missing = [str(path.relative_to(ROOT)) for path in required if not path.exists()]
if missing:
    raise SystemExit("Missing required files: " + ", ".join(missing))

css = "\n\n".join(path.read_text(encoding="utf-8") for path in CSS_FILES)
js = "\n\n".join(path.read_text(encoding="utf-8") for path in JS_FILES)
def release_label():
    try:
        tags = check_output(["git", "tag", "--points-at", "HEAD", "--sort=-version:refname"],
                            cwd=ROOT, text=True, stderr=DEVNULL).splitlines()
        tag = next((tag for tag in tags if re.fullmatch(r"v\d+(?:\.\d+)+", tag)), None)
        if tag:
            date = check_output(["git", "for-each-ref", "--format=%(creatordate:short)", f"refs/tags/{tag}"],
                                cwd=ROOT, text=True, stderr=DEVNULL).strip()
            year, month, day = map(int, date.split("-"))
            months = ("січня", "лютого", "березня", "квітня", "травня", "червня",
                      "липня", "серпня", "вересня", "жовтня", "листопада", "грудня")
            return f"Версія {tag[1:]} · {day} {months[month - 1]} {year}"
    except (OSError, CalledProcessError, ValueError):
        pass
    return "Версія розробки"


body = HTML_FILE.read_text(encoding="utf-8").replace("__RELEASE_LABEL__", release_label())
document = f'''<!doctype html>
<html lang="uk">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <meta name="theme-color" content="#1e293b">
  <meta name="description" content="Персональний local-first таск-менеджер">
  <link rel="manifest" href="./manifest.webmanifest">
  <link rel="icon" href="./icons/icon.svg" type="image/svg+xml">
  <title>DimsTasks</title>
  <style>\n{css}\n  </style>
</head>
<body>
{body}
<script>\n{js}\n</script>
</body>
</html>
'''
if "__BUILD_ID__" in document:
    raise SystemExit("Unresolved placeholder in index.html")

asset_bytes = b"".join(path.read_bytes() for path in [STATIC / "manifest.webmanifest", STATIC / "icons/icon.svg"])
build_id = sha256(document.encode("utf-8") + asset_bytes).hexdigest()[:12]
document = document.replace("</head>", f'  <meta name="dimstasks-build" content="{build_id}">\n</head>', 1)
DIST.mkdir(exist_ok=True)
(DIST / "index.html").write_text(document, encoding="utf-8", newline="\n")
copy2(STATIC / "manifest.webmanifest", DIST / "manifest.webmanifest")
service_worker = (STATIC / "service-worker.js").read_text(encoding="utf-8").replace("__BUILD_ID__", build_id)
if "__BUILD_ID__" in service_worker:
    raise SystemExit("Unresolved build identifier")
(DIST / "service-worker.js").write_text(service_worker, encoding="utf-8", newline="\n")
copytree(STATIC / "icons", DIST / "icons", dirs_exist_ok=True)
print(f"Built DimsTasks {build_id} -> {DIST}")

