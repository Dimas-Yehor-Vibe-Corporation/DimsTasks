"""Release label shown in Settings, derived from Git tags."""
import re
from subprocess import DEVNULL, CalledProcessError, check_output

MONTHS = ("січ", "лют", "бер", "кві", "тра", "чер", "лип", "сер", "вер", "жов", "лис", "гру")
DEVELOPMENT_LABEL = "Версія розробки"


def release_label(root):
    """Return "0.52.1 від 30 гру" for a tagged commit.

    A commit after the latest release adds the number of later main commits
    (merges), for example "0.52.1+2 від 30 гру", so it never claims to be
    the release itself.
    """
    def git(*args):
        return check_output(["git", *args], cwd=root, text=True, stderr=DEVNULL).strip()

    try:
        tags = git("tag", "--merged", "HEAD", "--sort=-version:refname").splitlines()
        tag = next((tag for tag in tags if re.fullmatch(r"v\d+(?:\.\d+)+", tag)), None)
        if not tag:
            return DEVELOPMENT_LABEL
        later = int(git("rev-list", "--count", "--first-parent", f"refs/tags/{tag}..HEAD"))
        date = git("for-each-ref", "--format=%(creatordate:short)", f"refs/tags/{tag}")
        _year, month, day = map(int, date.split("-"))
        return f"{tag[1:]}{f'+{later}' if later else ''} від {day} {MONTHS[month - 1]}"
    except (OSError, CalledProcessError, ValueError):
        return DEVELOPMENT_LABEL
