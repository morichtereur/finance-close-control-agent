"""Nothing that needs a person may depend on the model asking for one."""

from __future__ import annotations

import pytest

from fcca.close.controls import journal_checks as jc
from fcca.close.controls.engine import person_required_triggers
from fcca.close.controls.reconciliation import (
    check_reconciliation_difference,
    check_reconciliation_status,
)
from fcca.shared.config import Settings
from fcca.worst_case import close_other_seed, close_worst_case, i2p_worst_case
from tests.conftest import make_entry


def test_close_misses_nothing_when_the_model_clears_everything(settings: Settings) -> None:
    result = close_worst_case(settings)
    assert result["need_a_person"] > 0
    assert result["missed_ids"] == []


def test_the_person_rule_is_what_closes_the_gap(settings: Settings) -> None:
    """Without it some cases would pass, so the test above is not empty."""
    assert close_worst_case(settings)["missed_without_person_rule"] > 0


def test_the_model_can_still_clear_harmless_cases(settings: Settings) -> None:
    """A gate that sends everything to a person would also miss nothing."""
    result = close_worst_case(settings)
    assert result["harmless_reviewed"] < result["harmless"] / 4


@pytest.mark.parametrize("seed", [101, 102])
def test_the_rule_holds_on_data_it_was_not_written_for(settings: Settings, seed: int) -> None:
    assert close_other_seed(settings, seed)["missed_ids"] == []


def test_invoices_miss_nothing_when_the_model_clears_everything(settings: Settings) -> None:
    result = i2p_worst_case(settings)
    assert result["need_a_person"] > 0
    assert result["missed"] == 0


def test_a_late_posting_needs_a_person_unless_it_is_trivial(settings: Settings) -> None:
    late = make_entry(document_date="2026-07-01")
    signals = [jc.check_posting_timeliness(late, settings)]
    trivial = settings.trivial_threshold
    assert person_required_triggers(signals, trivial, trivial)
    assert person_required_triggers(signals, trivial - 0.01, trivial) == []
    assert person_required_triggers(signals, None, trivial), "an unknown amount is not trivial"


def test_an_open_reconciliation_needs_a_person_at_any_amount(settings: Settings) -> None:
    record = {"status": "open", "difference": 6_000.0, "days_open": 3, "reviewer": ""}
    entry = make_entry(account="113000")
    signals = [
        check_reconciliation_status(entry, record, settings),
        check_reconciliation_difference(entry, record, settings),
    ]
    assert len(person_required_triggers(signals, 1.0, settings.trivial_threshold)) == 2
