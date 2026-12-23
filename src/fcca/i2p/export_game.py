"""Write the six invoices of the "Would you pay this invoice?" page.

The page lets a visitor decide first and then shows what two systems do with the
same invoice: this pipeline, and a simple check of the printed price and the
delivered quantity. Both decisions are worked out here from the exported
invoices, not in the interface, so a test can hold the page to the pipeline.

The six were picked by hand because they are instructive. They are not a sample,
and the page says so.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fcca.shared.config import get_settings

#: The printed price may differ by this much, as in config (price tolerance).
SIMPLE_TOLERANCE_PCT = 2.0
EARLIER_SHOWN = 3

UNITS = {
    "CAR": ("carton", "cartons"),
    "BOX": ("box", "boxes"),
    "PCE": ("piece", "pieces"),
    "HR": ("hour", "hours"),
    "L": ("litre", "litres"),
}

#: title, what is going on, what this pipeline does and why, the spot to mark on the
#: document, the note written next to it, and which amount is at stake.
CASES: dict[str, dict[str, str]] = {
    "INV-00056": {
        "title": "Nothing is wrong here",
        "why": "Price, quantity, delivery and bank account all match. There is no reason to wait.",
        "agent": "Every check passes and the amount is below 5,000, so nobody has to look.",
        "mark": "",
        "pen": "",
        "stake": "none",
    },
    "INV-00166": {
        "title": "The discounts are missing",
        "why": "The printed price is only {raw}% higher. But the order has three agreed discounts and "
        "the invoice has none. The real price is {real}% too high.",
        "agent": "It works out the price after discounts before comparing.",
        "mark": "discounts",
        "pen": "3 discounts missing! {stake} too much",
        "stake": "overcharge",
    },
    "INV-00265": {
        "title": "The bank account is new",
        "why": "Only the invoice itself says that the account has changed. Fraudsters do exactly this. "
        "Someone has to call the supplier on a number already on file.",
        "agent": "A changed bank account always goes to a person. No setting can switch that off.",
        "mark": "iban",
        "pen": "Not the account on file! Call them.",
        "stake": "gross",
    },
    "INV-00180": {
        "title": "It looks too expensive, but it is right",
        "why": "The price is {raw}% above the one on the order. But the order also has an agreed "
        "surcharge, and together they match.",
        "agent": "It sees that the price is right, but anything from 5,000 upwards still gets a second "
        "look. Here that was not needed.",
        "mark": "surcharge",
        "pen": "32.00 + 1.5368 agreed, ok",
        "stake": "none",
    },
    "INV-00029": {
        "title": "It has been sent before",
        "why": "The same amount came in on 2 May with the reference NL25750. This one says NL 25750. "
        "The extra space is the only difference in the number.",
        "agent": "It ignores spaces and small changes when it compares references.",
        "mark": "reference",
        "pen": "Same as NL25750 from 2 May!",
        "stake": "gross",
    },
    "INV-00087": {
        "title": "Nothing has arrived",
        "why": "The order is real and the price is right, but no delivery has been recorded.",
        "agent": "No delivery, no payment.",
        "mark": "delivery",
        "pen": "Nothing delivered yet!",
        "stake": "gross",
    },
}


def simple_check(detail: dict[str, Any]) -> tuple[bool, str]:
    """Compare what is printed: price within 2%, invoiced quantity delivered."""
    for line in detail["invoice"]["lines"]:
        ordered = _order_line(detail, line)
        printed = _printed_price(line["price"]) / _printed_price(ordered["price"]) - 1
        if abs(printed) * 100 > SIMPLE_TOLERANCE_PCT:
            return False, "The printed price is more than 2% away from the order."
        received = sum(
            r["quantity"]
            for r in detail["goods_receipts"]
            if (r["po_id"], r["po_line"]) == (line["po_id"], line["po_line"])
        )
        if abs(received - line["quantity"]) > 1e-6:
            return False, "The delivered quantity does not match."
    return True, "The printed price is within 2% and the quantity matches."


def _printed_price(price: dict[str, Any]) -> float:
    return float(price["list_price"]) / float(price["price_unit"])


def _order_line(detail: dict[str, Any], line: dict[str, Any]) -> dict[str, Any]:
    order = detail["purchase_orders"][line["po_id"]]
    found: dict[str, Any] = next(o for o in order["lines"] if o["po_line"] == line["po_line"])
    return found


def build(ui_data: Path, labels: list[dict[str, Any]]) -> dict[str, Any]:
    details = {
        d["invoice_id"]: d
        for d in (
            json.loads(p.read_text(encoding="utf-8"))
            for p in sorted((ui_data / "invoices").glob("INV-?????.json"))
        )
    }
    expected = {item["invoice_id"]: item["expected_exception"] for item in labels}
    tiers = {k: d["routing"]["tier"] for k, d in details.items()}
    return {
        "cases": [_case(k, text, details, expected[k]) for k, text in CASES.items()],
        "all": {
            "invoices": len(details),
            "paid_alone": sum(t == "auto_clear" for t in tiers.values()),
            "paid_by_mistake": sum(
                tiers[k] == "auto_clear" and expected[k] != "no_exception" for k in details
            ),
            "needless": sum(
                tiers[k] != "auto_clear" and expected[k] == "no_exception" for k in details
            ),
        },
    }


def _case(
    invoice_id: str, text: dict[str, str], details: dict[str, Any], expected: str
) -> dict[str, Any]:
    detail = details[invoice_id]
    invoice = detail["invoice"]
    (line,) = invoice["lines"]
    ordered = _order_line(detail, line)
    comparison = detail["result"]["resolutions"][0]["price"]
    raw = (_printed_price(line["price"]) / _printed_price(ordered["price"]) - 1) * 100
    paid, reason = simple_check(detail)
    stakes = {
        "none": 0.0,
        "gross": invoice["stated_total_gross"],
        "overcharge": comparison["line_residual_abs"],
    }
    earlier = sorted(
        (
            d["invoice"]
            for d in details.values()
            if d["invoice"]["vendor_id"] == invoice["vendor_id"]
            and (d["invoice"]["received_date"], d["invoice_id"])
            < (invoice["received_date"], invoice_id)
        ),
        key=lambda i: (
            abs(i["stated_total_gross"] - invoice["stated_total_gross"]),
            i["invoice_id"],
        ),
    )[:EARLIER_SHOWN]
    one, many = UNITS[line["uom"]]
    return {
        "invoice_id": invoice_id,
        "supplier": detail["vendor"]["name"],
        "country": detail["vendor"]["country"],
        "tax_id": detail["vendor"]["tax_id"],
        "bank_name": detail["vendor"]["bank_name"],
        "payment_days": int(detail["vendor"]["payment_terms"].removeprefix("NT")),
        "mark": text["mark"],
        "pen": text["pen"].format(stake=f"{stakes[text['stake']]:,.2f}"),
        "currency": invoice["currency"],
        "invoice": {
            "reference": invoice["vendor_reference"],
            "date": invoice["invoice_date"],
            "received": invoice["received_date"],
            "item": line["description"],
            "item_no": line["supplier_item_no"],
            "order": line["po_id"],
            "tax_rate": line["tax_rate"],
            "quantity": line["quantity"],
            "price": line["price"]["list_price"],
            "amount": round(line["quantity"] * _printed_price(line["price"]), 2),
            "discounts": line["price"]["discount_pct"],
            "surcharge": line["price"]["surcharge_per_unit"],
            "net": invoice["stated_total_net"],
            "tax": invoice["stated_total_tax"],
            "gross": invoice["stated_total_gross"],
            "iban": invoice["stated_bank_iban"],
            "note": invoice["free_text"],
        },
        "order": {
            "quantity": ordered["quantity"],
            "price": ordered["price"]["list_price"],
            "discounts": ordered["price"]["discount_pct"],
            "surcharge": ordered["price"]["surcharge_per_unit"],
        },
        "unit": one,
        "units": many,
        "delivered": [
            {"date": r["receipt_date"], "quantity": r["quantity"]} for r in detail["goods_receipts"]
        ],
        "iban_on_file": detail["vendor"]["bank_iban"],
        "earlier": [
            {
                "received": i["received_date"],
                "reference": i["vendor_reference"],
                "gross": i["stated_total_gross"],
                "same": i["stated_total_gross"] == invoice["stated_total_gross"],
            }
            for i in earlier
        ],
        "should_pay": expected == "no_exception",
        "at_stake": round(stakes[text["stake"]], 2),
        "title": text["title"],
        "why": text["why"].format(
            raw=f"{raw:.2f}".rstrip("0").rstrip("."), real=f"{comparison['residual_pct']:.2f}"
        ),
        "agent": {"pays": detail["routing"]["tier"] == "auto_clear", "reason": text["agent"]},
        "simple": {"pays": paid, "reason": reason},
    }


def main() -> int:
    settings = get_settings()
    labels = json.loads(settings.i2p_labels_path.read_text(encoding="utf-8"))
    ui_data = settings.base_dir / "ui/data"
    target = ui_data / "game.json"
    target.write_text(
        json.dumps(build(ui_data, labels), indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(target)
    return 0


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
