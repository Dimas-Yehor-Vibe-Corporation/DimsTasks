"""Regression tests for check_pure_move.py: python -m unittest discover -s scripts"""

import unittest

from check_pure_move import (block_compile_errors, blocks, compare_moved, compare_strict, compile_errors,
                             moved_blocks, reorder_warnings)

BASE = (
    "let count = 0;\r\n"
    "function render() {\r\n"
    "  return `a\r\n"
    "\r\n"
    "b  `;\r\n"
    "}\r\n"
    "\r\n"
    "button.addEventListener(\"click\", render);\r\n"
)


def files(*texts):
    return [(f"src/js/part-{n}.js", text) for n, text in enumerate(texts)]


class StrictMode(unittest.TestCase):
    def test_consecutive_parts_pass(self):
        cut = BASE.index("button")
        self.assertEqual(compare_strict(files(BASE), files(BASE[:cut], BASE[cut:])), [])

    def test_blank_line_inside_template_literal_fails(self):
        changed = BASE.replace("`a\r\n\r\nb", "`a\r\nb")
        self.assertTrue(compare_strict(files(BASE), files(changed)))

    def test_trailing_space_inside_template_literal_fails(self):
        changed = BASE.replace("b  `", "b`")
        self.assertTrue(compare_strict(files(BASE), files(changed)))

    def test_cut_inside_template_literal_does_not_compile(self):
        cut = BASE.index("\r\nb  `") + 2
        self.assertTrue(compile_errors(files(BASE[:cut], BASE[cut:])))


class MovedMode(unittest.TestCase):
    def test_reordered_blocks_pass(self):
        parts = blocks(BASE)
        moved = files("".join([parts[-1], *parts[:-1]]))
        self.assertEqual(compare_moved(files(BASE), moved), [])
        self.assertEqual(block_compile_errors(moved_blocks(files(BASE), moved)), [])

    def test_moving_half_of_a_template_literal_fails(self):
        parts = blocks(BASE)
        # "b  `;" sits in column 0 inside the template literal, so it looks like a block start.
        half = next(n for n, part in enumerate(parts) if part.startswith("b  `"))
        head = files("".join(parts[:half] + parts[half + 1:]), parts[half])
        self.assertEqual(compare_moved(files(BASE), head), [])
        self.assertTrue(block_compile_errors(moved_blocks(files(BASE), head)))

    def test_blank_line_inside_template_literal_fails(self):
        changed = BASE.replace("`a\r\n\r\nb", "`a\r\nb")
        self.assertTrue(compare_moved(files(BASE), files(changed)))

    def test_trailing_space_inside_template_literal_fails(self):
        changed = BASE.replace("b  `", "b`")
        self.assertTrue(compare_moved(files(BASE), files(changed)))

    def test_changed_line_fails(self):
        self.assertTrue(compare_moved(files(BASE), files(BASE.replace("count = 0", "count = 1"))))

    def test_code_above_first_block_is_compared(self):
        self.assertTrue(compare_moved(files("  x();\r\n" + BASE), files(BASE)))

    def test_statement_moved_above_its_let_warns(self):
        base = "let total = 0;\r\nconsole.log(total);\r\n"
        head = "console.log(total);\r\nlet total = 0;\r\n"
        self.assertEqual(compare_moved(files(base), files(head)), [])
        self.assertTrue(reorder_warnings(files(base), files(head)))

    def test_swapped_listeners_warn(self):
        base = "a.addEventListener(\"click\", one);\r\na.addEventListener(\"click\", two);\r\n"
        head = "a.addEventListener(\"click\", two);\r\na.addEventListener(\"click\", one);\r\n"
        self.assertTrue(reorder_warnings(files(base), files(head)))


if __name__ == "__main__":
    unittest.main()
