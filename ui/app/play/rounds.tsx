"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import type { Game, GameCase, GameTerms } from "@/lib/types";

const SYMBOL: Record<string, string> = { EUR: "€", GBP: "£" };

function amount(value: number, currency: string): string {
  const digits = value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${SYMBOL[currency] ?? `${currency} `}${digits}`;
}

function day(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const iban = (value: string) => value.replace(/(.{4})(?=.)/g, "$1 ");

function Terms({ terms, c }: { terms: GameTerms; c: GameCase }) {
  return (
    <>
      <dt>Quantity</dt>
      <dd>
        {terms.quantity} {c.units}
      </dd>
      <dt>Price</dt>
      <dd>
        {amount(terms.price, c.currency)} per {c.unit}
      </dd>
      <dt>Discounts</dt>
      <dd>{terms.discounts.length ? terms.discounts.map((d) => `${d}%`).join(", then ") : "none"}</dd>
      <dt>Surcharge</dt>
      <dd>{terms.surcharge ? `${amount(terms.surcharge, c.currency)} per ${c.unit}` : "none"}</dd>
    </>
  );
}

/** Whether a decision was right, and if not, which way it went wrong. */
function verdict(pays: boolean, c: GameCase): string {
  if (pays === c.should_pay) return "Right";
  return pays ? "Paid by mistake" : "Stopped for nothing";
}

export function Rounds({ game }: { game: Game }) {
  const { cases } = game;
  const [round, setRound] = useState(0);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const top = useRef<HTMLHeadingElement>(null);
  const result = useRef<HTMLHeadingElement>(null);
  const started = useRef(false);

  const done = round === cases.length;
  const answered = answers.length > round;

  // Move the reader along with the page: to the result, then to the next invoice.
  useEffect(() => {
    if (!started.current) return;
    const target = answered && !done ? result.current : top.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: answered && !done ? "nearest" : "start" });
  }, [round, answered, done]);

  function answer(pays: boolean) {
    started.current = true;
    setAnswers([...answers, pays]);
  }

  function restart() {
    setAnswers([]);
    setRound(0);
  }

  if (done) {
    return (
      <div className="play">
        <h1 ref={top} tabIndex={-1}>
          {summary(answers, cases)}
        </h1>
        <Score answers={answers} game={game} />
        <div className="play-actions">
          <button className="play-main" onClick={restart}>
            Play again
          </button>
          <Link href="/invoice/INV-00166/">See how the missing discounts were found</Link>
          <Link href="/">All {game.all.invoices} invoices</Link>
        </div>
      </div>
    );
  }

  const c = cases[round];
  const mine = answers[round];

  return (
    <div className="play">
      <header className="play-head">
        <h1 ref={top} tabIndex={-1}>
          Would you pay this invoice?
        </h1>
        <p>
          Compare the invoice with what the company knows. Some are fine and some are not. All of them
          are made up.
        </p>
        <p className="play-count">
          Invoice {round + 1} of {cases.length}
        </p>
      </header>

      <div className="play-grid">
        <section className="paper" aria-label="The invoice">
          <div className="paper-top">
            <strong>{c.supplier}</strong>
            <span>Invoice</span>
          </div>
          <dl className="facts">
            <dt>Number</dt>
            <dd>{c.invoice.reference}</dd>
            <dt>Date</dt>
            <dd>{day(c.invoice.date)}</dd>
            <dt>For</dt>
            <dd>{c.invoice.item}</dd>
            <Terms terms={c.invoice} c={c} />
          </dl>
          <dl className="sums">
            <dt>Net</dt>
            <dd>{amount(c.invoice.net, c.currency)}</dd>
            <dt>VAT</dt>
            <dd>{amount(c.invoice.tax, c.currency)}</dd>
            <dt>To pay</dt>
            <dd>{amount(c.invoice.gross, c.currency)}</dd>
          </dl>
          <p className="paper-bank">
            Pay to <span>{iban(c.invoice.iban)}</span>
          </p>
          {c.invoice.note && <p className="paper-note">{c.invoice.note}</p>}
        </section>

        <section className="known" aria-label="What the company knows">
          <h2>What was ordered</h2>
          <dl className="facts">
            <Terms terms={c.order} c={c} />
          </dl>
          <h2>What arrived</h2>
          <dl className="facts">
            {c.delivered.length ? (
              c.delivered.map((d) => (
                <div key={d.date} className="pair">
                  <dt>{day(d.date)}</dt>
                  <dd>
                    {d.quantity} {c.units}
                  </dd>
                </div>
              ))
            ) : (
              <div className="pair">
                <dt>Delivery</dt>
                <dd>none recorded</dd>
              </div>
            )}
          </dl>
          <h2>About the supplier</h2>
          <dl className="facts">
            <dt>Bank account</dt>
            <dd>{iban(c.iban_on_file)}</dd>
          </dl>
          <h2>Earlier invoices with the closest amounts</h2>
          <dl className="facts">
            {c.earlier.map((e) => (
              <div key={e.reference} className="pair">
                <dt>{day(e.received)}</dt>
                <dd>
                  {e.reference}, {amount(e.gross, c.currency)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {!answered ? (
        <div className="play-actions">
          <button className="play-main" onClick={() => answer(true)}>
            Pay it
          </button>
          <button className="play-main" onClick={() => answer(false)}>
            Stop it, someone should check
          </button>
        </div>
      ) : (
        <section className="reveal">
          <h2 ref={result} tabIndex={-1}>
            {verdict(mine, c)}. {c.title}.
          </h2>
          <p>
            {c.why}
            {mine && !c.should_pay && <> That is {amount(c.at_stake, c.currency)} paid by mistake.</>}
          </p>
          <dl className="others">
            <div>
              <dt>Simple check</dt>
              <dd>
                <strong className={c.simple.pays && !c.should_pay ? "bad" : undefined}>
                  {c.simple.pays ? "Pays it." : "Stops it."} {verdict(c.simple.pays, c)}.
                </strong>{" "}
                {c.simple.reason}
              </dd>
            </div>
            <div>
              <dt>Control agent</dt>
              <dd>
                <strong>
                  {c.agent.pays ? "Pays it." : "Asks a person."} {verdict(c.agent.pays, c)}.
                </strong>{" "}
                {c.agent.reason}
              </dd>
            </div>
          </dl>
          <div className="play-actions">
            <button className="play-main play-next" onClick={() => setRound(round + 1)}>
              {round + 1 < cases.length ? "Next invoice" : "See the result"}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function tally(decisions: boolean[], cases: GameCase[]) {
  const wrongPay = cases.filter((c, i) => decisions[i] && !c.should_pay);
  return {
    right: cases.filter((c, i) => decisions[i] === c.should_pay).length,
    needless: cases.filter((c, i) => !decisions[i] && c.should_pay).length,
    lost: wrongPay.reduce((sum, c) => sum + c.at_stake, 0),
  };
}

function summary(answers: boolean[], cases: GameCase[]): string {
  const { right } = tally(answers, cases);
  return `You got ${right} of ${cases.length} right.`;
}

function Score({ answers, game }: { answers: boolean[]; game: Game }) {
  const { cases, all } = game;
  const rows = [
    { name: "You", t: tally(answers, cases) },
    { name: "Simple check", t: tally(cases.map((c) => c.simple.pays), cases) },
    { name: "Control agent", t: tally(cases.map((c) => c.agent.pays), cases) },
  ];
  return (
    <>
      <div className="table-scroll">
        <table className="score">
          <thead>
            <tr>
              <td />
              <th scope="col">Right</th>
              <th scope="col">Stopped for nothing</th>
              <th scope="col">Paid by mistake</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ name, t }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>
                  {t.right} of {cases.length}
                </td>
                <td>{t.needless}</td>
                <td className={t.lost ? "bad" : undefined}>{amount(t.lost, "EUR")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        The simple check compares the printed price and the delivered quantity. The control agent also
        looks at discounts, bank accounts and earlier invoices.
      </p>
      <p>
        I picked these six because they are tricky. On all {all.invoices} test invoices, the agent paid{" "}
        {all.paid_alone} on its own, {all.paid_by_mistake === 0 ? "none" : all.paid_by_mistake} of them by
        mistake. The price is caution: it also sent {all.needless} invoices to a person that were fine.
      </p>
    </>
  );
}
