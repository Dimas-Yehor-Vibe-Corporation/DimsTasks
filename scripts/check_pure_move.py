"""Check that a change only moved JavaScript code and changed nothing else in dist/.

Usage:
    python scripts/check_pure_move.py [--mode strict|moved] [BASE] [HEAD]

BASE defaults to origin/main. HEAD defaults to the working tree; give a commit or
branch to check that instead. Both are built with their own scripts/build.py.

--mode strict (default): the joined script must be identical apart from blank lines.
    Use it when files were only cut into consecutive parts (split_js.py "slices").
    A pass means the app behaves exactly as before.
--mode moved: the script must contain the same lines, in any order. Use it when
    blocks changed their place (split_js.py "moves"). It also warns about two
    risks a reorder can create:
    - a top-level statement now runs before a let/const it mentions, which throws
      at startup (temporal dead zone);
    - two listeners for the same element and event swapped their order.
    Warnings fail the check; review them and pass --allow-warnings if they are safe.

In both modes the inlined HTML and CSS must be identical. The build id and the
service worker cache name change with any edit, so they are not compared.
"""

import argparse
import re
import subprocess
import sys
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CLOSING = ("}", ")", "]")
DECLARATION = re.compile(r"^(?:let|const|var)\s+([A-Za-z_$][\w$]*)")
LISTENER = re.compile(r"^(.+?)\.addEventListener\(\s*([\"'][^\"']+[\"'])")


def git(*args, cwd=ROOT):
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True).stdout


def build(tree):
    subprocess.run([sys.executable, str(tree / "scripts/build.py")], check=True, capture_output=True)
    html = (tree / "dist/index.html").read_text(encoding="utf-8")
    style = html[html.index("<style>"):html.index("</style>")]
    body = html[html.index("<body>"):html.rindex("\n<script>\n")]
    script = html[html.rindex("\n<script>\n"):html.rindex("\n</script>")]
    return style, body, script


def build_ref(ref):
    if ref is None:
        return build(ROOT)
    with tempfile.TemporaryDirectory() as temp:
        tree = Path(temp) / "tree"
        git("worktree", "add", "--detach", str(tree), ref)
        try:
            return build(tree)
        finally:
            git("worktree", "remove", "--force", str(tree))


def code_lines(script):
    return [line.rstrip() for line in script.split("\n") if line.strip()]


def blocks(lines):
    """Top-level blocks as (first line, text) in script order."""
    result = []
    for line in lines:
        if not line[0].isspace() and not line.startswith(CLOSING) and not line.startswith("//"):
            result.append([line, []])
        if result:
            result[-1][1].append(line)
    return [(first, "\n".join(body)) for first, body in result]


def keyed(items):
    """Give repeated first lines an occurrence number so every block has a unique key."""
    seen = Counter()
    keys = []
    for first, text in items:
        seen[first] += 1
        keys.append(((first, seen[first]), text))
    return keys


def reorder_warnings(base_lines, head_lines):
    base = keyed(blocks(base_lines))
    head = keyed(blocks(head_lines))
    base_pos = {key: n for n, (key, _) in enumerate(base)}
    head_pos = {key: n for n, (key, _) in enumerate(head)}
    warnings = []

    for decl_key, _ in head:
        match = DECLARATION.match(decl_key[0])
        if not match:
            continue
        name = re.compile(rf"(?<![\w$.]){re.escape(match.group(1))}(?![\w$])")
        for key, text in head:
            if key == decl_key or re.match(r"^(?:async\s+)?function\b", key[0]):
                continue
            now_before = head_pos[key] < head_pos[decl_key]
            was_before = base_pos.get(key, -1) < base_pos.get(decl_key, -1)
            if now_before and not was_before and name.search(text):
                warnings.append(f"runs before its let/const {match.group(1)!r} now: {key[0]}")

    listeners = {}
    for key, _ in head:
        match = LISTENER.match(key[0])
        if match:
            listeners.setdefault(match.groups(), []).append(key)
    for (element, event), keys in listeners.items():
        if [base_pos.get(key, -1) for key in keys] != sorted(base_pos.get(key, -1) for key in keys):
            warnings.append(f"listeners for {element} {event} changed order")
    return warnings


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("base", nargs="?", default="origin/main")
    parser.add_argument("head", nargs="?")
    parser.add_argument("--mode", choices=["strict", "moved"], default="strict")
    parser.add_argument("--allow-warnings", action="store_true")
    args = parser.parse_args()

    base_style, base_body, base_script = build_ref(args.base)
    head_style, head_body, head_script = build_ref(args.head)
    base_lines, head_lines = code_lines(base_script), code_lines(head_script)
    errors = []
    if base_style != head_style:
        errors.append("inlined CSS differs")
    if base_body != head_body:
        errors.append("inlined HTML differs")

    if args.mode == "strict":
        if base_lines != head_lines:
            at = next((n for n, pair in enumerate(zip(base_lines, head_lines)) if pair[0] != pair[1]),
                      min(len(base_lines), len(head_lines)))
            errors.append(f"script differs at code line {at + 1}")
        warnings = []
    else:
        missing = Counter(base_lines) - Counter(head_lines)
        added = Counter(head_lines) - Counter(base_lines)
        for line in list(missing)[:10]:
            errors.append(f"line removed or changed: {line.strip()[:100]}")
        for line in list(added)[:10]:
            errors.append(f"line added or changed: {line.strip()[:100]}")
        warnings = reorder_warnings(base_lines, head_lines) if not (missing or added) else []

    head_name = args.head or "working tree"
    for message in errors:
        print(f"ERROR: {message}")
    for message in warnings:
        print(f"WARNING: {message}")
    if errors or (warnings and not args.allow_warnings):
        print(f"FAILED: {args.base} -> {head_name} is not a pure move ({args.mode})")
        sys.exit(1)
    print(f"OK: {args.base} -> {head_name} is a pure move ({args.mode}, {len(head_lines)} code lines)")


if __name__ == "__main__":
    main()
