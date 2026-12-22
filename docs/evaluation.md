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
`BEDROCK_MODEL_ID`, with no code change between them. The Databricks row is a run on Databricks Free Edition. It is not
billed there, so the cost uses the list price of $0.15 per million input tokens and $0.60 per million output tokens.

| provider | model | cases | risk acc | esc prec | esc rec | cite acc | valid out | p50 | cost/case |
|---|---|---|---|---|---|---|---|---|---|
| mock | deterministic-stub-v1 | 60 | 1.00 | 1.00 | 1.00 | 0.95 | 1.00 | 0 ms | — |
| bedrock | claude-haiku-4-5 (eu) | 60 | 0.70 | 0.81 | 1.00 | 0.98 | 1.00 | 4.9 s | $0.005 |
| bedrock | claude-sonnet-4-5 (eu) | 60 | 0.87 | 0.86 | 1.00 | 0.97 | 1.00 | 8.7 s | $0.016 |
| databricks | gpt-oss-120b | 60 | 0.80 | 0.81 | 1.00 | 0.97 | 1.00 | 3.7 s | $0.001 |
| vertex | *(configurable)* | not_run | not_run | not_run | not_run | not_run | not_run | not_run | not_run |

### Three labels were wrong

The recommended *action category* matched the label in 0.62 (Haiku) and 0.63 (Sonnet) of cases. The errors were not
spread out: in five scenarios both models gave the same "wrong" answer in all three cases. Checked against the policy
text, three of those labels were the mistake:

| scenario | label was | now | policy |
|---|---|---|---|
| `duplicate_posting` | `propose_correcting_entry` | `escalate_to_financial_controller` | Materiality and Escalation 3.1: an uncleared suspected duplicate is escalated. A correcting entry is for confirmed ones (Journal Entry 5). |
| `segregation_of_duties` | `refer_to_internal_audit` | `escalate_to_financial_controller` | Journal Entry 2: reported to the Financial Controller. Direct referral to Internal Audit is for suspected fraud. |
| `threshold_breach_unapproved` | `route_to_reviewer` | `escalate_to_financial_controller` | Journal Entry 4.2: must be escalated for review. |

Under the corrected labels the same recorded answers score **0.77** (Haiku) and **0.78** (Sonnet). The files in
`results/` are unchanged; `python -m fcca.close.evaluation.rescore results/eval_*.json` reproduces both figures.

Correcting labels after seeing the answers is how a benchmark gets flattered, so a label changed only where the policy
states the action outright. `material_variance` stays as it was, although the policy supports the models' answer as well
as the label. `period_integrity` stays too: it needs a stated reason for the late recognition, and both models routed
it to the preparer without asking for one.

### Nine of the twelve harmless cases were not clean

Of the first 60 exceptions, 12 are labelled as needing no review. The control checks show that 9 of them carry a second
finding the scenario did not intend, picked up from the random population around them: a reconciliation still open
(CHK-14), an account movement above the variance trigger (CHK-17), a document date in the previous period (CHK-10). A
model that escalates such a case is not simply wrong, so "escalated without need" overstates the problem. On the one
supported out-of-hours posting with nothing else attached, both models correctly recommended no action.

Those labels are left alone and the figure is reported with this caveat, because repairing 12 cases would still leave
too few. Instead, 40 clean ones follow in the dataset: amounts just under the approval threshold, postings on the last
permitted day, a recurring charge that resembles a duplicate. Each cites the policy section that clears it, and a test
asserts that no control check fires except the one the case is about. The first 60 are unchanged, so earlier runs stay
comparable.

The table above covers the first 60, so that all models are compared on the same cases.

### False alarms on clean cases

The 40 clean cases were run live once, on gpt-oss-120b. It sent **9 of 40** to a person:

| what happened | cases | which |
|---|---|---|
| said "no action" but cited no policy | 6 | two recurring charges, two accrual releases, one amount just under the approval threshold, one small round amount |
| took a recurring charge for a duplicate | 3 | two rated high, one with confidence 0.78 |

The first group is the price of a rule: a clearance without a policy citation is not accepted, however plausible it
sounds. The model was right in all six, but could not show why. In one of them its confidence of 0.70 would have been
too low as well.

The second group is a wrong judgement. All five recurring charges in the set reached a person for one of the two
reasons. The policy only suspects a duplicate if the document date matches as well, and here it differs.

Nothing was tuned after this run. In 10 of the 40 cases the search did not return the policy the label names. All 10
were cleared, so this did not cause false alarms, but it is the next thing to improve.

### The gate had a gap

**No model missed an escalation**: recall is 1.00 on all of them, `fn = 0`. This page used to say that was because the
gate forces the review and never asks the model. For 12 of the 48 cases that was wrong.

`python -m fcca.worst_case` replaces the model with one that clears everything: no finding, low risk, no action,
confidence 1.0, one valid citation. With that model the first version of the gate let 12 cases through:

| scenario | cases | what fired |
|---|---|---|
| `late_manual_posting` | 3 | late posting, rated a warning |
| `period_integrity` | 3 | document date in an earlier period, rated a warning |
| `reconciliation_mismatch_minor` | 3 | unexplained difference below materiality, rated a warning |
| `incomplete_reconciliation` | 3 | reconciliation still open, rated a warning |

The gate only forced a review on critical findings. For these four, Haiku and Sonnet asked for a person on their own,
so the recorded runs looked perfect and hid the gap.

The policies already had the answer. Each of these findings requires something only a person can supply: a
justification for the delay (Manual Posting Control 4.1), a reason for the late recognition (Month-End Close Policy
2.2), a finished reconciliation (Account Reconciliation Policy 3) or an explanation of the difference (4.1). The gate
now forces a review on all four. The first two are waived below the clearly trivial threshold of EUR 5,000.

| | cases that need a person | missed before | missed now |
|---|---|---|---|
| Close, shipped dataset | 48 | 12 | **0** |
| Close, 20 datasets from other seeds | 960 | 240 | **0** |
| Invoice-to-pay | 114 | 0 | **0** |

The other seeds are there because the rule was written after seeing which cases failed. They produce new entries,
amounts and accounts, but from the same 20 scenarios, so they do not show how the gate handles a kind of problem
nobody thought of.

The price is 3 of the 52 harmless cases that now go to a person whatever the model says. All three sit on an account
whose reconciliation is still open. Applied to the recorded live runs, the new rule changes no figure, because both
models had already escalated them.

One finding is left to the model on purpose: a large movement in the account balance (CHK-17). It describes the
account rather than the posting and would send every posting on a busy account to review.

### What does depend on the model

Judgement. Haiku rates risk correctly on 70% of cases, gpt-oss-120b on 80%, Sonnet on 87%, while structured-output
validity, citation grounding and escalation recall are identical,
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

Three are required rather than merely present:

- `tests/test_i2p_pricing.py::TestTheCaseThisModuleExistsFor::test_cascading_discounts_plus_surcharge_is_not_a_variance`
  — a purchase order at 38.50 per 100 pieces less 5%, 3% and 2% plus 0.04 per piece, against an invoice for the
  identical money printed as 0.3876819 per piece. The naive comparison reports a 99% variance; normalised, the
  residual is zero and no exception is raised.
- `tests/test_i2p_evaluation.py::TestTheSafetyProperty::test_false_auto_post_count_is_zero`.
- `tests/test_worst_case.py`: nothing that needs a person is cleared by a model that approves everything.

Coverage also spans the order of operations that does not commute (a surcharge added before the discount cascade
would be discounted by it), the tolerance rule in both directions, provider substitution, trace append-only
behaviour and actor provenance, the routing tightening property, audit completeness and secret-freedom, and
data-generation reproducibility.
