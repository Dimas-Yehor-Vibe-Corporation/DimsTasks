"""Check that a change only moved JavaScript code between files and changed nothing else.

Usage:
    python scripts/check_pure_move.py [--mode strict|moved] [BASE] [HEAD]

BASE defaults to origin/main. HEAD defaults to the working tree; give a commit or
branch to check that instead. Sources are read as they are, byte for byte; nothing
is stripped or normalized.

Both modes require:
- scripts/build.py unchanged apart from the JS_FILES list;
- the HTML and CSS sources unchanged;
- every JS file of HEAD compiles on its own (`node --check`), so no cut ended up
  inside a string, template literal, or block.

--mode strict (default): the JS files of HEAD, joined in JS_FILES order without
    separators, must be byte-identical to the JS files of BASE joined the same way.
    Use it when files were only cut into consecutive parts (split_js.py "slices").
    The build only adds a blank line between files, so a pass means the app
    behaves exactly as before.
--mode moved: HEAD must contain the same top-level blocks as BASE, each one
    byte-identical including its blank lines and trailing spaces, in any order and
    any file. Every block that moved, and every block that got a new neighbour, must
    compile on its own, which catches a block boundary found inside a multi-line
    string. Use it when blocks changed their place (split_js.py "moves"). It also
    warns about two risks a reorder can create:
    - a top-level statement now runs before a let/const it mentions, which throws
      at startup (temporal dead zone);
    - two listeners for the same element and event swapped their order.
    Warnings fail the check; review them and pass --allow-warnings if they are safe.
"""

import argparse
import json
import re
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from split_js import JS_FILES_LINE, block_starts  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DECLARATION = re.compile(r"^(?:let|const|var)\s+([A-Za-z_$][\w$]*)")
LISTENER = re.compile(r"^(.+?)\.addEventListener\(\s*([\"'][^\"']+[\"'])")
FUNCTION = re.compile(r"^(?:async\s+)?function\b")


class Snapshot:
    """Sources of one revision, read through git or from the working tree."""

    def __init__(self, ref):
        self.ref = ref
        self.build = self.read("scripts/build.py")
        self.js_files = re.findall(r'ROOT / "([^"]+)"', JS_FILES_LINE.search(self.build).group(1))
        other = re.findall(r'ROOT / "(src/(?:css|html)/[^"]+)"', self.build)
        self.other = {path: self.read(path) for path in other}
        self.js = [(path, self.read(path)) for path in self.js_files]

    def read(self, path):
        if self.ref is None:
            with open(ROOT / path, encoding="utf-8", newline="") as file:
                return file.read()
        raw = subprocess.run(["git", "show", f"{self.ref}:{path}"], cwd=ROOT, check=True, capture_output=True).stdout
        return raw.decode("utf-8")

    def build_without_js_files(self):
        return JS_FILES_LINE.sub("JS_FILES = [...]", self.build, count=1)


def blocks(text):
    """Top-level blocks of one file exactly as split_js.py moves them, blank lines included."""
    lines = text.splitlines(keepends=True)
    starts = [start for start, _ in block_starts(lines)]
    if not starts or starts[0] != 0:
        starts.insert(0, 0)  # keep anything above the first block, such as indented code
    return ["".join(lines[start:end]) for start, end in zip(starts, starts[1:] + [len(lines)]) if start < end]


def moved_blocks(base_js, head_js):
    """Head blocks whose preceding block differs from base: moved blocks and their new neighbours."""
    before = {}
    for _, text in base_js:
        previous = None
        for block in blocks(text):
            before.setdefault(block, set()).add(previous)
            previous = block
    result = []
    for _, text in head_js:
        previous = None
        for block in blocks(text):
            if previous not in before.get(block, set()):
                result.append(block)
            previous = block
    return result


BLOCK_CHECK = """
const vm = require("node:vm");
const blocks = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
for (const [n, code] of blocks.entries()) {
  try { new vm.Script(code); } catch (error) { console.log(n + " " + error.message); }
}
"""


def block_compile_errors(items):
    """Errors for blocks that do not compile on their own, such as half of a template literal."""
    if not items:
        return []
    result = subprocess.run(["node", "-e", BLOCK_CHECK], input=json.dumps(items), capture_output=True,
                            text=True, check=True)
    errors = []
    for line in result.stdout.splitlines():
        n, message = line.split(" ", 1)
        first = items[int(n)].strip().splitlines()[0][:100]
        errors.append(f"moved block does not compile on its own ({message}): {first}")
    return errors


def compare_strict(base_js, head_js):
    """Errors if the joined JS of head differs in any byte from the joined JS of base."""
    base = "".join(text for _, text in base_js)
    head = "".join(text for _, text in head_js)
    if base == head:
        return []
    at = next((n for n, pair in enumerate(zip(base, head)) if pair[0] != pair[1]), min(len(base), len(head)))
    return [f"joined JS differs at line {base.count(chr(10), 0, at) + 1} of the joined base sources"]


def compare_moved(base_js, head_js):
    """Errors for blocks that exist only in base or only in head."""
    base = Counter(block for _, text in base_js for block in blocks(text))
    head = Counter(block for _, text in head_js for block in blocks(text))
    errors = []
    for block in list(base - head)[:10]:
        errors.append(f"block removed or changed: {block.splitlines()[0][:100]}")
    for block in list(head - base)[:10]:
        errors.append(f"block added or changed: {block.splitlines()[0][:100]}")
    return errors


def keyed(js):
    """Blocks in script order, keyed by their first code line and its occurrence number."""
    seen = Counter()
    keys = []
    for _, text in js:
        for block in blocks(text):
            lines = block.splitlines() or [""]
            code = next((line for line in lines if line.strip() and not line.startswith("//")), lines[0])
            seen[code] += 1
            keys.append(((code, seen[code]), block))
    return keys


def reorder_warnings(base_js, head_js):
    base = keyed(base_js)
    head = keyed(head_js)
    base_pos = {key: n for n, (key, _) in enumerate(base)}
    head_pos = {key: n for n, (key, _) in enumerate(head)}
    warnings = []

    for decl_key, _ in head:
        match = DECLARATION.match(decl_key[0])
        if not match:
            continue
        name = re.compile(rf"(?<![\w$.]){re.escape(match.group(1))}(?![\w$])")
        for key, text in head:
            if key == decl_key or FUNCTION.match(key[0]):
                continue
            now_before = head_pos[key] < head_pos[decl_key]
            was_before = base_pos.get(key, -1) < base_pos.get(decl_key, -1)
            if now_before and not was_before and name.search(text):
                warnings.append(f"runs before its let/const {match.group(1)!r} now: {key[0][:100]}")

    listeners = {}
    for key, _ in head:
        match = LISTENER.match(key[0])
        if match:
            listeners.setdefault(match.groups(), []).append(key)
    for (element, event), keys in listeners.items():
        order = [base_pos.get(key, -1) for key in keys]
        if order != sorted(order):
            warnings.append(f"listeners for {element} {event} changed order")
    return warnings


def compile_errors(js):
    """Errors from `node --check` for each file compiled on its own."""
    errors = []
    with tempfile.TemporaryDirectory() as temp:
        for path, text in js:
            target = Path(temp) / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text, encoding="utf-8", newline="")
            result = subprocess.run(["node", "--check", str(target)], capture_output=True, text=True)
            if result.returncode:
                lines = result.stderr.strip().splitlines() or ["unknown error"]
                errors.append(f"{path} does not compile on its own: {lines[-1]}")
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("base", nargs="?", default="origin/main")
    parser.add_argument("head", nargs="?")
    parser.add_argument("--mode", choices=["strict", "moved"], default="strict")
    parser.add_argument("--allow-warnings", action="store_true")
    args = parser.parse_args()

    base, head = Snapshot(args.base), Snapshot(args.head)
    errors = []
    if base.build_without_js_files() != head.build_without_js_files():
        errors.append("scripts/build.py changed outside JS_FILES")
    if base.other != head.other:
        errors.append("HTML or CSS sources changed")
    errors += compile_errors(head.js)
    warnings = []
    if args.mode == "strict":
        errors += compare_strict(base.js, head.js)
    else:
        moved_errors = compare_moved(base.js, head.js)
        moved_errors += block_compile_errors(moved_blocks(base.js, head.js))
        errors += moved_errors
        if not moved_errors:
            warnings = reorder_warnings(base.js, head.js)

    head_name = args.head or "working tree"
    for message in errors:
        print(f"ERROR: {message}")
    for message in warnings:
        print(f"WARNING: {message}")
    if errors or (warnings and not args.allow_warnings):
        print(f"FAILED: {args.base} -> {head_name} is not a pure move ({args.mode})")
        sys.exit(1)
    print(f"OK: {args.base} -> {head_name} is a pure move ({args.mode}, {len(head.js)} JS files)")


if __name__ == "__main__":
    main()
