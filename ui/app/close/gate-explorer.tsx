"use client";

import { Fragment, useMemo, useState } from "react";

import { label, money } from "@/lib/format";
import type { CloseCase, CloseModel } from "@/lib/types";

const MODELS: { id: CloseModel; name: string }[] = [
  { id: "approves", name: "Approves everything" },
  { id: "haiku", name: "Haiku 4.5" },
  { id: "sonnet", name: "Sonnet 4.5" },
];

type Outcome = "missed" | "model" | "person" | "critical" | "cleared";

const ORDER: Record<Outcome, number> = { missed: 0, model: 1, person: 2, critical: 3, cleared: 4 };

const CAUGHT_BY: Record<Outcome, string> = {
  missed: "nobody",
  model: "only the model",
  person: "rule: policy needs a person",
  critical: "rule: critical finding",
  cleared: "cleared, harmless",
};

/** The gate, reduced to the flags the Python export recorded. */
function outcome(c: CloseCase, model: CloseModel, now: boolean): Outcome {
  if (c.critical.length) return "critical";
  if (now && c.person.length) return "person";
  if (c.asked[model]) return "model";
  return c.needs_person ? "missed" : "cleared";
}

export function GateExplorer({ cases }: { cases: CloseCase[] }) {
  const [model, setModel] = useState<CloseModel>("approves");
  const [now, setNow] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      cases
        .map((c) => ({ c, o: outcome(c, model, now) }))
        .sort((a, b) => ORDER[a.o] - ORDER[b.o] || a.c.exception_id.localeCompare(b.c.exception_id)),
    [cases, model, now],
  );
  const needed = rows.filter((r) => r.c.needs_person);
  const harmless = rows.filter((r) => !r.c.needs_person);
  const count = (o: Outcome) => needed.filter((r) => r.o === o).length;
  const missed = count("missed");
  const modelOnly = count("model");
  const extra = harmless.filter((r) => r.o !== "cleared").length;

  return (
    <>
      <div className="controls">
        <fieldset>
          <legend>Model</legend>
          {MODELS.map((m) => (
            <label key={m.id}>
              <input
                type="radio"
                name="model"
                checked={model === m.id}
                onChange={() => setModel(m.id)}
              />
              <span>{m.name}</span>
            </label>
          ))}
        </fieldset>
        <fieldset>
          <legend>Rules</legend>
          <label>
            <input type="radio" name="rules" checked={!now} onChange={() => setNow(false)} />
            <span>First version</span>
          </label>
          <label>
            <input type="radio" name="rules" checked={now} onChange={() => setNow(true)} />
            <span>Now</span>
          </label>
        </fieldset>
      </div>

      <div className="outcome" aria-live="polite">
        <p className={missed ? "outcome-head is-missed" : "outcome-head"}>
          {missed ? `${missed} of ${needed.length} cases slip through` : "Nothing slips through"}
        </p>
        <p>
          {missed
            ? "They need a person, but no rule stops them and the model says they are fine."
            : modelOnly
              ? `But ${modelOnly} of the ${needed.length} are only caught because this model asks for a person. A worse model would let them pass.`
              : `Rules catch all ${needed.length}, whatever the model says.`}{" "}
          {extra
            ? `${extra} of ${harmless.length} harmless cases also go to a person.`
            : `None of the ${harmless.length} harmless cases goes to a person.`}
        </p>
      </div>

      <div className="cells" aria-hidden="true">
        {needed.map(({ c, o }) => (
          <i key={c.exception_id} className={`cell-${o}`} />
        ))}
      </div>
      <ul className="cells-key">
        <li>
          <i className="cell-missed" /> Slipped through {missed}
        </li>
        <li>
          <i className="cell-model" /> Caught only by the model {modelOnly}
        </li>
        <li>
          <i className="cell-person" /> Caught by a rule {count("person") + count("critical")}
        </li>
      </ul>

      <div className="table-scroll">
        <table className="close-table">
          <thead>
            <tr>
              <th>Case</th>
              <th>What happened</th>
              <th style={{ textAlign: "right" }}>Amount</th>
              <th>Needs a person</th>
              <th>Caught by</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ c, o }) => (
              <Fragment key={c.exception_id}>
                <tr>
                  <td className="mono">
                    <button
                      className="row-toggle"
                      aria-expanded={open === c.exception_id}
                      onClick={() => setOpen(open === c.exception_id ? null : c.exception_id)}
                    >
                      {c.exception_id}
                    </button>
                  </td>
                  <td>{c.description}</td>
                  <td className="num">{money(c.amount_eur, "EUR")}</td>
                  <td>{c.needs_person ? "yes" : <span className="dim">no</span>}</td>
                  <td className={o === "missed" ? "breach" : o === "cleared" ? "dim" : undefined}>
                    {CAUGHT_BY[o]}
                  </td>
                </tr>
                {open === c.exception_id && (
                  <tr className="row-detail">
                    <td colSpan={5}>
                      <Detail c={c} />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="note">
        Haiku and Sonnet show recorded runs on AWS Bedrock. Nothing runs live here. The harmless cases
        are not all clean: 9 of the 12 carry a second finding by accident, so some of the extra reviews
        are justified.
      </p>
    </>
  );
}

function Detail({ c }: { c: CloseCase }) {
  return (
    <div className="detail">
      <p>
        {c.company_code}, account {c.account}
      </p>
      <h3>What the checks found</h3>
      <ul>
        {c.findings.map((f) => (
          <li key={f.check_id}>
            <span className="mono dim">{f.check_id}</span> {f.detail}
          </li>
        ))}
      </ul>
      {c.person.length > 0 && (
        <>
          <h3>Why a person is needed</h3>
          <ul>
            {c.person.map((p) => (
              <li key={p}>Policy requires {p}.</li>
            ))}
          </ul>
        </>
      )}
      <h3>What the models said</h3>
      <ul>
        {(["haiku", "sonnet"] as const).map((m) => (
          <li key={m}>
            {m === "haiku" ? "Haiku 4.5" : "Sonnet 4.5"}: {c.rated[m].risk} risk,{" "}
            {label(c.rated[m].action)}
          </li>
        ))}
      </ul>
    </div>
  );
}
