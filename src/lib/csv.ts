export type ParsedRow = { name: string; qty: number; unit: "tray" | "tub" };

const UNIT_KEYS = ["unit", "size", "format", "pack", "type", "variant", "container"];

function unitFrom(...texts: string[]): "tray" | "tub" {
  return texts.some((t) => /\btubs?\b/i.test(t)) ? "tub" : "tray";
}

function splitLine(line: string, delim: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] as string;
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === delim && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim().replace(/^"|"$/g, ""));
}

const NAME_KEYS = ["product name", "flavour", "flavor", "product", "item", "description", "name", "sku"];
const QTY_KEYS = ["quantity", "qty", "units", "trays", "amount", "count", "ordered"];
const CUSTOMER_KEYS = ["customer", "wholesaler", "client", "account", "company", "buyer"];
const ORDER_NO_KEYS = ["order number", "order no", "order #"];
const STATUS_KEYS = ["order status", "status"];
const DELIVERY_KEYS = ["delivery date", "due date", "ship date"];
const REF_KEYS = ["reference", "invoice"];

/** Order statuses that still need fulfilling. */
export const OPEN_STATUSES = ["processing", "ordered"];

const SKIP_PRODUCTS = /^(freight|delivery|shipping|total|subtotal|sum)/i;

export type ParsedOrder = {
  /** Order number from the export, when present. */
  orderNumber: string | null;
  customer: string;
  reference: string | null;
  /** ISO yyyy-mm-dd delivery date from the export, when present. */
  deliveryDate: string | null;
  /** Lowercased status from the export (e.g. "delivered"), null when the file has no status column. */
  status: string | null;
  rows: ParsedRow[];
};

export type CsvResult = {
  orders: ParsedOrder[];
  headers: string[];
};

/** True when the order's status means it has already gone out (e.g. Delivered). */
export function isDelivered(o: ParsedOrder): boolean {
  return o.status !== null && !OPEN_STATUSES.includes(o.status);
}

/** dd/mm/yyyy hh:mm (or yyyy-mm-dd) -> yyyy-mm-dd */
function toIsoDate(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy)
    return `${dmy[3]}-${String(dmy[2]).padStart(2, "0")}-${String(dmy[1]).padStart(2, "0")}`;
  return null;
}

/** Parses a wholesale sales-platform export into one or more orders. */
export function parseOrderCsv(text: string): CsvResult {
  const clean = text.replace(/\r/g, "");
  const lines = clean.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { orders: [], headers: [] };

  const first = lines[0] ?? "";
  const delim =
    (first.match(/\t/g) ?? []).length > (first.match(/,/g) ?? []).length ? "\t" : ",";

  let headerIdx = 0;
  let headers: string[] = [];
  for (let i = 0; i < Math.min(lines.length, 10); i++) {
    const cells = splitLine(lines[i] ?? "", delim).map((c) => c.toLowerCase());
    const hasName = cells.some((c) => NAME_KEYS.some((k) => c.includes(k)));
    const hasQty = cells.some((c) => QTY_KEYS.some((k) => c.includes(k)));
    if (hasName && hasQty) {
      headerIdx = i;
      headers = cells;
      break;
    }
  }
  if (headers.length === 0) headers = splitLine(first, delim).map((c) => c.toLowerCase());

  const findCol = (keys: string[]) => {
    for (const k of keys) {
      const idx = headers.findIndex((h) => h === k);
      if (idx >= 0) return idx;
    }
    return headers.findIndex((h) => keys.some((k) => h.includes(k)));
  };

  let nameCol = findCol(NAME_KEYS);
  let qtyCol = findCol(QTY_KEYS);
  const customerCol = findCol(CUSTOMER_KEYS);
  const orderNoCol = findCol(ORDER_NO_KEYS);
  const statusCol = findCol(STATUS_KEYS);
  const deliveryCol = findCol(DELIVERY_KEYS);
  const refCol = findCol(REF_KEYS);
  if (nameCol < 0) nameCol = 0;
  if (qtyCol < 0) qtyCol = headers.length - 1;
  let unitCol = -1;
  for (const k of UNIT_KEYS) {
    const idx = headers.findIndex(
      (h, i) => i !== qtyCol && i !== nameCol && (h === k || h.includes(k)) && !/status|date/.test(h),
    );
    if (idx >= 0) {
      unitCol = idx;
      break;
    }
  }

  const map = new Map<string, ParsedOrder>();

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cells = splitLine(lines[i] ?? "", delim);
    const name = (cells[nameCol] ?? "").trim();
    const qty = Number((cells[qtyCol] ?? "").replace(/[^0-9.\-]/g, ""));
    if (!name || !Number.isFinite(qty) || qty === 0) continue;
    if (SKIP_PRODUCTS.test(name)) continue;

    const status = statusCol >= 0 ? (cells[statusCol] ?? "").trim().toLowerCase() || null : null;

    const orderNumber = orderNoCol >= 0 ? (cells[orderNoCol] ?? "").trim() || null : null;
    const customer = customerCol >= 0 ? (cells[customerCol] ?? "").trim() : "";
    const key = orderNumber ?? customer ?? "order";

    let order = map.get(key);
    if (!order) {
      order = {
        orderNumber,
        customer: customer || "Unknown wholesaler",
        reference: refCol >= 0 ? (cells[refCol] ?? "").trim() || null : null,
        deliveryDate: deliveryCol >= 0 ? toIsoDate(cells[deliveryCol] ?? "") : null,
        status,
        rows: [],
      };
      map.set(key, order);
    }

    const unit = unitFrom(unitCol >= 0 ? (cells[unitCol] ?? "") : "", name);
    const existing = order.rows.find((r) => r.name === name && r.unit === unit);
    if (existing) existing.qty += Math.round(Math.abs(qty));
    else order.rows.push({ name, qty: Math.round(Math.abs(qty)), unit });
  }

  return { orders: [...map.values()], headers };
}

export const normaliseProductName = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b\d+(?:\.\d+)?\s*(?:litres?|liters?|l|ml|kg|g)\b/g, " ")
    .replace(/\b(?:gelato|sorbetto|sorbetti|sorbet|flavou?r|trays?|tubs?)\b/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");

function similarity(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min((current[j - 1] ?? 0) + 1, (previous[j] ?? 0) + 1,
        (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = current;
  }
  return 1 - (previous[b.length] ?? 0) / Math.max(a.length, b.length);
}

export type FlavourAlias = { normalized_alias: string; flavour_id: string };

type Kind = "gelato" | "sorbetto";

function kindOf(s: string): Kind | null {
  if (/\bsorbett[oi]\b|\bsorbet\b/i.test(s)) return "sorbetto";
  if (/\bgelato\b/i.test(s)) return "gelato";
  return null;
}

/** Product name key that keeps the gelato/sorbetto word, so "Strawberry Gelato" and "Strawberry Sorbetto" stay apart. */
export function aliasKey(raw: string): string {
  const plain = normaliseProductName(raw);
  const kind = kindOf(raw);
  return plain && kind ? `${plain} ${kind}` : plain;
}

/** Same words in any order, ignoring "and": "Blackberry and Elderflower" is "Blackberry/Elderflower". */
const wordKey = (name: string) => name.split(" ").filter((w) => w !== "and").sort().join(" ");

/**
 * Staff-confirmed product names first, then the flavour's own full name, exact names (gelato/sorbetto
 * deciding between two), the same words in another order, conservative typos/plurals and unique contained names.
 */
export function matchFlavour<T extends { id: string; name: string }>(
  raw: string,
  flavours: T[],
  aliases: readonly FlavourAlias[] = [],
): T | null {
  const target = normaliseProductName(raw);
  if (!target) return null;
  const targetKey = aliasKey(raw);
  const targetKind = kindOf(raw);
  const candidates = flavours
    .filter((f) => !("active" in f) || f.active !== false)
    .map((flavour) => {
      const category = "category" in flavour ? flavour.category : null;
      return {
        flavour,
        name: normaliseProductName(flavour.name),
        // "Hazelnut (Nocciola)" is also just "Hazelnut".
        alt: normaliseProductName(flavour.name.replace(/\([^)]*\)/g, " ")),
        key: aliasKey(flavour.name),
        kind: kindOf(flavour.name) ?? (category === "gelato" || category === "sorbetto" ? category : null),
      };
    })
    .filter((f) => f.name);
  const learned = (key: string) => {
    const id = aliases.find((a) => a.normalized_alias === key)?.flavour_id;
    return candidates.find((f) => f.flavour.id === id)?.flavour ?? null;
  };

  const confirmed = learned(targetKey);
  if (confirmed) return confirmed;

  // The upload is word for word a flavour's own name, gelato/sorbetto included.
  const own = candidates.filter((f) => f.key === targetKey);
  if (own.length === 1) return own[0]?.flavour ?? null;

  const remembered = targetKey === target ? null : learned(target);
  if (remembered) return remembered;

  const exact = candidates.filter((f) => f.name === target || f.alt === target);
  if (exact.length) {
    if (exact.length === 1) return exact[0]?.flavour ?? null;
    const ofKind = targetKind ? exact.filter((f) => f.kind === targetKind) : [];
    return ofKind.length === 1 ? ofKind[0]?.flavour ?? null : null;
  }

  const targetWords = wordKey(target);
  const sameWords = candidates.filter((f) => wordKey(f.name) === targetWords || wordKey(f.alt) === targetWords);
  if (sameWords.length === 1) return sameWords[0]?.flavour ?? null;
  if (sameWords.length > 1) return null;

  // A near-identical full name (plural, typo) beats a shorter flavour found inside it:
  // "Pineapple Lumps" is Pineapple Lump, never Pineapple Sorbetto.
  const ranked = candidates.filter((f) => target.length >= 6 &&
    f.name.split(" ").length === target.split(" ").length)
    .map((f) => ({ ...f, score: similarity(target, f.name) }))
    .sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (best && best.score >= 0.88 && best.score - (ranked[1]?.score ?? 0) >= 0.1) return best.flavour;

  const contained = candidates.filter((f) => ` ${target} `.includes(` ${f.name} `));
  // Discard a shorter flavour only when it is contained in another complete flavour name.
  const specific = contained.filter((f) => !contained.some((other) =>
    other !== f && ` ${other.name} `.includes(` ${f.name} `)));
  return specific.length === 1 ? specific[0]?.flavour ?? null : null;
}
