const SYMBOL: Record<string, string> = { EUR: "€", GBP: "£" };

function digits(value: number, currency: string, most: number): string {
  const text = value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: most });
  return `${SYMBOL[currency] ?? `${currency} `}${text}`;
}

export const amount = (value: number, currency: string) => digits(value, currency, 2);

/** Unit prices keep four decimals, so quantity times price gives the printed amount. */
export const unitPrice = (value: number, currency: string) => digits(value, currency, 4);

export function day(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const iban = (value: string) => value.replace(/(.{4})(?=.)/g, "$1 ");

/** Figures on the paper itself carry no symbol, the total names the currency. */
export const plain = (value: number, most = 2) =>
  value.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: most });

export const dotted = (iso: string) => iso.split("-").reverse().join(".");
