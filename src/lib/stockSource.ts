export type StockSource = {
  label: string;
  kind: "dispatch" | "return" | "restock";
  note?: string;
};

// Pull the source hint from a stock_log new_value, e.g.
//   "148 (invoice INV-1001)"      → Dispatch INV-1001
//   "160 (restock: Jaipur lot 3)" → Restock, note "Jaipur lot 3"
// Restock is matched first because its note is free text and may itself mention
// an invoice or return number.
export function parseSourceHint(newValue: string): StockSource | null {
  const restock = newValue?.match(/^\S+ \(restock(?:: ([\s\S]*))?\)$/);
  if (restock) return { label: "Restock", kind: "restock", note: restock[1] };
  const inv = newValue?.match(/invoice\s+([A-Z0-9-]+)/i);
  if (inv) return { label: `Dispatch ${inv[1]}`, kind: "dispatch" };
  const ret = newValue?.match(/return\s+([A-Z0-9-]+)/i);
  if (ret) return { label: `Return ${ret[1]}`, kind: "return" };
  return null;
}
