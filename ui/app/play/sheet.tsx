import type { ReactNode } from "react";

import type { GameCase } from "@/lib/types";

import { amount, day, iban, unitPrice } from "./format";

const COUNTRY: Record<string, string> = {
  DE: "Germany",
  FR: "France",
  GB: "United Kingdom",
  NL: "Netherlands",
};

/** Invented letterheads, so that each supplier's paper looks like its own. */
const LOOK: Record<string, string> = {
  "Nordwerk Industrieteile GmbH": "steel",
  "Castellane Chimie SA": "serif",
  "Meridian Facility Services": "band",
  "Halstead Precision Ltd": "typed",
  "Delta Componenten B.V.": "orange",
};

/** A pen ring around the spot that matters, drawn only after the decision. */
export function Mark({ on, fine, children }: { on: boolean; fine: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return <mark className={fine ? "ring ring-fine" : "ring"}>{children}</mark>;
}

/** The invoice as a document. `decision` is null until the visitor has decided. */
export function Sheet({ c, decision }: { c: GameCase; decision: boolean | null }) {
  const { invoice } = c;
  const marked = (spot: GameCase["mark"]) => decision !== null && c.mark === spot;
  const initials = c.supplier
    .split(" ")
    .slice(0, 2)
    .map((word) => word[0])
    .join("");

  return (
    <section className="desk" aria-label="The invoice">
      <div className={`sheet sheet-${LOOK[c.supplier] ?? "steel"}`}>
        <header className="sheet-head">
          <span className="sheet-logo" aria-hidden="true">
            {initials}
          </span>
          <p className="sheet-from">
            <strong>{c.supplier}</strong>
            <br />
            {COUNTRY[c.country] ?? c.country}
            <br />
            VAT ID {c.tax_id}
          </p>
          <p className="sheet-title">Invoice</p>
        </header>

        <dl className="sheet-meta">
          <div>
            <dt>Invoice number</dt>
            <dd>
              <Mark on={marked("reference")} fine={c.should_pay}>
                {invoice.reference}
              </Mark>
            </dd>
          </div>
          <div>
            <dt>Date</dt>
            <dd>{day(invoice.date)}</dd>
          </div>
          {decision !== null && (
            <div className={decision ? "stamp stamp-paid" : "stamp"}>
              <dt className="visually-hidden">Your decision</dt>
              <dd>{decision ? "Paid" : "Stopped"}</dd>
            </div>
          )}
        </dl>

        <table className="sheet-lines">
          <thead>
            <tr>
              <th scope="col">Description</th>
              <th scope="col">Quantity</th>
              <th scope="col">Price per {c.unit}</th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>{invoice.item}</td>
              <td>
                <Mark on={marked("delivery")} fine={c.should_pay}>
                  {invoice.quantity} {c.units}
                </Mark>
              </td>
              <td>
                <Mark on={marked("surcharge")} fine={c.should_pay}>
                  {unitPrice(invoice.price, c.currency)}
                </Mark>
              </td>
              <td>{amount(invoice.amount, c.currency)}</td>
            </tr>
          </tbody>
        </table>

        <dl className="sheet-sums">
          <dt>Discounts</dt>
          <dd>
            <Mark on={marked("discounts")} fine={c.should_pay}>
              {invoice.discounts.length ? invoice.discounts.map((d) => `${d}%`).join(", then ") : "none"}
            </Mark>
          </dd>
          {invoice.surcharge > 0 && (
            <>
              <dt>Surcharge</dt>
              <dd>
                {unitPrice(invoice.surcharge, c.currency)} per {c.unit}
              </dd>
            </>
          )}
          <dt>Net</dt>
          <dd>{amount(invoice.net, c.currency)}</dd>
          <dt>VAT</dt>
          <dd>{amount(invoice.tax, c.currency)}</dd>
          <dt className="sheet-total">Total to pay</dt>
          <dd className="sheet-total">{amount(invoice.gross, c.currency)}</dd>
        </dl>

        {invoice.note && <p className="sheet-note">{invoice.note}</p>}

        {decision !== null && c.pen && (
          <p className={c.should_pay ? "pen pen-fine" : "pen"}>{c.pen}</p>
        )}

        <footer className="sheet-foot">
          Please pay to{" "}
          <Mark on={marked("iban")} fine={c.should_pay}>
            {iban(invoice.iban)}
          </Mark>
        </footer>
      </div>
    </section>
  );
}
