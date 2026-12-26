"""TEST1: no test touches the lost-item ledger (pentaryn-dropbin's world settings `log` and `counter`).

Joe's rule: the ledger is never trimmed. The party-stash teardown and the dropbin golden removed their
own rows by writing back a whole log, which could take a real row with it. Test characters carry
`flags.pentaryn-dropbin.noLedger` instead, so nothing they lose is recorded."""
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
STASH = ROOT / "automation/browser-test/party-stash"
GOLDENS = ROOT / "scripts/foundry/live-goldens"
SOURCES = sorted(p for d in (STASH, GOLDENS) for p in d.rglob("*") if p.suffix in (".js", ".mjs"))
WRITE = re.compile(r"""settings\.set\(\s*([^,]+?)\s*,\s*["'](?:log|counter)["']""")


@pytest.mark.parametrize("path", SOURCES, ids=lambda p: str(p.relative_to(ROOT)))
def test_no_write_to_the_ledger(path):
    text = path.read_text(encoding="utf-8")
    ours = {'"pentaryn-dropbin"', "'pentaryn-dropbin'"}
    if re.search(r"""const MOD = ["']pentaryn-dropbin["']""", text):
        ours.add("MOD")
    assert [m.group(0) for m in WRITE.finditer(text) if m.group(1) in ours] == []


@pytest.mark.parametrize("path", [STASH / "setup.js", GOLDENS / "dropbin.js"], ids=lambda p: p.name)
def test_its_characters_carry_the_mark(path):
    assert "noLedger: true" in path.read_text(encoding="utf-8")
