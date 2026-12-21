# Evaluation in detail

Every figure comes from a file in [`results/`](../results). The [README](../README.md) shows the summary.

## Evaluation

### Invoice-to-pay

334 invoices, both MM (PO-based) and FI (non-PO), each generated from a named scenario whose expected outcome was
known before the engine saw it. Measured with the mock provider under the shipped configuration:

| | stub | Sonnet 4.5 (live, eu-central-1) |
|---|---|---|
| invoices | 334 | 334 |
| touchless rate (`auto_clear`) | **0.234** (78) | **0.234** (78) |
| `propose_and_approve` | 0.494 (165) | 0.494 (165) |
| `escalate` | 0.272 (91) | 0.272 (91) |
| **false auto-post count** | **0** | **0** |
| exact agreement with expected outcome | 1.000 | 1.000 |
| model calls | 114 — exactly the exception count | 114 |
| mean confidence | 0.845 | 0.925 |
| invoices citing evidence they were not given | 0 | **15** |
| wall clock | — | 9m44s |

| class | actual | rate | precision | recall |
|---|---|---|---|---|
| no_exception | 220 | 65.9% | 1.000 | 1.000 |
| missing_or_delayed_goods_receipt | 32 | 9.6% | 1.000 | 1.000 |
| price_variance | 24 | 7.2% | 1.000 | 1.000 |
| gl_account_missing | 16 | 4.8% | 1.000 | 1.000 |
| cost_center_missing | 16 | 4.8% | 1.000 | 1.000 |
| duplicate_invoice | 14 | 4.2% | 1.000 | 1.000 |
| bank_details_mismatch | 12 | 3.6% | 1.000 | 1.000 |
| quantity_variance | 0 | — | n/a | n/a |

**The last row is the one a live model produced and the stub could not.** In 15 of 114 assessments,
Sonnet cited an invoice field it had not been given. Those citations were stripped before the assessment
was used — the same control the close module applies to policy citations — so no routing decision rested
on them, and the routing is identical to the stub's down to the invoice: same tiers, same counts, same
zero false auto-posts. Classification was unaffected too.

That is worth stating plainly because an earlier version of this table reported the zero as a property of
the system. It was a property of the stub. A rule engine cites only what it was handed; a model
occasionally reaches for a field it expects to exist. The check that catches it is code, which is why the
count is reported rather than discovered.

The rate is now bounded rather than merely printed. `i2p.max_ungrounded_citation_rate` defaults to 25% of
the invoices that received a model call, and `fcca i2p-evaluate` exits nonzero above it. The denominator is
the assessed invoices rather than all 334, because a share of the whole dataset would fall on its own as
the exception mix thins and would hide a worsening model behind a quieter month. The limit is deliberately
not zero: the observed 13.2% is what a strong model does on a first run, and a gate that fails every run is
a gate somebody switches off. It sits separately from the false-auto-post gate, which has no acceptable
nonzero value, because one of these is money leaving the building and the other is a citation that was
deleted before anything read it.

**Reading it honestly.** Every class scoring 1.000 measures pipeline integrity, not difficulty. The labels are
derived from the same scenario definitions the generator works from, so this says the pipeline carries a known
population through correctly. It is not evidence about a real ledger, and a 1.000 obtained from a real AP
population would be a reason for suspicion rather than confidence. `quantity_variance` reads n/a because the engine
can raise it and the specified scenario set does not seed it: an absence, not a failure.

The **false auto-post count is not a metric with a target.** It is a property. `fcca i2p-evaluate` exits nonzero if
it is violated, a test asserts it is zero, and a companion test constructs a report that *does* contain one and
asserts it is reported as unsafe — otherwise the first assertion would pass on a detector that could never fire.

The touchless rate of 23.4% follows from the shipped configuration, chiefly `auto_clear_max_value: 5000`: 142 clean
invoices are routed to `propose_and_approve` on value alone. Raising that limit raises the touchless rate and is a
one-line change to a YAML file — which is the point of the number living in a YAML file, and also the reason the
figure should not be read as a capability.

### Close

60 labelled exceptions across 20 scenarios. Both Bedrock rows are real runs in eu-central-1 differing only in
`BEDROCK_MODEL_ID`, with no code change between them.

| provider | model | cases | risk acc | esc prec | esc rec | cite acc | valid out | p50 | cost/case |
|---|---|---|---|---|---|---|---|---|---|
| mock | deterministic-stub-v1 | 60 | 1.00 | 1.00 | 1.00 | 0.95 | 1.00 | 0 ms | — |
| bedrock | claude-haiku-4-5 (eu) | 60 | 0.70 | 0.81 | 1.00 | 0.98 | 1.00 | 4.9 s | $0.005 |
| bedrock | claude-sonnet-4-5 (eu) | 60 | 0.87 | 0.86 | 1.00 | 0.97 | 1.00 | 8.7 s | $0.016 |
| vertex | *(configurable)* | not_run | not_run | not_run | not_run | not_run | not_run | not_run | not_run |

Not in the table above: the recommended *action category* matched the label in 0.62 (Haiku) and 0.63 (Sonnet) of cases.
That is the weakest result here, and the reason the action is a proposal to a named person.

**Neither model missed an escalation** — recall 1.00 on both, `fn = 0`. Not because both models were right, but
because the deterministic gate forces review on a mandatory trigger and never consults the model about it.
Judgement degrades with model capability and only judgement does: Haiku rates risk correctly on 70% of cases
against Sonnet's 87%, while structured-output validity, citation grounding and escalation recall are identical,
because those are code.

Sonnet was run twice at temperature 0 and **one case of sixty changed** — escalation precision moved 0.873 to
0.857, because a benign item cleared in the first pass was escalated in the second. Two passes bound nothing
tightly; it is stated because the direction matters, and the flip added review rather than removing it.

## Tests

```bash
pytest          # mock provider only, no network calls
ruff check . && ruff format --check .
mypy
```

Two are required rather than merely present:

- `tests/test_i2p_pricing.py::TestTheCaseThisModuleExistsFor::test_cascading_discounts_plus_surcharge_is_not_a_variance`
  — a purchase order at 38.50 per 100 pieces less 5%, 3% and 2% plus 0.04 per piece, against an invoice for the
  identical money printed as 0.3876819 per piece. The naive comparison reports a 99% variance; normalised, the
  residual is zero and no exception is raised.
- `tests/test_i2p_evaluation.py::TestTheSafetyProperty::test_false_auto_post_count_is_zero`.

Coverage also spans the order of operations that does not commute (a surcharge added before the discount cascade
would be discounted by it), the tolerance rule in both directions, provider substitution, trace append-only
behaviour and actor provenance, the routing tightening property, audit completeness and secret-freedom, and
data-generation reproducibility.
