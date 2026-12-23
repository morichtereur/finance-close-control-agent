import type { ReactNode } from "react";

import type { GameCase } from "@/lib/types";

import { dotted, iban, plain } from "./format";

const COUNTRY: Record<string, string> = {
  DE: "Germany",
  FR: "France",
  GB: "United Kingdom",
  NL: "Netherlands",
};

/** Each invented supplier prints its invoices in its own way. */
const LOOK: Record<string, string> = {
  "Nordwerk Industrieteile GmbH": "office",
  "Castellane Chimie SA": "serif",
  "Meridian Facility Services": "centred",
  "Halstead Precision Ltd": "typed",
  "Delta Componenten B.V.": "boxed",
};

/** Uneven ink for the stamp. Rendered once per page, used from the style sheet. */
export function Ink() {
  return (
    <svg width="0" height="0" className="ink" aria-hidden="true">
      <filter id="ink" x="-5%" y="-10%" width="110%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="4" result="grain" />
        <feDisplacementMap in="SourceGraphic" in2="grain" scale="1.6" result="rough" />
        <feColorMatrix in="grain" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -5 0 0 4" result="gaps" />
        <feComposite in="rough" in2="gaps" operator="in" />
      </filter>
    </svg>
  );
}

/** A pen ring around the spot that matters, drawn only after the decision. */
export function Mark({ on, fine, children }: { on: boolean; fine: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return (
    <mark className={fine ? "ring ring-fine" : "ring"}>
      {children}
      <svg viewBox="0 0 120 60" preserveAspectRatio="none" aria-hidden="true">
        <path d="M88 9C62 1 24 5 10 20C-3 36 16 53 52 56C88 58 117 46 115 28C113 12 82 3 46 7C36 8 27 11 21 15" />
      </svg>
    </mark>
  );
}

/** The invoice as a printed page. `decision` is null until the visitor has decided. */
export function Sheet({ c, decision }: { c: GameCase; decision: boolean | null }) {
  const { invoice } = c;
  const decided = decision !== null;
  const marked = (spot: GameCase["mark"]) => decided && c.mark === spot;

  return (
    <section className={`sheet sheet-${LOOK[c.supplier] ?? "office"}`} aria-label="The invoice">
      <header className="sheet-head">
        <p className="sheet-name">{c.supplier}</p>
        <p className="sheet-small">
          {COUNTRY[c.country] ?? c.country}
          <br />
          {c.country === "DE" ? "VAT ID" : "German VAT ID"} {c.tax_id}
        </p>
      </header>

      <div className="sheet-meta">
        <p className="sheet-title">
          Invoice{" "}
          <Mark on={marked("reference")} fine={c.should_pay}>
            {invoice.reference}
          </Mark>
        </p>
        <p className="sheet-small">
          Date {dotted(invoice.date)}
          <br />
          Your order {invoice.order}
          <br />
          Payment within {c.payment_days} days
        </p>
      </div>

      <table>
        <thead>
          <tr>
            <th scope="col">Item</th>
            <th scope="col">Qty</th>
            <th scope="col">Price per {c.unit}</th>
            <th scope="col">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              {invoice.item}
              <br />
              <span className="sheet-small">{invoice.item_no}</span>
            </td>
            <td>
              <Mark on={marked("delivery")} fine={c.should_pay}>
                {invoice.quantity} {c.units}
              </Mark>
            </td>
            <td>
              <Mark on={marked("surcharge")} fine={c.should_pay}>
                {plain(invoice.price, 4)}
              </Mark>
            </td>
            <td>{plain(invoice.amount)}</td>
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
            <dt>Surcharge per {c.unit}</dt>
            <dd>{plain(invoice.surcharge, 4)}</dd>
          </>
        )}
        <dt>Net</dt>
        <dd>{plain(invoice.net)}</dd>
        <dt>VAT {invoice.tax_rate}%</dt>
        <dd>{plain(invoice.tax)}</dd>
        <dt className="sheet-total">Total {c.currency}</dt>
        <dd className="sheet-total">{plain(invoice.gross)}</dd>
      </dl>

      {/* Kept free from the start, so that nothing moves when the pen comes out. */}
      <div className="sheet-hand">
        {decided && c.pen && <p className={c.should_pay ? "pen pen-fine" : "pen"}>{c.pen}</p>}
        {decided && <p className={decision ? "stamp stamp-paid" : "stamp"}>{decision ? "PAID" : "STOPPED"}</p>}
      </div>

      {invoice.note && <p className="sheet-note">{invoice.note}</p>}

      <footer className="sheet-small">
        {/* On a changed account the bank is unknown, so only the number is printed. */}
        {invoice.iban === c.iban_on_file ? `${c.bank_name}, ` : ""}IBAN{" "}
        <Mark on={marked("iban")} fine={c.should_pay}>
          {iban(invoice.iban)}
        </Mark>
      </footer>
    </section>
  );
}
