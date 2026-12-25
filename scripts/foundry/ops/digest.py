"""The content digest of an installed module folder, shared by module-sync (the stamp it writes,
python-tooling-10) and the updater's drift report (python-tooling-9) — one ignore list for both.

Stdlib only: the unattended updater imports it."""

from __future__ import annotations

import hashlib
from pathlib import Path

#: written into every installed copy by `ops.modules.install`; never part of a digest
SYNC_STAMP = ".pentaryn-sync.json"

#: top-level folders of a module that `install` leaves in the repo; never part of a digest, so a
#: change to tests alone is no drift, and an install from before 2026-12-25 (which has test/) is none
NOT_INSTALLED = ("test",)


def tree_digest(root: Path, *, ignore: tuple[str, ...] = (SYNC_STAMP,)) -> str:
    """sha256 over every file's folder-relative path and bytes, in path order.

    `ignore` names top-level files left out — the sync stamp — and `NOT_INSTALLED` the top-level
    folders, so a repo folder and the copy installed from it digest the same."""
    h = hashlib.sha256()
    files = [p for p in root.rglob("*") if p.is_file()]
    for p in sorted(files, key=lambda q: q.relative_to(root).as_posix()):
        rel = p.relative_to(root).as_posix()
        if rel in ignore or rel.split("/", 1)[0] in NOT_INSTALLED:
            continue
        h.update(rel.encode("utf-8") + b"\0")
        h.update(p.read_bytes())
        h.update(b"\0")
    return f"sha256:{h.hexdigest()}"
