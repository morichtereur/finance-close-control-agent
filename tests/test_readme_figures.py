"""The headline figures in the README must match the recorded runs in results/."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from fcca.close.evaluation.rescore import action_scores

ROOT = Path(__file__).resolve().parent.parent
README = (ROOT / "README.md").read_text(encoding="utf-8")
HAIKU = "bedrock__eu-anthropic-claude-haiku-4-5-20251001-v1-0"
SONNET = "bedrock__eu-anthropic-claude-sonnet-4-5-20250929-v1-0"


def load(name: str) -> dict:
    return json.loads((ROOT / "results" / f"{name}.json").read_text(encoding="utf-8"))


def row(label: str) -> list[str]:
    line = next(line for line in README.splitlines() if line.startswith(f"| {label} |"))
    return [cell.strip().replace("**", "") for cell in line.strip("|").split("|")][1:]


def close_cells(run: dict) -> dict[str, str]:
    m, cases = run["metrics"], run["cases"]
    c = m["confusion"]
    return {
        "Missed escalations": f"{c['fn']} of {c['fn'] + c['tp']}",
        "Escalated without need": f"{c['fp']} of {c['fp'] + c['tn']}",
        "Risk rated correctly": f"{m['risk_accuracy']:.0%}",
        "Action category correct*": f"{action_scores(cases)[1] / len(cases):.0%}",
        "Citations correct": f"{m['citation_accuracy']:.0%}",
        "Median latency": f"{m['median_latency_ms'] / 1000:.1f} s",
        "Cost per case": f"${m['cost_per_case_usd']:.3f}",
    }


@pytest.mark.parametrize(("column", "run"), [(0, HAIKU), (1, SONNET)])
def test_close_table_matches_the_recorded_run(column: int, run: str) -> None:
    for label, expected in close_cells(load(f"eval_{run}")).items():
        assert row(label)[column] == expected, label


def test_invoice_table_matches_the_recorded_run() -> None:
    r = load(f"i2p_evaluation_{SONNET}")
    cleared = f"{r['touchless_rate']:.0%} ({r['tier_counts']['auto_clear']})"
    assert row("Invoices cleared that should not have been") == [str(r["false_auto_post_count"])]
    assert row("Cleared without a person") == [cleared]
    assert row("Invoices that needed a model call") == [str(r["model_calls"])]
    ungrounded = row("Invoices where the model cited a field it was never given")[0]
    assert ungrounded.startswith(f"{r['ungrounded_citation_invoices']},")
