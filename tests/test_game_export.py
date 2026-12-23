"""The "Would you pay this invoice?" page must show what the pipeline decided."""

from __future__ import annotations

import json
from pathlib import Path

from fcca.i2p.export_game import build
from fcca.shared.config import Settings

ROOT = Path(__file__).resolve().parent.parent
GAME = json.loads((ROOT / "ui/data/game.json").read_text(encoding="utf-8"))
QUEUE = {
    row["invoice_id"]: row
    for row in json.loads((ROOT / "ui/data/queue.json").read_text(encoding="utf-8"))
}


def test_the_file_is_up_to_date(settings: Settings) -> None:
    labels = json.loads(settings.i2p_labels_path.read_text(encoding="utf-8"))
    assert build(ROOT / "ui/data", labels) == GAME


def test_the_agent_verdicts_are_the_recorded_ones() -> None:
    for case in GAME["cases"]:
        assert case["agent"]["pays"] == (QUEUE[case["invoice_id"]]["tier"] == "auto_clear")


def test_the_page_shows_a_needless_stop_too() -> None:
    """The agent is overcautious. A page on which it wins every round would hide that."""
    needless = [c for c in GAME["cases"] if c["should_pay"] and not c["agent"]["pays"]]
    assert [c["invoice_id"] for c in needless] == ["INV-00180"]
    assert not [c for c in GAME["cases"] if c["agent"]["pays"] and not c["should_pay"]]


def test_the_duplicate_can_be_spotted() -> None:
    case = next(c for c in GAME["cases"] if c["invoice_id"] == "INV-00029")
    assert any(e["gross"] == case["invoice"]["gross"] for e in case["earlier"])
