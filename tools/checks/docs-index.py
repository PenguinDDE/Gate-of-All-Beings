"""Check that docs Markdown is reachable from docs/README.md, directories have a README, and large binaries stay archived."""

from pathlib import Path, PurePosixPath
import re
import subprocess
from urllib.parse import unquote


ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
INDEX = DOCS / "README.md"
MAX_BINARY_BYTES = 200 * 1024
TEXT_SUFFIXES = {".md", ".txt", ".css", ".svg", ".json", ".html", ".js"}
LINK = re.compile(r"\]\(([^()]+)\)")
DATED = re.compile(r"20\d{6}")


def tracked_docs():
    names = subprocess.check_output(["git", "ls-files", "-z", "--", "docs"], cwd=ROOT).decode("utf-8")
    return {ROOT / PurePosixPath(name) for name in names.split("\0") if name}


def md_links(path):
    for target in LINK.findall(path.read_text(encoding="utf-8")):
        target = unquote(target.strip("<>")).split("#", 1)[0]
        if not target or target.startswith(("http:", "https:", "mailto:", "file:")):
            continue
        if re.match(r"^[A-Za-z]:[/\\]", target) or target.startswith("//"):
            continue
        if target.lower().endswith(".md"):
            target = re.sub(r":\d+$", "", target)
        resolved = (path.parent / target).resolve()
        if resolved.is_relative_to(ROOT):
            yield resolved


def main():
    tracked = tracked_docs()
    markdown = {path for path in tracked if path.suffix.lower() == ".md"}
    missing_links = markdown - {INDEX}
    reachable = {INDEX}
    queue = [INDEX]
    while queue:
        for target in md_links(queue.pop()):
            if target in markdown and target not in reachable:
                reachable.add(target)
                queue.append(target)
    unreachable = missing_links - reachable

    broken = set()
    for path in sorted(markdown):
        for target in md_links(path):
            if target.suffix.lower() == ".md" and not target.exists():
                broken.add((path, target))

    missing_readme = {path.parent for path in markdown if path != INDEX
                      and path.parent != DOCS and not (path.parent / "README.md").is_file()}
    dated = {path for path in markdown
             if DATED.search(path.name) and path.relative_to(DOCS).parts[:1] not in {("changelog",), ("archive",)}}
    oversized = {path for path in tracked if path.is_file() and path.suffix.lower() not in TEXT_SUFFIXES
                 and path.stat().st_size > MAX_BINARY_BYTES}

    problems = (
        ("unreachable from docs/README.md", unreachable),
        ("missing directory README", missing_readme),
        ("dated outside changelog/archive", dated),
        ("binary above 200 KiB", oversized),
    )
    for label, paths in problems:
        for path in sorted(paths):
            print(f"{label}: {path.relative_to(ROOT).as_posix()}")
    for path, target in sorted(broken):
        print(f"broken link: {path.relative_to(ROOT).as_posix()} -> {target.as_posix()}")
    if any(paths for _, paths in problems) or broken:
        return 1
    print(f"Indexed {len(markdown)} Markdown files; directories and binary sizes OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
