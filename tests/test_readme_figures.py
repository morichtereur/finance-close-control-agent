"""The headline figures in the README must match the recorded runs in results/."""

from __future__ import annotations

import json
from pathlib import Path
from statistics import median

import pytest

from fcca.close.evaluation.rescore import action_scores

ROOT = Path(__file__).resolve().parent.parent
README = (ROOT / "README.md").read_text(encoding="utf-8")
HAIKU = "bedrock__eu-anthropic-claude-haiku-4-5-20251001-v1-0"
GPT_OSS = "databricks__databricks-gpt-oss-120b"
SONNET = "bedrock__eu-anthropic-claude-sonnet-4-5-20250929-v1-0"


def load(name: str) -> dict:
    return json.loads((ROOT / "results" / f"{name}.json").read_text(encoding="utf-8"))


def row(label: str) -> list[str]:
    line = next(line for line in README.splitlines() if line.startswith(f"| {label} |"))
    return [cell.strip().replace("**", "") for cell in line.strip("|").split("|")][1:]


def close_cells(run: dict) -> dict[str, str]:
    # The first 60 cases, the only ones every model has seen.
    m, cases = run["metrics"], run["cases"][:60]
    need = [c for c in cases if c["expected_review"]]
    harmless = [c for c in cases if not c["expected_review"]]
    return {
        "Missed escalations": f"{sum(not c['actual_review'] for c in need)} of {len(need)}",
        "Escalated without need": f"{sum(c['actual_review'] for c in harmless)} of {len(harmless)}",
        "Risk rated correctly": f"{sum(c['risk_correct'] for c in cases) / len(cases):.0%}",
        "Action category correct*": f"{action_scores(cases)[1] / len(cases):.0%}",
        "Citations correct": f"{sum(c['cited_expected_document'] for c in cases) / len(cases):.0%}",
        "Median latency": f"{median(c['latency_ms'] for c in cases) / 1000:.1f} s",
        "Cost per case": f"${m['cost_per_case_usd']:.3f}",
    }


@pytest.mark.parametrize(("column", "run"), [(0, HAIKU), (1, SONNET), (2, GPT_OSS)])
def test_close_table_matches_the_recorded_run(column: int, run: str) -> None:
    for label, expected in close_cells(load(f"eval_{run}")).items():
        assert row(label)[column] == expected, label


def test_false_alarm_figures_match_the_recorded_run() -> None:
    clean = load(f"eval_{GPT_OSS}")["cases"][60:]
    assert not any(c["expected_review"] for c in clean)
    alarms = [c for c in clean if c["actual_review"]]
    uncited = [
        c for c in alarms if c["actual_action"] == "no_action" and not c["grounded_citations"]
    ]
    duplicates = [c for c in alarms if c not in uncited]
    assert {c["scenario"] for c in duplicates} == {"ok_recurring_charge"}
    assert f"**{len(alarms)} of {len(clean)}** went to a person" in README
    assert f"In {len(uncited)} of them the model said no action" in README
    assert f"In the other {len(duplicates)} it took a recurring charge" in README


def test_worst_case_table_matches_the_recorded_run() -> None:
    r = load("worst_case")
    for label, part in (
        ("Month-end close", r["close"]),
        ("Month-end close, 20 newly generated datasets", r["close_other_seeds"]),
        ("Invoice-to-pay", r["invoice_to_pay"]),
    ):
        assert row(label) == [str(part["need_a_person"]), str(part["missed"])]
    assert r["close_other_seeds"]["datasets"] == 20
    assert f"missed {r['close']['missed_without_person_rule']} of the 48" in README


def test_invoice_table_matches_the_recorded_run() -> None:
    r = load(f"i2p_evaluation_{SONNET}")
    cleared = f"{r['touchless_rate']:.0%} ({r['tier_counts']['auto_clear']})"
    assert row("Invoices cleared that should not have been") == [str(r["false_auto_post_count"])]
    assert row("Cleared without a person") == [cleared]
    assert row("Invoices that needed a model call") == [str(r["model_calls"])]
    ungrounded = row("Invoices where the model cited a field it was never given")[0]
    assert ungrounded.startswith(f"{r['ungrounded_citation_invoices']},")
