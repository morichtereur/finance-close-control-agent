"""The month-end close page must show the same outcomes as the recorded results."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
CASES: list[dict[str, Any]] = json.loads((ROOT / "ui/data/close.json").read_text(encoding="utf-8"))


def reviewed(case: dict[str, Any], model: str, *, now: bool) -> bool:
    return bool(case["critical"] or (now and case["person"]) or case["asked"][model])


def missed(model: str, *, now: bool) -> int:
    return sum(c["needs_person"] and not reviewed(c, model, now=now) for c in CASES)


def test_the_page_agrees_with_the_worst_case_run() -> None:
    worst = json.loads((ROOT / "results/worst_case.json").read_text(encoding="utf-8"))["close"]
    assert missed("approves", now=False) == worst["missed_without_person_rule"]
    assert missed("approves", now=True) == worst["missed"]
    harmless = [c for c in CASES if not c["needs_person"]]
    assert sum(reviewed(c, "approves", now=True) for c in harmless) == worst["harmless_reviewed"]


def test_the_new_rule_changes_nothing_in_the_recorded_live_runs() -> None:
    """The docs claim this, and the README table relies on it."""
    for model in ("haiku", "sonnet"):
        assert [reviewed(c, model, now=True) for c in CASES] == [c["asked"][model] for c in CASES]
