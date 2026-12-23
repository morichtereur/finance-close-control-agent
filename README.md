# Finance Control Agent

[![ci](https://github.com/morichtereur/finance-close-control-agent/actions/workflows/ci.yml/badge.svg)](https://github.com/morichtereur/finance-close-control-agent/actions/workflows/ci.yml)

**A human-in-the-loop agent for month-end close and invoice exceptions. Code does the arithmetic and decides who must review. The model explains, classifies and cites policy.**

### [Would you pay this invoice?](https://morichtereur.github.io/finance-close-control-agent/play/)

Decide on six invoices yourself, then compare with a simple check and this agent. Two minutes, no login.

### [Open the live review queue](https://morichtereur.github.io/finance-close-control-agent/)

334 synthetic invoices, no login. Open `INV-00166` for a €46,812 overcharge that looks like a 1.09% rounding difference.

[Month-end close](https://morichtereur.github.io/finance-close-control-agent/close/): swap the model for one that approves everything and see what the rules still catch.

## Results

Live runs on AWS Bedrock (eu-central-1) and Databricks, on synthetic data. Raw output is in [`results/`](results).

**Month-end close**, 60 labelled exceptions:

| | Haiku 4.5 | Sonnet 4.5 | gpt-oss-120b |
|---|---|---|---|
| Missed escalations | **0 of 48** | **0 of 48** | **0 of 48** |
| Escalated without need | 11 of 12 | 8 of 12 | 11 of 12 |
| Risk rated correctly | 70% | 87% | 80% |
| Action category correct* | 77% | 78% | 72% |
| Citations correct | 98% | 97% | 97% |
| Median latency | 4.9 s | 8.6 s | 3.7 s |
| Cost per case | $0.005 | $0.016 | $0.001 |

<sub>*Haiku and Sonnet: 62% and 63% as first scored. Three of the 20 scenario labels contradicted the policy the model was given, so they were corrected and the same answers rescored. [Which labels, and why](docs/evaluation.md#three-labels-were-wrong)</sub>

**False alarms**, 40 further cases that are harmless but built to look suspicious, gpt-oss-120b: **9 of 40** went to a person. In 6 of them the model said no action was needed but cited no policy, and the gate does not accept that. In the other 3 it took a recurring charge for a duplicate. [Case by case](docs/evaluation.md#false-alarms-on-clean-cases)

**Invoice-to-pay**, 334 invoices, Sonnet 4.5:

| | |
|---|---|
| Invoices cleared that should not have been | **0** |
| Cleared without a person | 23% (78) |
| Invoices that needed a model call | 114 |
| Invoices where the model cited a field it was never given | 15, all removed by code before use |

**Worst case**, the model replaced by one that clears everything with full confidence:

| | Cases that need a person | Missed |
|---|---|---|
| Month-end close | 48 | **0** |
| Month-end close, 20 newly generated datasets | 960 | **0** |
| Invoice-to-pay | 114 | **0** |

<sub>The first version of the gate missed 12 of the 48. The live runs did not show it, because the models happened to flag those cases themselves. [What was missing](docs/evaluation.md#the-gate-had-a-gap)</sub>

**What this shows.** A bad model cannot let one of these cases slip through. It can only send more to a person than necessary. The models differ in judgement and price, not in what they miss. The recommended action is still wrong at least one time in five, so it stays a proposal to a person.

## How it works

```mermaid
flowchart LR
    A["Ledger or invoice"] --> B["Deterministic checks<br/>matching, tolerances, arithmetic"]
    B -->|clean| F["Routing"]
    B -->|exception| C["Policy retrieval<br/>LlamaIndex, BM25"]
    C --> D["Model<br/>classify, rate, cite"]
    D --> E["Verification<br/>schema, citations"]
    E --> F
    F --> G["Auto-clear"]
    F --> H["Propose"]
    F --> I["Escalate"]
    H --> P["Named person"]
    I --> P
```

- **The model cannot wave a case through.** Where policy asks for a justification, an explanation or a finished reconciliation, code sends the case to a person. CI tests this with a model that approves everything.
- **The model never calculates.** `i2p/checks.py` imports no provider, and a test asserts that every step of a deterministic run is attributed to a rule.
- **Confidence can only add scrutiny.** It is the last routing input, and a test walks it from 0 to 1 to prove the tier never loosens.
- **Changed bank details always escalate.** That rule is hardcoded, because payment fraud is built to make everything else look normal.
- **Citations are checked against what was retrieved.** Anything the model was not given is removed and counted.
- **Every step is traced.** The log is append-only and records whether a rule, a model or a person acted.
- **The provider is configuration.** Mock, Bedrock, Databricks and Vertex sit behind one factory.

**Stack:** Python, AWS Bedrock, Databricks, LangChain, LlamaIndex, Pydantic, DuckDB, Next.js

## Run it

No cloud account, API key or cost: the default provider is a deterministic stub. Needs Python 3.12+.

```bash
git clone https://github.com/morichtereur/finance-close-control-agent
cd finance-close-control-agent
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"

python -m fcca.close.generate_data
python -m fcca.close.ingest_policies
python -m fcca.close.run_case --exception EXC-0001 --provider mock

python -m fcca.i2p.generate_data
python -m fcca.i2p.run_invoice --invoice INV-00166 --provider mock
python -m fcca.i2p.evaluate --provider mock

python -m fcca.worst_case
```

CI runs lint, types, tests and both evaluations on the stub. The build fails if a single case that needs a person is cleared, even with the model that approves everything. For Bedrock, install `.[bedrock]` and set `LLM_PROVIDER=bedrock`. Databricks works the same way, and its Free Edition is enough.

## Limits

- **Synthetic data.** The labels come from the scenarios that generated it, so the results show that the pipeline works, not how it would score on a real ledger. The 20 extra datasets contain new entries, but the same 20 kinds of problem.
- **False alarms are measured on one model.** The first 12 harmless cases are a poor test, because 9 of them carry a second finding by accident. The 40 clean ones have only been run on gpt-oss-120b, once.
- **No OCR and no ERP connection.** Both are ports with simulators behind them. Nothing here can post a payment.
- **Vertex has not been run.**
- **Not production-ready.** Authentication, monitoring and retention are missing. [What would have to change](docs/architecture.md#10-what-would-have-to-change-before-production)

## Read more

- [Invoice-to-pay in detail](docs/invoice-to-pay.md): the €46,812 case step by step, the trace, routing
- [Evaluation in detail](docs/evaluation.md): results per class, repeat runs, tests
- [Design decisions](docs/design-decisions.md): why no planning agent, why BM25, the OCR and ERP seams
- [Architecture](docs/architecture.md)

MIT licence. Built by [Moritz Richter](https://www.linkedin.com/in/moritz-richter-28297119a/) · [Portfolio](https://morichtereur.github.io/)
