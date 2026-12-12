import 'server-only';
import { db } from './db';
import { getSettings } from './finance';
import { addDays, daysBetween, parse, today } from './dates';

/**
 * Profit & insights engine.
 * Stock is costed first-in-first-out by batch (each stock invoice keeps its own cost per item) instead of one blended
 * average, so a stream selling £3 T-shirts and a stream selling £10 fleeces each get their real margin.
 */

const N = (x: unknown) => Number(x) || 0;

export type Batch = {
  id: number; supplier: string; invoice_no: string; date: string; units: number; cost: number; unitCost: number;
  sold: number; left: number; revenue: number; net: number; firstSale: string | null; lastSale: string | null;
  paidBackOn: string | null; profitSoFar: number; marginOnSold: number; projected: number; projectedMargin: number;
};
export type StreamRow = {
  id: number; date: string; title: string; platform: string; hour: number | null; mins: number; items: number; gross: number;
  fees: number; feesEstimated: boolean; cogs: number; profit: number; marginStock: number; marginFees: number; aov: number; perHour: number | null;
  batches: string[];
};
export type Group = { label: string; streams: number; items: number; gross: number; aov: number; margin: number; profit: number; perHour: number | null };
export type Tip = { tone: 'good' | 'bad' | 'warn'; title: string; detail: string };

function group(rows: StreamRow[], key: (r: StreamRow) => string | null, order?: string[], basis: 'stock' | 'fees' = 'fees'): Group[] {
  const m = new Map<string, StreamRow[]>();
  for (const r of rows) { const k = key(r); if (!k) continue; (m.get(k) ?? m.set(k, []).get(k)!).push(r); }
  const out = [...m.entries()].map(([label, rs]) => {
    const items = rs.reduce((a, r) => a + r.items, 0), gross = rs.reduce((a, r) => a + r.gross, 0);
    const cogs = rs.reduce((a, r) => a + r.cogs, 0), fees = rs.reduce((a, r) => a + r.fees, 0);
    const mins = rs.reduce((a, r) => a + r.mins, 0);
    const profit = gross - cogs - fees;
    return { label, streams: rs.length, items, gross, aov: items ? gross / items : 0,
      margin: gross ? (basis === 'stock' ? (gross - cogs) / gross : profit / gross) : 0, profit, perHour: mins ? profit / (mins / 60) : null };
  });
  return order ? out.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label)) : out;
}

export async function insights(asOf = today()) {
  const sql = db();
  const s = await getSettings() as any;
  const target = (N(s.target_margin) || 50) / 100;
  const basis: 'stock' | 'fees' = s.margin_basis === 'stock' ? 'stock' : 'fees';
  const vatReg = !!s.vat_registered;

  // when each batch really arrived: the earliest of its invoice date, received date, or the day it was paid from the bank
  // (an invoice keyed in later often carries the wrong date)
  const invs = await sql`select i.id, i.supplier, i.invoice_no, i.units, i.total_pence, coalesce(i.vat_pence,0) vat_pence, i.status,
      least(i.order_date, coalesce(i.received_date, i.order_date),
        (select min(b.date) from bank_txns b where b.amount_pence < 0 and abs(-b.amount_pence - i.total_pence) <= 100
           and lower(regexp_replace(b.description, '[^a-zA-Z0-9]', '', 'g')) like '%' || lower(regexp_replace(i.supplier, '[^a-zA-Z0-9]', '', 'g')) || '%'))::text d
    from stock_invoices i where i.units > 0 and i.status = 'received'`;
  invs.sort((a: any, b: any) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.id - b.id));
  const streams = await sql`select id, date, title, platform, start_at, duration_mins, items_sold, gross_pence, fees_pence, shipping_pence, refunds_pence, cogs_pence
    from streams where items_sold > 0 and date <= ${asOf} order by date, start_at nulls first, id`;
  // wholesale deals that consume general stock (brokered deals and deals with their own cost carry their own cost)
  const deals = await sql`select d.id, d.date, d.units, d.total_pence - d.credit_used_pence rev, d.cost_pence, d.deal_type,
      (select coalesce(sum(units),0) from deal_stock ds where ds.deal_id = d.id) alloc
    from wholesale_deals d where d.status <> 'cancelled' and d.date <= ${asOf} order by d.date, d.id`;

  // fee rate: streams with fees entered, otherwise your estimate, otherwise TikTok's typical ~15%
  const withFees = streams.filter((r: any) => N(r.fees_pence) > 0 && r.platform === 'tiktok');
  const fg = withFees.reduce((a: number, r: any) => a + N(r.gross_pence), 0), ff = withFees.reduce((a: number, r: any) => a + N(r.fees_pence), 0);
  const feeRate = fg > 0 ? ff / fg : s.fee_pct != null ? N(s.fee_pct) / 100 : 0.15;
  const feeSource = fg > 0 ? `from ${withFees.length} stream${withFees.length === 1 ? '' : 's'} with fees entered` : s.fee_pct != null ? 'your estimate on The numbers' : 'TikTok typical';

  const batches: Batch[] = invs.map((i: any) => {
    const cost = N(i.total_pence) - (vatReg ? N(i.vat_pence) : 0);
    return { id: i.id, supplier: i.supplier, invoice_no: i.invoice_no, date: i.d, units: N(i.units), cost, unitCost: cost / N(i.units),
      sold: 0, left: N(i.units), revenue: 0, net: 0, firstSale: null, lastSale: null, paidBackOn: null, profitSoFar: 0, marginOnSold: 0, projected: 0, projectedMargin: 0 };
  });
  const lastCost = batches.length ? batches[batches.length - 1].unitCost : 0;
  // units linked to a specific wholesale deal come off their own batch at that deal's price
  const alloc = await sql`select ds.invoice_id, ds.units, d.date, (d.total_pence - d.credit_used_pence)::numeric / nullif(d.units, 0) aov
    from deal_stock ds join wholesale_deals d on d.id = ds.deal_id where d.status <> 'cancelled' and d.date <= ${asOf}`;
  for (const a of alloc) {
    const b = batches.find(b => b.id === a.invoice_id); if (!b) continue;
    const u = Math.min(b.left, N(a.units)); b.left -= u; b.sold += u; b.revenue += u * N(a.aov); b.net += u * N(a.aov);
    b.firstSale ??= a.date; b.lastSale = a.date; if (!b.paidBackOn && b.net >= b.cost) b.paidBackOn = a.date;
  }
  // consume stock first-in-first-out; only batches that had arrived by the sale date (or any, if none had)
  function consume(date: string, qty: number, aov: number, netPerItem: number) {
    let cogs = 0, left = qty; const used: string[] = [];
    for (const b of batches) {
      if (left <= 0) break;
      if (b.left <= 0 || b.date > date) continue;
      const take = Math.min(b.left, left);
      b.left -= take; b.sold += take; left -= take; cogs += take * b.unitCost;
      b.revenue += take * aov; b.net += take * netPerItem; b.firstSale ??= date; b.lastSale = date;
      if (!b.paidBackOn && b.net >= b.cost) b.paidBackOn = date;
      used.push(`${b.supplier}${b.invoice_no ? ' ' + b.invoice_no : ''}`);
    }
    if (left > 0) { // sold more than the invoices say you bought (packs split, missing invoices): cost at the latest batch price
      for (const b of batches) { if (left <= 0) break; if (b.left > 0) { const take = Math.min(b.left, left); b.left -= take; b.sold += take; left -= take; cogs += take * b.unitCost; b.revenue += take * aov; b.net += take * netPerItem; b.firstSale ??= date; b.lastSale = date; if (!b.paidBackOn && b.net >= b.cost) b.paidBackOn = date; } }
      cogs += left * lastCost;
    }
    return { cogs, used: [...new Set(used)], over: left };
  }

  // merge sales in date order
  type Ev = { kind: 'stream'; r: any } | { kind: 'deal'; r: any };
  const evs: Ev[] = [...streams.map((r: any) => ({ kind: 'stream' as const, r })), ...deals.map((r: any) => ({ kind: 'deal' as const, r }))]
    .sort((a, b) => (a.r.date < b.r.date ? -1 : a.r.date > b.r.date ? 1 : 0));
  const rows: StreamRow[] = [];
  let oversold = 0, dealRev = 0, dealCogs = 0;
  for (const e of evs) {
    if (e.kind === 'deal') {
      const d = e.r, units = N(d.units), rev = N(d.rev);
      dealRev += rev;
      if (d.cost_pence != null) { dealCogs += N(d.cost_pence); continue; }
      if (d.deal_type === 'broker' || N(d.alloc) > 0 || !units) continue;
      const c = consume(d.date, units, rev / units, rev / units); dealCogs += c.cogs; oversold += c.over;
      continue;
    }
    const r = e.r, items = N(r.items_sold), gross = N(r.gross_pence);
    const feesEntered = N(r.fees_pence) + N(r.shipping_pence) + N(r.refunds_pence);
    const fees = feesEntered > 0 ? feesEntered : Math.round(gross * (r.platform === 'tiktok' ? feeRate : feeRate));
    const aov = items ? gross / items : 0;
    const c = consume(r.date, items, aov, items ? (gross - fees) / items : 0); oversold += c.over;
    const cogs = r.cogs_pence != null ? N(r.cogs_pence) : c.cogs;
    const hour = r.start_at ? Number((String(r.start_at).match(/\b(\d{1,2}):\d{2}/) || [])[1]) : NaN;
    const mins = N(r.duration_mins);
    rows.push({ id: r.id, date: r.date, title: r.title || 'Stream', platform: r.platform, hour: Number.isFinite(hour) ? hour : null, mins, items, gross,
      fees, feesEstimated: !(feesEntered > 0), cogs, profit: gross - fees - cogs, marginStock: gross ? (gross - cogs) / gross : 0,
      marginFees: gross ? (gross - fees - cogs) / gross : 0, aov, perHour: mins ? (gross - fees - cogs) / (mins / 60) : null, batches: c.used });
  }

  // recent pace (last 14 days of streams) for projections
  const recent = rows.filter(r => r.date > addDays(asOf, -14));
  const rItems = recent.reduce((a, r) => a + r.items, 0), rGross = recent.reduce((a, r) => a + r.gross, 0), rFees = recent.reduce((a, r) => a + r.fees, 0);
  const recentAov = rItems ? rGross / rItems : 0, recentNetAov = rItems ? (rGross - rFees) / rItems : 0;
  for (const b of batches) {
    b.profitSoFar = b.net - b.cost; // cash view: what this batch has brought in after fees, less what it cost
    b.marginOnSold = b.revenue ? (b.net - b.sold * b.unitCost) / b.revenue : 0;
    b.projected = b.net + b.left * recentNetAov - b.cost;
    const projRev = b.revenue + b.left * recentAov;
    b.projectedMargin = projRev ? b.projected / projRev : 0;
  }

  // totals
  const all = (rs: StreamRow[]) => {
    const items = rs.reduce((a, r) => a + r.items, 0), gross = rs.reduce((a, r) => a + r.gross, 0), fees = rs.reduce((a, r) => a + r.fees, 0), cogs = rs.reduce((a, r) => a + r.cogs, 0);
    return { items, gross, fees, cogs, profit: gross - fees - cogs, aov: items ? gross / items : 0, costPerItem: items ? cogs / items : 0,
      marginStock: gross ? (gross - cogs) / gross : 0, marginFees: gross ? (gross - fees - cogs) / gross : 0 };
  };
  const total = all(rows), last7 = all(rows.filter(r => r.date > addDays(asOf, -7))), prev = all(rows.filter(r => r.date <= addDays(asOf, -7) && r.date > addDays(asOf, -35)));
  const [run] = await sql`select (select coalesce(sum(amount_pence),0) from expenses where date > ${addDays(asOf, -30)})::bigint
    + (select coalesce(sum(s.pay_pence),0) from shifts s join people p on p.id = s.person_id where p.active and s.date > ${addDays(asOf, -30)})::bigint t`;
  const [items30] = await sql`select coalesce(sum(items_sold),0)::bigint n from streams where date > ${addDays(asOf, -30)}`;
  const runPerItem = N(items30.n) ? N(run.t) / N(items30.n) : 0;

  // what's left on the shelf and what it needs to sell at
  const leftUnits = batches.reduce((a, b) => a + b.left, 0), leftCost = batches.reduce((a, b) => a + b.left * b.unitCost, 0);
  const leftAvgCost = leftUnits ? leftCost / leftUnits : 0;
  const curCost = last7.items ? last7.costPerItem : total.costPerItem;
  const reqAov = (cost: number) => basis === 'stock' ? cost / (1 - target) : cost / Math.max(0.05, 1 - feeRate - target);
  const maxBuy = (aov: number) => basis === 'stock' ? aov * (1 - target) : aov * Math.max(0, 1 - feeRate - target);
  const breakeven = (cost: number) => (cost + runPerItem) / (1 - feeRate);

  const marginOf = (x: { marginStock: number; marginFees: number }) => basis === 'stock' ? x.marginStock : x.marginFees;
  const live = rows.filter(r => r.platform === 'tiktok' || r.platform === 'whatnot');
  const dur = group(live.filter(r => r.mins > 0), r => r.mins < 60 ? 'Under 1 hour' : r.mins < 180 ? '1–3 hours' : '3 hours +', ['Under 1 hour', '1–3 hours', '3 hours +'], basis);
  const tod = group(live.filter(r => r.hour != null), r => r.hour! >= 4 && r.hour! < 12 ? 'Morning (4am–12)' : r.hour! >= 12 && r.hour! < 17 ? 'Afternoon (12–5pm)' : 'Evening (5pm+)', ['Morning (4am–12)', 'Afternoon (12–5pm)', 'Evening (5pm+)'], basis);
  const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const dow = group(live, r => DAYS[(parse(r.date).getUTCDay() + 6) % 7], DAYS, basis);
  const pace = group(live.filter(r => r.mins >= 30), r => { const ph = r.items / (r.mins / 60); return ph < 45 ? 'Under 45 items/hour' : ph < 70 ? '45–70 items/hour' : '70+ items/hour'; }, ['Under 45 items/hour', '45–70 items/hour', '70+ items/hour'], basis);
  // weeks (Monday start)
  const wk = (d: string) => addDays(d, -((parse(d).getUTCDay() + 6) % 7));
  const weeks = group(live, r => wk(r.date), undefined, basis).sort((a, b) => (a.label < b.label ? -1 : 1)).slice(-10);

  const count = s.stock_count != null ? N(s.stock_count) : null;
  // ---- suggestions, each backed by your numbers ----
  const tips: Tip[] = [];
  const pct = (x: number) => `${Math.round(x * 100)}%`, money = (p: number) => '£' + (p / 100).toFixed(2), k = (p: number) => '£' + Math.round(p / 100).toLocaleString('en-GB');
  const mNow = marginOf(last7.items ? last7 : total);
  tips.push(mNow >= target
    ? { tone: 'good', title: `On target: ${pct(mNow)} margin over the last 7 days`, detail: `Your target is ${pct(target)} ${basis === 'stock' ? 'after stock' : 'after stock and fees'}. Keep the price per item above ${money(reqAov(curCost))}.` }
    : { tone: 'bad', title: `${pct(mNow)} margin over the last 7 days, target ${pct(target)}`, detail: `To hit ${pct(target)} on stock costing ${money(curCost)} an item you need ${money(reqAov(curCost))} per item; you're averaging ${money(last7.aov || total.aov)}. Either lift starting prices or buy at ${money(maxBuy(last7.aov || total.aov))} an item or less.` });
  if (prev.items && last7.items && Math.abs(last7.aov / prev.aov - 1) >= 0.1) {
    // price per item moves with the stock mix, so judge it by margin, not AOV alone
    const up = last7.aov > prev.aov, mNow7 = marginOf(last7), mPrev = marginOf(prev), dm = mNow7 - mPrev;
    const mixOnly = Math.abs(dm) < 0.03;
    tips.push({ tone: dm >= -0.03 ? 'good' : 'warn', title: `Price per item ${up ? 'up' : 'down'} ${pct(Math.abs(last7.aov / prev.aov - 1))} this week${mixOnly ? ', margin steady' : `, margin ${dm > 0 ? 'up' : 'down'} ${Math.round(Math.abs(dm) * 100)} points`}`,
      detail: `${money(last7.aov)} an item in the last 7 days against ${money(prev.aov)} in the four weeks before; stock cost ${money(last7.costPerItem)} against ${money(prev.costPerItem)}. ${mixOnly ? "That's the stock mix changing, not a problem: margin is what counts." : dm < 0 ? 'Margin has dropped too: starting prices are too low for this stock, or the stock is too dear for what it sells at.' : 'Better margin as well: keep doing it.'}` });
  }
  const short = dur.find(g => g.label === 'Under 1 hour'), long = dur.find(g => g.label === '3 hours +');
  if (short && short.streams >= 2 && long && short.aov < long.aov * 0.75) tips.push({ tone: 'bad', title: 'Short streams sell too cheap', detail: `Streams under an hour average ${money(short.aov)} an item (${pct(short.margin)} margin, ${k(short.profit)} profit across ${short.streams}); 3-hour-plus streams average ${money(long.aov)}. Skip short streams or don't run £1 starts on them.` });
  const okTod = tod.filter(g => g.streams >= 2).sort((a, b) => (b.perHour ?? 0) - (a.perHour ?? 0));
  if (okTod.length >= 2 && (okTod[0].perHour ?? 0) > (okTod[okTod.length - 1].perHour ?? 0) * 1.25) tips.push({ tone: 'good', title: `${okTod[0].label.split(' (')[0]} streams earn the most per hour`, detail: `${k(okTod[0].perHour ?? 0)} profit an hour and ${money(okTod[0].aov)} an item, against ${k(okTod[okTod.length - 1].perHour ?? 0)} an hour for ${okTod[okTod.length - 1].label.split(' (')[0].toLowerCase()} streams.` });
  const okDow = dow.filter(g => g.streams >= 2).sort((a, b) => b.aov - a.aov);
  if (okDow.length >= 3 && okDow[0].aov > okDow[okDow.length - 1].aov * 1.25) tips.push({ tone: 'good', title: `${okDow[0].label} is your best day`, detail: `${money(okDow[0].aov)} an item on ${okDow[0].label}s against ${money(okDow[okDow.length - 1].aov)} on ${okDow[okDow.length - 1].label}s. Save your best stock for ${okDow[0].label}.` });
  const fast = pace.find(g => g.label === '70+ items/hour'), slow = pace.find(g => g.label === 'Under 45 items/hour');
  if (fast && slow && fast.streams >= 2 && slow.streams >= 2 && fast.aov < slow.aov * 0.8) tips.push({ tone: 'warn', title: 'Going faster lowers the price', detail: `Streams selling 70+ items an hour average ${money(fast.aov)} an item; under 45 an hour average ${money(slow.aov)}. Fewer, better lots can make more than rushing through stock.` });
  if (leftUnits > 0) tips.push({ tone: leftAvgCost > curCost * 1.1 ? 'warn' : 'good', title: `Stock on the shelf needs ${money(reqAov(leftAvgCost))} an item for ${pct(target)}`, detail: `About ${leftUnits.toLocaleString('en-GB')} items left costing ${money(leftAvgCost)} each on average (${k(leftCost)} in total). Break-even is ${money(breakeven(leftAvgCost))}. Set starting prices on the dearer lines so they can't sell below that.` });
  const weak = batches.filter(b => b.sold >= 20 && b.marginOnSold < target - 0.1).sort((a, b) => a.marginOnSold - b.marginOnSold)[0];
  if (weak) tips.push({ tone: 'warn', title: `${weak.supplier} ${weak.invoice_no} is selling below target`, detail: `${pct(weak.marginOnSold)} margin on what's sold so far (cost ${money(weak.unitCost)} an item, selling around ${money(weak.revenue / Math.max(1, weak.sold))}). Don't rebuy this at the same price: at your current prices you'd want to pay ${money(maxBuy(recentAov || total.aov))} or less.` });
  const star = batches.filter(b => b.sold >= 20 && b.marginOnSold >= target).sort((a, b) => b.marginOnSold - a.marginOnSold)[0];
  if (star) tips.push({ tone: 'good', title: `${star.supplier} ${star.invoice_no} is your best buy`, detail: `${pct(star.marginOnSold)} margin at ${money(star.unitCost)} an item. More of this kind of stock gets you to ${pct(target)}.` });
  if (count != null && Math.abs(count - leftUnits) > Math.max(50, leftUnits * 0.15)) tips.push({ tone: 'warn', title: `Your count (${count.toLocaleString('en-GB')}) and the invoices (${leftUnits.toLocaleString('en-GB')}) don't agree`, detail: count > leftUnits ? 'You have more items than the invoices account for. Usually packs sold split up (e.g. 5-pack boxers sold as 5 lots) or missing invoices. Set "Sold as" on those invoice lines and the cost per item corrects itself.' : 'You have fewer items than expected: stock given away, lost, or items sold that were never invoiced.' });
  if (oversold > 0) tips.push({ tone: 'warn', title: `${oversold.toLocaleString('en-GB')} more items sold than invoices cover`, detail: 'Either some stock invoices are missing or packs were split into single lots. Add them so the cost per item is right.' });
  if (feeSource !== `from ${withFees.length} stream${withFees.length === 1 ? '' : 's'} with fees entered` || withFees.length === 0) tips.push({ tone: 'warn', title: `Fees are an estimate (${pct(feeRate)})`, detail: 'Import the TikTok Earnings export or add fees on streams to make every margin exact.' });

  // ---- profit from the stock count (the accountant's way): sales − fees − (opening stock + stock bought − stock left) − costs ----
  const [allSales] = await sql`select (select coalesce(sum(gross_pence),0) from streams where date <= ${asOf})::bigint s,
    (select coalesce(sum(total_pence - credit_used_pence),0) from wholesale_deals where status <> 'cancelled' and date <= ${asOf})::bigint w,
    (select coalesce(sum(amount_pence),0) from expenses where date <= ${asOf})::bigint e,
    (select coalesce(sum(pay_pence),0) from shifts where date <= ${asOf})::bigint l`;
  const [noinv] = await sql`select coalesce(sum(substring(note from 'noinvoice:([0-9]+)')::bigint),0)::bigint t from bank_txns where note like '%noinvoice:%'`;
  const allFees = rows.reduce((a, r) => a + r.fees, 0);
  const bought = batches.reduce((a, b) => a + b.cost, 0), boughtUnits = batches.reduce((a, b) => a + b.units, 0);
  const unmatchedStock = N(noinv.t); // paid to suppliers from the bank with no invoice in the HQ (assumed arrived)
  const opening = N(s.opening_stock_pence);
  const shelfCost = s.shelf_cost_pence != null ? N(s.shelf_cost_pence) : boughtUnits ? bought / boughtUnits : 0;
  const closing = count != null ? count * shelfCost : null;
  const salesAll = N(allSales.s) + N(allSales.w), running = N(allSales.e) + N(allSales.l);
  const stockUsed = closing != null ? opening + bought + unmatchedStock - closing : null;
  const byCount = closing != null ? {
    sales: salesAll, fees: allFees, opening, bought, unmatchedStock, closing, shelfCost, stockUsed: stockUsed!, running,
    profit: salesAll - allFees - stockUsed! - running,
    grossMargin: salesAll ? (salesAll - stockUsed!) / salesAll : 0,
    marginAfterFees: salesAll ? (salesAll - allFees - stockUsed!) / salesAll : 0,
    net: salesAll ? (salesAll - allFees - stockUsed! - running) / salesAll : 0,
    shelfCostSet: s.shelf_cost_pence != null,
  } : null;

  return { byCount, target, basis, feeRate, feeSource, rows, batches, total, last7, prev, recentAov, runPerItem, leftUnits, leftCost, leftAvgCost, curCost,
    reqAov, maxBuy, breakeven, dur, tod, dow, pace, weeks, tips, dealRev, dealCogs, oversold, count, countDate: s.stock_count_date as string | null, marginOf };
}
