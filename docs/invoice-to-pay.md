# Invoice-to-pay in detail

One price variance followed from raw input to decision, then the trace, the configuration and the routing rules.

## A worked example: a price variance, end to end

Invoice `INV-00166`, EUR 408,413.81, one line. This is the case the invoice-to-pay module exists for, so it is
worth following all the way through.

### The raw input

The purchase order and the invoice describe the same line and disagree about almost every printed number.

| | Purchase order `PO-4500134` | Invoice `INV-00166` |
|---|---|---|
| item | `DC-SRVC-REVC` (vendor's code for `MAT-200310`) | `DC-SRVC-REVC` |
| quantity | 206 BOX | 206 BOX |
| list price | **1,648.00** per BOX | **1,666.043095** per BOX |
| discounts | 2.4%, then 7.37%, then 3.43% | none |
| surcharge | none | none |

### What the naive comparison does

Subtract the printed unit prices:

```
1,666.043095 − 1,648.00 = +18.043095   →   +1.09%
```

**+1.09% is inside the configured 2% tolerance, so a naive three-way match passes this invoice.**

That is the failure this module is built to prevent, and it is worth being precise about the direction. The vendor
has quietly dropped a discount schedule and raised the list price slightly, so the printed difference looks like
rounding. It is not.

### What normalisation does

Both sides are reduced to a net price for one base unit, by the same function, in a fixed order — discounts in
sequence, price unit, per-unit surcharge, then unit-of-measure conversion. `MAT-200310` is stocked in PCE and this
line is priced in BOX of 4.

```
purchase order
  1,648.000000   list price per BOX
  1,608.448000   less 2.4%
  1,489.905382   less 7.37%
  1,438.801628   less 3.43%
    359.700407   ÷ 4 PCE per BOX          ← net price of one piece

invoice
  1,666.043095   list price per BOX
    416.510774   ÷ 4 PCE per BOX          ← net price of one piece

residual        +56.810367 per piece  (+15.79%)
base quantity   824 PCE
line residual   +46,811.74 EUR
tolerance       2.0% or 25.00            → outside both
```

The discounts are applied in sequence, not summed: 2.4 + 7.37 + 3.43 is 13.2, but the cascade leaves 87.30% of the
list price rather than 86.8%. Summing them would misprice the line by roughly 0.5% — itself a quarter of the
tolerance.

**The naive comparison would have cleared a EUR 46,811.74 overcharge as a 1.09% rounding difference.** The
normalised comparison reports it as +15.79%.

### The trace

```
$ fcca i2p-run --invoice INV-00166 --provider mock

step                   actor provenance                 outcome        summary
intake                 rule  I2P-S-01                   loaded         Received INV-00166 from V-10017, EUR 408,413.81, 1 line(s).
classification         rule  I2P-S-02                   MM             Classified as MM. At least one line references a purchase order.
duplicate_check        rule  I2P-S-03                   unique         No match among 22 earlier invoice(s) from this vendor.
master_data_resolution rule  I2P-S-04                   resolved       Resolved 1 of 1 supplier item number(s) to material master.
tax_code               rule  I2P-S-05                   resolved       Tax codes: line 1: V1.
gl_derivation          rule  I2P-S-06                   stated         GL account stated on every line.
cost_center_derivation rule  I2P-S-07                   resolved       Cost centre resolved on every line.
three_way_match        rule  I2P-S-08                   matched        Three-way match applicable to 1 line(s): purchase order, goods receipt and invoice.
quantity_check         rule  I2P-S-09                   computed       line 1: invoiced 824.000 of 824.000 available
price_check            rule  I2P-S-10                   computed       line 1: normalised 416.510774 vs 359.700407 (+15.79%), naive comparison would show +18.0431
tolerance_evaluation   rule  I2P-S-11                   breach         Price tolerance breached on line(s) [1].
routing_decision       rule  I2P-S-12                   escalate       1 finding(s); primary exception price_variance. Rules alone route to escalate.
exception_assessment   model deterministic-stub-v1@i2p-v1 price_variance Classified as price_variance; proposes block_for_price_review at confidence 0.88, citing 4 field(s).
routing_decision       rule  I2P-S-12                   escalate       Routed to escalate: Exception 'price_variance' is rated high severity.
```

Thirteen of the fourteen records are `rule`. One is `model`, and it appears only after the rules have already
decided there is an exception. Note the two `routing_decision` records: the first is the tier the rules alone
assigned, the second the tier after the model's confidence was added. Both are recorded so that what the model
changed is visible rather than asserted.

### The posting decision

`escalate`. Not because the model was unsure — it was 0.88 confident — but because a price variance of this
severity is reserved for a person by rule. A EUR 46,811.74 disagreement about price is a conversation with a
vendor, not a checkbox.

Nothing was posted. Nothing in this repository can post.

## The trace

The trace is the product, not a debug log. One record per pipeline step, append-only JSONL:

```json
{"timestamp":"2026-08-23T09:14:22Z","case_id":"INV-00166","module":"i2p","step_name":"price_check",
 "actor":"rule","input_hash":"2250afd4e39d2316","outcome":"computed","rule_id":"I2P-S-10",
 "model":null,"prompt_version":null,
 "summary":"line 1: normalised 416.510774 vs 359.700407 (+15.79%), naive comparison would show +18.0431",
 "detail":{"1":{"po_unit_price_normalised":359.700407,"residual_pct":15.793801,"line_residual_abs":46811.74}}}
```

Three properties are enforced rather than left to callers' discipline.

**Every record names its actor** — `rule`, `model` or `human` — and a validator refuses a record that claims one
actor while carrying another's provenance. A rule record must have a `rule_id` and must not have a model; a model
record must have both `model` and `prompt_version` and must not have a `rule_id`. A trace where computed and
inferred are indistinguishable is a transcript, not an audit trail.

**The writer is append-only.** There is no update method and no delete method, because a trace that can be tidied
up after the fact is evidence of nothing. Correcting a mistake means appending a record saying so. A test asserts
the mutation API does not exist.

**Computing and deciding are separate records.** `price_check` produces a residual; `tolerance_evaluation` decides
what the residual means against a configured limit. They can be wrong separately — one for an arithmetic reason,
one for a policy reason — so they are separate records.

```bash
fcca trace --case INV-00166 --module i2p
fcca trace --case EXC-0001
```

## Configuration is a control

Every tolerance, threshold and approval limit lives in [`config/thresholds.yaml`](../config/thresholds.yaml), not in
Python. A tolerance is a business rule, and the controller or internal auditor who owns it should be able to read
the current value and propose a change without that being a code change.

The types and bounds stay in [`src/fcca/shared/config.py`](../src/fcca/shared/config.py), because a YAML file will
happily accept a negative tolerance or a confidence of 4.0, and a bad edit should fail at start-up rather than
silently change what the system approves. Precedence is environment variable > `.env` > YAML > default, and the
values actually in force are recorded with every evaluation run.

## Routing

Three tiers, shared by both modules:

| tier | meaning |
|---|---|
| `auto_clear` | applied without a second pair of eyes — a **simulated** posting, never a write to a ledger |
| `propose_and_approve` | the system states what it would do; a named person approves or rejects |
| `escalate` | a person investigates; approval is not enough |

The tier is a function of four inputs in a fixed order of authority: the deterministic outcome, the document value,
the exception type, and **only then** the model's confidence. Confidence is the last input and it can only move a
case toward more scrutiny. A parametrised test walks confidence from 0.0 to 1.0 and asserts the tier never loosens;
another asserts that no confidence value makes an exception auto-clearable at any document value.

### One rule is hardcoded

**Bank-detail changes always escalate**, regardless of confidence, document value, or how clean the rest of the
invoice is. The reasoning is not about model quality.

A payment-redirection fraud is *designed* so that every other check passes. The goods really were delivered, the
price really is right, the purchase order really exists — the attacker's objective is that nothing else looks
wrong. So the signals a confidence score is built from are exactly the signals the attack arranges to look normal,
and a model that is 99% sure the invoice is fine is evidence that the fraud is working, not that the account is
right.

The control that catches this is a person telephoning the vendor on a number held independently of the invoice.
Software cannot perform or verify that, so the only defensible routing is to put it in front of someone who can —
every time, with no confidence threshold that bypasses it and no value floor beneath which it is skipped. It is
hardcoded rather than configurable because a configurable fraud control is one deployment mistake from being
switched off, and a test asserts there is no setting for it.
