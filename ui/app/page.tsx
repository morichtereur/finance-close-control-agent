import Link from "next/link";

import { evaluation, queue } from "@/lib/data";
import { QueueTable } from "./queue-table";

export default function QueuePage() {
  const rows = queue();
  const report = evaluation();

  return (
    <>
      <header className="intro">
        <h1>Which invoices may be paid without a person looking?</h1>
        <p>
          Code compares every invoice with its order and goods receipt. Clean, small ones are cleared,
          the rest goes to a person. The model only explains what is wrong. Start with{" "}
          <Link href="/invoice/INV-00166/">INV-00166</Link>: a €46,812 overcharge that looks like a 1.09%
          rounding difference.
        </p>
        <p className="intro-more">
          New here? <Link href="/play/">Decide on six invoices yourself</Link> first. It takes two minutes.
        </p>
      </header>
      <dl className="stats">
        <div className="stat">
          <dt>Invoices</dt>
          <dd>{report.invoices}</dd>
        </div>
        <div className="stat">
          <dt>Cleared without a person</dt>
          <dd>{(report.touchless_rate * 100).toFixed(1)}%</dd>
        </div>
        <div className="stat">
          <dt>Something is off</dt>
          <dd>{report.invoices_with_findings}</dd>
        </div>
        <div className="stat">
          <dt>Sent to the model</dt>
          <dd>{report.model_calls}</dd>
        </div>
        <div className="stat">
          <dt>Cleared by mistake</dt>
          <dd className="is-zero">{report.false_auto_post_count}</dd>
        </div>
      </dl>
      <QueueTable rows={rows} />
    </>
  );
}
