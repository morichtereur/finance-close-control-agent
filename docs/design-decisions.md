# Design decisions and integration seams

The choices most worth arguing with, and what stands in for OCR and an ERP.

## Design decisions worth arguing with

**The cost centre in free text is the only thing a model is asked to read.** The deterministic layer resolves a
cost centre from the coding block, then from the purchase order. It deliberately does *not* regex the free-text
note: extracting a cost centre from prose is genuinely a language problem, and a regex over free text would be a
worse version of the same thing wearing a deterministic costume. What the code does instead is constrain the
answer — the model chooses from a list of cost centres that exist, and the proposal is re-checked against the
master rather than trusted, because a plausible invented code posts to an account nobody owns and passes every
format check.

**The price tolerance clears a line inside *either* limit.** The percentage alone blocks a 0.40 difference on a
1.20 unit price, which is 33% and immaterial. The absolute alone waves through 400 on a 20,000 line, which is 2%
and real money. Requiring both to be breached keeps the queue about pricing disputes rather than rounding — and it
is a configuration choice a process owner can argue with, not a fact.

**Tools exist but no agent drives them.** The sequence of checks *is* the control design: every item must receive
the same checks in the same order, or the population is not comparable. An agent that plans its own path produces a
different audit trail for every case.

**Retrieval is lexical (BM25), not embeddings.** Six short, jargon-dense policy documents where the decisive tokens
are exact. Deterministic, unit-testable, and needs no embedding provider. On 500 policies that swap is the right
call; at six it would be complexity without benefit.

**The invoice module starts at structured JSON.** There is no OCR and no PDF parsing anywhere in it. Extraction
from a document image is a real and separate problem, and pretending to solve it here would make every number
downstream unfalsifiable.

What exists instead is the *seam*, on both sides — and the part of each problem that does not need the dependency.

## Integration seams: OCR and ERP

Two ports, with simulators behind them. Neither adds a dependency, and neither upgrades a claim made anywhere else
in this repository.

**Document extraction** is an `InvoiceSource` port with two adapters: `SyntheticSource`, the generator as it always
was, and `DocumentSource`, which assembles an invoice from an extraction payload — field, value, confidence, page,
bounding box. No engine is bundled. The contract an adapter must satisfy is in
[`docs/extraction-adapter.md`](extraction-adapter.md), and `data/fixtures/extraction/` holds three payloads in
exactly the shape a pytesseract or Azure DI adapter would emit, including deliberately degraded ones.

The reason a port is worth more here than an implementation: what the pipeline depends on is not *how* a field was
read, it is **how confident the reader was and what the pipeline does about it**. That is the thirteenth step, and
it is the new one.

> **Extraction confidence must never be a model-produced number.** It feeds a tolerance outcome, so a generated
> token in that position would put a model inside the arithmetic through the side door — one layer removed, in
> exactly the place the architecture claims it never happens. An OCR engine's confidence is a measurement against a
> character set; a language model's stated confidence is a token it generated, and the two look identical.
> `ExtractionPayload` refuses a payload whose engine name looks like a model, and a test asserts it.

`extraction_confidence_gate` runs **second**, between intake and MM/FI classification, because everything after it
is arithmetic — and arithmetic on a misread number is not less accurate, it is unrelated to the document. Any
load-bearing field below the configured confidence (gross amount, currency, vendor, IBAN, quantity, unit price, PO
reference) forces `escalate` with reason `low_confidence_field:<name>`, **before any model call**. On synthetic data
the step is a no-op that says so, and still writes its trace record: a step that only appears when it fires is a
step nobody can audit.

**ERP posting** is a `PostingTarget` port. `SapODataTarget` maps an invoice to the shape
`API_SUPPLIERINVOICE_PROCESS_SRV` expects — `A_SupplierInvoice` header fields, purchase-order references in
`to_SuplrInvcItemPurOrdRef`, amounts typed as strings, dates as OData literals.

> **The SAP adapter is payload-shape only and cannot dispatch.** `dry_run` is a read-only property, not a
> constructor argument, not a setting and not in the YAML. There is no HTTP client, no credential handling and no
> CSRF token fetch — not disabled, *absent*. A flag that can be flipped is a flag that gets flipped, so making this
> real means deliberately writing the transport. Tests assert that `dispatch` raises and that `dry_run` has no
> setter.

The value is the mapping, not the connection. For each `auto_clear` invoice the interface shows the exact payload
that would post, diffed field by field against the source document, so a reviewer who knows the target system can
say "that is the wrong field". A payload is built **only** for `auto_clear` — checked by the resolver that knows the
tier and again by the adapter that builds it, because this is the one place something happens to an invoice nobody
will look at.

**Idempotency** is what makes the duplicate control credible. Posting keys are vendor + document number + fiscal
year — the triple the vendor controls end to end, so it survives our side re-reading or re-numbering the document —
written to a ledger that persists across runs. `duplicate_check` consults the ledger as well as the population. The
population scan catches a vendor who sent the same document twice in one file; the ledger catches the re-run after a
failed job, the resubmission, and the chaser six weeks later, which are the cases that actually pay twice.

### What noise does to it

The generator can degrade an extraction the two ways a recogniser actually fails: dropout, and digit confusion on
the glyph pairs that look alike at low resolution — 0/8, 1/7, 5/6 — plus the decimal separator, which is the
expensive one. Measured over the same 334 invoices, mock provider:

| | touchless | extraction-gated | model calls | **false auto-post** |
|---|---|---|---|---|
| clean (shipped) | **0.234** (78) | 0 | 114 | **0** |
| 5% dropout, 15% confusion | 0.084 (28) | 216 | 58 | **0** |
| 10% dropout, 35% confusion | 0.009 (3) | 304 | 20 | **0** |

**Noise costs throughput and not safety, which is the whole claim.** Touchless rate collapses from 23.4% to 0.9%
because the gate escalates everything it cannot vouch for. Model calls fall with it — a gated invoice never reaches
a model, so degraded input gets cheaper rather than more expensive, which is the opposite of what an
LLM-first design does. False auto-post stays at zero throughout, and that is a required-passing test at 15% and 40%
confusion, not an observation.

Both noise rates default to zero, so the shipped metrics above are measured on clean structured data and the "no
OCR" statement stays literally true.

**One honest caveat about that table.** The relationship between confidence and correctness in the generator is a
*modelling assumption*, not a measurement: misreads are usually given low confidence, which is what lets the gate
catch them. 15% of them are confidently wrong, because a demonstration in which the gate catches everything
demonstrates nothing. These numbers describe how the pipeline behaves under this model of extraction error. They are
not evidence about any particular engine.

**And one real limitation the gate does not cover.** Line-item table extraction — row segmentation, column
assignment — is the hard part of invoice OCR and none of it is addressed. A wrong row boundary produces a
confidently-read value on the wrong line, and no confidence threshold catches that, because the confidence is
genuinely high.

## The review interface

A dense, greyscale queue: exception list → open a record → source document on the left, discrepancy comparison on
the right (system value, document value, normalised value, residual, tolerance), the full trace below it, then
accept / reject / escalate.

It is a **static export**. There is no server and no API route, and that is a consequence of the non-goals rather
than a shortcut: with authentication out of scope, a live API would be an unauthenticated endpoint serving finance
documents. `fcca i2p-export` writes `ui/data`, and the queue, the evaluation view and one page per invoice are all rendered from it at build time.

Accept and reject write to `localStorage` and the panel says so — the disposition is held in that browser and is
explicitly *not* in the append-only trace, and the panel prints the `fcca review` command that does append it. On
escalated items accept and reject are disabled, because that tier means investigate rather than approve.

```bash
fcca i2p-export --out ui/data
fcca close-export
cd ui && npm install && npm run build     # static export in ui/out, deployable to Vercel
```
