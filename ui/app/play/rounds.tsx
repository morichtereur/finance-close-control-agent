"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import type { Game, GameCase } from "@/lib/types";

import { amount, day, iban, unitPrice } from "./format";
import { Ink, Mark, Sheet } from "./sheet";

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
  const pile = useRef<HTMLOListElement>(null);

  const done = round === cases.length;
  const answered = answers.length > round;

  // Move the reader along with the page: to the result, then to the next invoice.
  useEffect(() => {
    if (!started.current) return;
    const target = answered && !done ? result.current : top.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: answered && !done ? "nearest" : "start" });
  }, [round, answered, done]);

  // The closing overview shows the same 500 pixel wide papers, scaled to their column.
  useEffect(() => {
    const list = pile.current;
    if (!done || !list) return;
    const fit = () => {
      const width = list.querySelector(".mini")?.clientWidth ?? 170;
      list.style.setProperty("--mini-scale", String(width / 500));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(list);
    return () => observer.disconnect();
  }, [done]);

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
        <Ink />
        <h1 ref={top} tabIndex={-1}>
          {summary(answers, cases)}
        </h1>
        <ol className="pile" ref={pile}>
          {cases.map((item, i) => (
            <li key={item.invoice_id}>
              <div className="mini" aria-hidden="true">
                <Sheet c={item} decision={answers[i]} />
              </div>
              <strong className={answers[i] === item.should_pay ? undefined : "bad"}>
                {verdict(answers[i], item)}
              </strong>
              <span>{item.supplier}</span>
            </li>
          ))}
        </ol>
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
      <Ink />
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
        <Sheet key={c.invoice_id} c={c} decision={answered ? mine : null} />

        <section className="known" aria-label="What the company knows">
          <h2>What was ordered</h2>
          <dl className="facts">
            <dt>Quantity</dt>
            <dd>
              {c.order.quantity} {c.units}
            </dd>
            <dt>Price</dt>
            <dd>
              {unitPrice(c.order.price, c.currency)} per {c.unit}
            </dd>
            <dt>Discounts</dt>
            <dd>
              <Mark on={answered && c.mark === "discounts"} fine={c.should_pay}>
                {c.order.discounts.length ? c.order.discounts.map((d) => `${d}%`).join(", then ") : "none"}
              </Mark>
            </dd>
            <dt>Surcharge</dt>
            <dd>
              <Mark on={answered && c.mark === "surcharge"} fine={c.should_pay}>
                {c.order.surcharge ? `${unitPrice(c.order.surcharge, c.currency)} per ${c.unit}` : "none"}
              </Mark>
            </dd>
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
                <dd>
                  <Mark on={answered && c.mark === "delivery"} fine={c.should_pay}>
                    none recorded
                  </Mark>
                </dd>
              </div>
            )}
          </dl>
          <h2>About the supplier</h2>
          <dl className="facts">
            <dt>Bank account</dt>
            <dd>
              <Mark on={answered && c.mark === "iban"} fine={c.should_pay}>
                {iban(c.iban_on_file)}
              </Mark>
            </dd>
          </dl>
          <h2>Earlier invoices with the closest amounts</h2>
          <dl className="facts">
            {c.earlier.map((e) => (
              <div key={e.reference} className="pair">
                <dt>{day(e.received)}</dt>
                <dd>
                  <Mark on={answered && c.mark === "reference" && e.same} fine={c.should_pay}>
                    {e.reference}, {amount(e.gross, c.currency)}
                  </Mark>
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
