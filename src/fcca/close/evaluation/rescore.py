"""Score the recorded actions of a past run against the current labels.

    python -m fcca.close.evaluation.rescore results/eval_<run>.json

The files in ``results/`` are what the model answered and are never rewritten.
When a label turns out to contradict the policy, this shows what the same answers
are worth under the corrected label, next to the score the run was recorded with.
No model is called.
"""

from __future__ import annotations

import argparse
import json
from collections import Counter
from pathlib import Path
from typing import Any

from fcca.close.generate_data import HARMLESS_SCENARIOS, SCENARIOS

EXPECTED_ACTION: dict[str, str] = {
    s.key: s.expected_action_category for s in (*SCENARIOS, *HARMLESS_SCENARIOS)
}


def action_scores(cases: list[dict[str, Any]]) -> tuple[int, int]:
    """Correct actions as recorded, and under the current labels."""
    recorded = sum(c["actual_action"] == c["expected_action"] for c in cases)
    current = sum(c["actual_action"] == EXPECTED_ACTION[c["scenario"]] for c in cases)
    return recorded, current


def remaining_errors(cases: list[dict[str, Any]]) -> Counter[tuple[str, str, str]]:
    """Wrong actions under the current labels: (scenario, expected, actual)."""
    return Counter(
        (c["scenario"], EXPECTED_ACTION[c["scenario"]], str(c["actual_action"]))
        for c in cases
        if c["actual_action"] != EXPECTED_ACTION[c["scenario"]]
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Rescore a recorded run without a model call.")
    parser.add_argument("run", type=Path, nargs="+", help="results/eval_*.json")
    for path in parser.parse_args(argv).run:
        data = json.loads(path.read_text(encoding="utf-8"))
        cases = data["cases"]
        recorded, current = action_scores(cases)
        print(f"{data['provider']}:{data['model']}")
        print(f"  action correct: {recorded}/{len(cases)} recorded, {current}/{len(cases)} current")
        for (scenario, expected, actual), n in remaining_errors(cases).most_common():
            print(f"  {n}x {scenario}: expected {expected}, got {actual}")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
