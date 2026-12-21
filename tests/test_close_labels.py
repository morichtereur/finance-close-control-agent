"""The harmless cases must really be harmless, and past runs must stay comparable."""

from __future__ import annotations

import json
from pathlib import Path

from fcca.close.analytics import CloseAnalytics
from fcca.close.controls.engine import run_controls, to_close_exception, to_journal_entry
from fcca.close.evaluation.benchmark import load_labels
from fcca.close.evaluation.rescore import action_scores
from fcca.close.generate_data import HARMLESS_SCENARIOS, SCENARIOS
from fcca.shared.config import Settings

RESULTS = Path(__file__).resolve().parent.parent / "results"


def test_no_check_fires_on_a_harmless_case_except_the_one_it_is_about(settings: Settings) -> None:
    harmless = {s.key for s in HARMLESS_SCENARIOS}
    cases = [label for label in load_labels(settings).values() if label.scenario in harmless]
    assert len(cases) == settings.n_harmless_exceptions
    with CloseAnalytics(settings) as analytics:
        for label in cases:
            exception = to_close_exception(analytics.exception(label.exception_id))
            entry = to_journal_entry(analytics.journal_entry(exception.journal_id))
            signals = run_controls(entry, exception, analytics, settings)
            fired = {s.check_id for s in signals if s.triggered}
            expected = {"CHK-05"} if label.scenario == "ok_out_of_hours_midsize" else set()
            assert fired == expected, (label.exception_id, label.scenario)


def test_recorded_runs_line_up_with_the_first_sixty_cases() -> None:
    for path in RESULTS.glob("eval_bedrock__*.json"):
        cases = json.loads(path.read_text(encoding="utf-8"))["cases"]
        planned = [SCENARIOS[i % len(SCENARIOS)].key for i in range(len(cases))]
        assert [case["scenario"] for case in cases[:60]] == planned[:60]


def test_rescoring_changes_the_label_and_not_the_answer() -> None:
    cases = [
        {
            "scenario": "duplicate_posting",
            "expected_action": "propose_correcting_entry",
            "actual_action": "escalate_to_financial_controller",
        },
        {
            "scenario": "compliant_flagged",
            "expected_action": "no_action",
            "actual_action": "route_to_preparer",
        },
    ]
    assert action_scores(cases) == (0, 1)
