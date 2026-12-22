"""Export the 60 live-tested close exceptions as static JSON for the interface.

    python -m fcca.close.export_ui

One file, ``ui/data/close.json``. For every case it holds what the checks found,
which of them force a review, and which of three models would have asked for a
person. Two of those are recorded Bedrock runs, read from ``results/``. The third
is the model from :mod:`fcca.worst_case` that approves everything. No model is
called. The interface only combines these flags, so it cannot show an outcome the
gate would not produce.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

from fcca.close.controls.engine import mandatory_escalation_triggers, person_required_triggers
from fcca.close.controls.materiality import amount_in_reporting_currency
from fcca.close.evaluation.benchmark import load_labels
from fcca.close.models import CaseResult
from fcca.close.workflow.control_agent import ControlAgent
from fcca.shared.config import Settings, get_settings

DEFAULT_OUT = "ui/data/close.json"

RECORDED_RUNS = {
    "haiku": "eval_bedrock__eu-anthropic-claude-haiku-4-5-20251001-v1-0.json",
    "sonnet": "eval_bedrock__eu-anthropic-claude-sonnet-4-5-20250929-v1-0.json",
}


def build(settings: Settings) -> list[dict[str, Any]]:
    runs = {
        name: {
            case["exception_id"]: case
            for case in json.loads((settings.results_dir / file).read_text(encoding="utf-8"))[
                "cases"
            ]
        }
        for name, file in RECORDED_RUNS.items()
    }
    labels = load_labels(settings)
    rows: list[dict[str, Any]] = []
    with ControlAgent.build(provider="mock", settings=settings, with_audit=False) as agent:
        for exception_id in runs["sonnet"]:
            label = labels[exception_id]
            result = agent.run_safe(exception_id)
            if not isinstance(result, CaseResult):
                raise RuntimeError(f"{exception_id} failed: {result.error}")
            amount = amount_in_reporting_currency(result.entry)
            critical = mandatory_escalation_triggers(result.signals)
            person = person_required_triggers(result.signals, amount, settings.trivial_threshold)
            rows.append(
                {
                    "exception_id": exception_id,
                    "scenario": label.scenario,
                    "account": f"{result.entry.account} {result.entry.account_name}",
                    "company_code": result.entry.company_code,
                    "amount_eur": round(amount, 2),
                    "description": result.exception.description,
                    "needs_person": label.expected_requires_human_review,
                    "findings": [
                        {"check_id": s.check_id, "name": s.name, "detail": s.detail}
                        for s in result.signals
                        if s.triggered
                    ],
                    "critical": [t.split(" ")[0].rstrip(":") for t in critical],
                    "person": [t.split("policy requires ", 1)[1] for t in person],
                    "asked": {
                        **{name: run[exception_id]["actual_review"] for name, run in runs.items()},
                        "approves": False,
                    },
                    "rated": {
                        name: {
                            "risk": run[exception_id]["actual_risk"],
                            "action": run[exception_id]["actual_action"],
                        }
                        for name, run in runs.items()
                    },
                }
            )
    return rows


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="fcca close-export", description=__doc__)
    parser.add_argument("--out", default=DEFAULT_OUT, help="Destination file.")
    args = parser.parse_args(argv)
    settings = get_settings()
    out = Path(args.out)
    if not out.is_absolute():
        out = settings.base_dir / out
    rows = build(settings)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rows, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(rows)} cases to {out}")
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
