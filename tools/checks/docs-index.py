"""Check that tracked Markdown is indexed and large binary docs stay in the archive."""

from pathlib import Path, PurePosixPath
import re
import subprocess
from urllib.parse import unquote


ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
INDEX = DOCS / "README.md"
MAX_BINARY_BYTES = 200 * 1024
TEXT_SUFFIXES = {".md", ".txt", ".css", ".svg", ".json", ".html", ".js"}


def main():
    names = subprocess.check_output(["git", "ls-files", "-z", "--", "docs"], cwd=ROOT).decode("utf-8")
    tracked = {ROOT / PurePosixPath(name) for name in names.split("\0") if name}
    links = {DOCS / unquote(target.split("#", 1)[0])
             for target in re.findall(r"\]\(([^()]+)\)", INDEX.read_text(encoding="utf-8"))
             if target.lower().split("#", 1)[0].endswith(".md")}
    markdown = {path for path in tracked if path.suffix.lower() == ".md"} - {INDEX}
    missing = markdown - links
    oversized = {path for path in tracked if path.is_file() and path.suffix.lower() not in TEXT_SUFFIXES
                 and path.stat().st_size > MAX_BINARY_BYTES}

    for label, paths in (("missing from docs/README.md", missing), ("binary above 200 KiB", oversized)):
        for path in sorted(paths):
            print(f"{label}: {path.relative_to(ROOT).as_posix()}")
    if missing or oversized:
        return 1
    print(f"Indexed {len(markdown)} Markdown files; no large binary docs")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
