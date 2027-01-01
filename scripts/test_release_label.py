import os
import subprocess
import tempfile
import unittest

from release_label import DEVELOPMENT_LABEL, release_label


class ReleaseLabelTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = folder.name
        self.git("init", "-q", "-b", "main")
        self.commit("2026-12-29")

    def git(self, *args, date="2026-12-30"):
        stamp = f"{date}T12:00:00+0200"
        env = {**os.environ, "GIT_AUTHOR_DATE": stamp, "GIT_COMMITTER_DATE": stamp}
        subprocess.run(["git", "-c", "user.name=Test", "-c", "user.email=test@example.com",
                        "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", *args],
                       cwd=self.root, env=env, check=True, capture_output=True)

    def commit(self, date):
        self.git("commit", "-q", "--allow-empty", "-m", "change", date=date)

    def test_without_release(self):
        self.assertEqual(release_label(self.root), DEVELOPMENT_LABEL)
        self.git("tag", "vnext")
        self.assertEqual(release_label(self.root), DEVELOPMENT_LABEL)

    def test_outside_git(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(release_label(folder), DEVELOPMENT_LABEL)

    def test_lightweight_tag_uses_commit_date(self):
        self.git("tag", "v0.52.0")
        self.assertEqual(release_label(self.root), "0.52.0 від 29 гру")

    def test_annotated_tag_uses_tag_date(self):
        self.git("tag", "-a", "v0.52.1", "-m", "release", date="2027-01-02")
        self.assertEqual(release_label(self.root), "0.52.1 від 2 січ")

    def test_highest_version_wins(self):
        self.git("tag", "v0.9.0")
        self.git("tag", "v0.10.0")
        self.assertEqual(release_label(self.root), "0.10.0 від 29 гру")

    def test_later_merge_is_counted_once(self):
        self.git("tag", "v0.52.0")
        self.git("checkout", "-q", "-b", "feature")
        self.commit("2026-12-30")
        self.commit("2026-12-30")
        self.git("checkout", "-q", "main")
        self.git("merge", "-q", "--no-ff", "-m", "merge", "feature")
        self.assertEqual(release_label(self.root), "0.52.0+1 від 29 гру")


if __name__ == "__main__":
    unittest.main()
