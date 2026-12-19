"""Move JavaScript code between files in src/js without changing a single line.

Usage:
    python scripts/split_js.py scripts/split-plan.json

All files in JS_FILES (scripts/build.py) are joined into one script with a shared
scope, so code can move between them freely as long as the joined order is kept
(see "slices") or the moved code does not depend on it (see "moves"). Verify every
run with scripts/check_pure_move.py.

A top-level block starts on a line that begins in column 0 and ends before the next
such line, ignoring blank lines and lines that start with a closing bracket. Comment
lines directly above a block belong to it. Anchors are the start of the first line
of a block, ending at an identifier boundary, for example "function openTrash" or 'els.backupExport.addEventListener("click"'.
They must match exactly one block, so the plan survives line number changes on main.

Plan format (all paths are relative to the repository root):

{
  "slices": {
    "source": "src/js/app.js",
    "files": [
      {"file": "src/js/app-state.js"},
      {"file": "src/js/app-core.js", "from": "function completedWeekBounds"}
    ]
  },
  "moves": [
    {"from": "els.backupExport.addEventListener(\\"click\\"",
     "through": "els.backupImportOpen.addEventListener(\\"click\\"",
     "to": "src/js/app-backup.js"},
    {"from": "initializeApp({", "to": "src/js/app-start.js", "create_after": "last"}
  ]
}

"slices" cuts the source file into consecutive parts that take its place in JS_FILES.
The first part starts at the top of the file; each next part starts at its "from"
anchor. The joined script stays identical apart from blank lines.

"moves" run after "slices", in order. Each moves the blocks from "from" through
"through" (inclusive; one block when omitted) to the end of "to". A missing target
file is created and placed in JS_FILES after "create_after" (a path, or "last").
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / "scripts/build.py"
JS_FILES_LINE = re.compile(r"^JS_FILES = \[(.*)\]$", re.M)
CLOSING = ("}", ")", "]")


def fail(message):
    raise SystemExit(f"split_js: {message}")


def read_lines(path):
    with open(ROOT / path, encoding="utf-8", newline="") as file:
        return file.read().splitlines(keepends=True)


def write_lines(path, lines):
    with open(ROOT / path, "w", encoding="utf-8", newline="") as file:
        file.write("".join(lines))


def newline_of(lines):
    return "\r\n" if lines and lines[0].endswith("\r\n") else "\n"


def is_block_start(line):
    return bool(line.strip()) and not line[0].isspace() and not line.startswith(CLOSING)


def block_starts(lines):
    """Indexes where top-level blocks start, comment lines above a block included."""
    starts = []
    index = 0
    while index < len(lines):
        if is_block_start(lines[index]):
            start = index
            while lines[index].startswith("//") and index + 1 < len(lines) and is_block_start(lines[index + 1]):
                index += 1
            starts.append((start, index))
        index += 1
    return starts


def starts_with(line, anchor):
    """True if line starts with anchor and the anchor does not end mid-identifier."""
    rest = line[len(anchor):len(anchor) + 1]
    return line.startswith(anchor) and not (rest.isalnum() or rest in ("_", "$"))


def has_block(lines, anchor):
    return any(starts_with(lines[code], anchor) for _, code in block_starts(lines))


def find_block(lines, anchor, path):
    """Return (start, end) of the block whose first code line starts with anchor."""
    starts = block_starts(lines)
    found = [n for n, (_, code) in enumerate(starts) if starts_with(lines[code], anchor)]
    if len(found) != 1:
        fail(f"anchor {anchor!r} matches {len(found)} blocks in {path}, expected 1")
    n = found[0]
    end = starts[n + 1][0] if n + 1 < len(starts) else len(lines)
    return starts[n][0], end


def js_files():
    text = BUILD.read_text(encoding="utf-8")
    match = JS_FILES_LINE.search(text)
    if not match:
        fail("JS_FILES line not found in scripts/build.py")
    return re.findall(r'ROOT / "([^"]+)"', match.group(1))


def save_js_files(files):
    text = BUILD.read_text(encoding="utf-8")
    listed = ", ".join(f'ROOT / "{path}"' for path in files)
    with open(BUILD, "w", encoding="utf-8", newline="") as file:
        file.write(JS_FILES_LINE.sub(lambda _: f"JS_FILES = [{listed}]", text, count=1))


def apply_slices(plan, files):
    source = plan["source"]
    if source not in files:
        fail(f"{source} is not in JS_FILES")
    lines = read_lines(source)
    cuts = [0]
    for part in plan["files"][1:]:
        start, _ = find_block(lines, part["from"], source)
        if start <= cuts[-1]:
            fail(f"slice {part['file']} starts before the previous slice")
        cuts.append(start)
    cuts.append(len(lines))
    targets = [part["file"] for part in plan["files"]]
    for path, begin, end in zip(targets, cuts, cuts[1:]):
        if path != source and (ROOT / path).exists():
            fail(f"{path} already exists")
        write_lines(path, lines[begin:end])
    if source not in targets:
        (ROOT / source).unlink()
    at = files.index(source)
    return files[:at] + targets + files[at + 1:]


def apply_move(move, files):
    target = move["to"]
    owners = [path for path in files if path != target and has_block(read_lines(path), move["from"])]
    if len(owners) != 1:
        fail(f"anchor {move['from']!r} found in {len(owners)} files, expected 1")
    source = owners[0]
    lines = read_lines(source)
    start, end = find_block(lines, move["from"], source)
    if "through" in move:
        last_start, end = find_block(lines, move["through"], source)
        if last_start < start:
            fail(f"{move['through']!r} comes before {move['from']!r}")
    block = lines[start:end]
    while block and not block[-1].strip():
        block.pop()
    write_lines(source, lines[:start] + lines[end:])

    if target in files:
        existing = read_lines(target)
    else:
        after = move.get("create_after")
        if not after:
            fail(f"{target} is not in JS_FILES; set create_after")
        at = len(files) if after == "last" else files.index(after) + 1
        files = files[:at] + [target] + files[at:]
        existing = []
    newline = newline_of(existing or lines)
    if existing and not existing[-1].endswith("\n"):
        existing[-1] += newline
    if block and not block[-1].endswith("\n"):
        block[-1] += newline
    write_lines(target, existing + ([newline] if existing else []) + block)
    print(f"moved {end - start} lines from {source} to {target}: {move['from']}")
    return files


def main():
    if len(sys.argv) != 2:
        fail("usage: python scripts/split_js.py <plan.json>")
    plan = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    files = js_files()
    if "slices" in plan:
        files = apply_slices(plan["slices"], files)
        print(f"split {plan['slices']['source']} into {len(plan['slices']['files'])} files")
    for move in plan.get("moves", []):
        files = apply_move(move, files)
    save_js_files(files)


if __name__ == "__main__":
    main()
