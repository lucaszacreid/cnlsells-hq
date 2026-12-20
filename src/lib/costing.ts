import 'server-only';
import { db } from './db';

/** One sold item line, whatever the platform. */
export type Line = { sku?: string; skuId?: string; name?: string; qty: number; price: number };
export type CostSource = 'sku' | 'lots' | 'rule' | 'default' | 'percent' | 'none';
export const SOURCE_LABEL: Record<CostSource, string> = { sku: 'product cost list', lots: 'lot range', rule: 'keyword rule', default: 'live default', percent: '% of price', none: 'no cost set' };

export const PLATFORMS = [['tiktok', 'TikTok Shop'], ['whatnot', 'Whatnot'], ['ebay', 'eBay Live']] as const;
export const DEFAULT_FEES: Record<string, { pct: number; fixed: number }> = { tiktok: { pct: 5.1, fixed: 0 }, whatnot: { pct: 10.9, fixed: 30 }, ebay: { pct: 12.8, fixed: 30 } };

export async function platformFees(): Promise<Record<string, { pct: number; fixed: number }>> {
  const [s] = await db()`select platform_fees from settings where id = 1`;
  return { ...DEFAULT_FEES, ...(s?.platform_fees || {}) };
}

/** Pulls a lot number out of an item name like "ITEM ON SCREEN 214", "Lot 214" or "#214". */
export function lotNumber(text = '') {
  const m = String(text).match(/(?:lot|#|no\.?|item(?: on screen)?)\s*(\d{1,5})\b/i) || String(text).match(/\b(\d{1,5})\b(?!.*\d)/);
  return m ? Number(m[1]) : null;
}

/**
 * Builds the cost lookup for a live, in order of trust:
 * 1. product cost list (exact SKU, then exact name)  2. lot ranges set for this live
 * 3. keyword rules (longest keyword wins)  4. the live's default cost  5. a % of the sale price
 */
export async function costResolver(sessionId: number | null, defaultCpu: number) {
  const sql = db();
  const [products, rules, lots, [st]] = await Promise.all([
    sql`select sku, name, cost_pence from product_costs`,
    sql`select keyword, cost_pence from cost_rules order by length(keyword) desc`,
    sessionId ? sql`select lot_from, lot_to, cost_pence from session_lots where session_id = ${sessionId} order by (lot_to - lot_from)` : Promise.resolve([] as any[]),
    sql`select default_cost_pct from settings where id = 1`]);
  const bySku = new Map<string, number>(), byName = new Map<string, number>();
  for (const p of products as any[]) { if (p.sku) bySku.set(String(p.sku).toLowerCase(), Number(p.cost_pence)); if (p.name) byName.set(String(p.name).toLowerCase().trim(), Number(p.cost_pence)); }
  const pct = Number(st?.default_cost_pct) || 0;
  return (l: Line): { each: number; source: CostSource } => {
    const sku = (l.sku || '').toLowerCase(), id = (l.skuId || '').toLowerCase(), name = (l.name || '').toLowerCase().trim();
    for (const k of [sku, id]) if (k && bySku.has(k)) return { each: bySku.get(k)!, source: 'sku' };
    if (name && byName.has(name)) return { each: byName.get(name)!, source: 'sku' };
    const lot = lotNumber(l.name || l.sku);
    if (lot != null) { const r = (lots as any[]).find(x => lot >= x.lot_from && lot <= x.lot_to); if (r) return { each: Number(r.cost_pence), source: 'lots' }; }
    for (const r of rules as any[]) if (name.includes(String(r.keyword).toLowerCase())) return { each: Number(r.cost_pence), source: 'rule' };
    if (defaultCpu > 0) return { each: defaultCpu, source: 'default' };
    if (pct > 0) return { each: Math.round(l.price * pct / 100), source: 'percent' };
    return { each: 0, source: 'none' };
  };
}

/** "1-150 9.00 Tommy polos" lines → lot ranges. */
export function parseLotRanges(text: string) {
  const out: { from: number; to: number; cost: number; label: string }[] = [];
  for (const raw of String(text || '').split('\n')) {
    const m = raw.trim().match(/^(\d{1,5})\s*(?:-|–|to)\s*(\d{1,5})\s*[:,]?\s*£?\s*(\d+(?:\.\d{1,2})?)\s*(.*)$/i);
    if (m) out.push({ from: Math.min(+m[1], +m[2]), to: Math.max(+m[1], +m[2]), cost: Math.round(parseFloat(m[3]) * 100), label: m[4].trim() });
  }
  return out;
}
