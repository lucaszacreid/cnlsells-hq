import 'server-only';
import { db } from './db';
import { getSettings, stockPosition, deals, BLENDED } from './finance';
import { addDays, addMonths, daysBetween, parse, today } from './dates';

export type Flag = { level: 'bad' | 'warn' | 'info'; title: string; detail: string; href?: string };
export type Batch = {
  id: number | null; label: string; arrive: string; arriveGuessed: boolean; units: number; cpu: number; cost: number; owed: number; due: string | null;
  revenue: number; fees: number; running: number; profit: number; margin: number; roi: number;
  firstSale: string | null; soldOut: string | null; soldInWindow: number;
};
export type Week = {
  start: string; label: string; stockStart: number; arriving: number; sold: number; short: number; revenue: number; cashIn: number;
  wholesaleIn: number; stockOut: number; overheads: number; team: number; other: number; buying: number; cash: number; profit: number;
};
export type Inputs = { weeks: number; aov: number; pace: number; feeRate: number; lagDays: number; buyPerWeek: number; cash: number };

/** Everything the forecast is based on, worked out from your own data. */
export async function baseline() {
  const sql = db();
  const t = today(), s = await getSettings();
  const N = (x: any) => Number(x) || 0;
  const win = async (from: string, to: string) => (await sql`select coalesce(sum(gross_pence),0)::bigint g, coalesce(sum(items_sold),0)::bigint i, count(*)::int n
    from streams where date between ${from} and ${to}`)[0];
  const d60 = await win(addDays(t, -59), t), d28 = await win(addDays(t, -27), t), d14 = await win(addDays(t, -13), t), p28 = await win(addDays(t, -41), addDays(t, -14));
  const all = await win('2000-01-01', t);
  const [first] = await sql`select min(date)::text d from streams`;
  const aov = N(d60.i) ? N(d60.g) / N(d60.i) : N(all.i) ? N(all.g) / N(all.i) : 0;
  const weeksAll = first?.d ? Math.max(1, daysBetween(first.d, t) / 7) : 1;
  const pace = N(d28.i) ? N(d28.i) / 4 : N(all.i) / weeksAll;
  // fee rate from streams where the settlement / earnings were entered
  const [fr] = await sql`select coalesce(sum(fees_pence + shipping_pence + refunds_pence),0)::bigint f, coalesce(sum(gross_pence),0)::bigint g, count(*)::int n
    from streams where fees_pence + shipping_pence > 0`;
  const feeRate = N(fr.g) ? N(fr.f) / N(fr.g) : s.fee_pct != null ? Number(s.fee_pct) / 100 : 0;
  const [unsettled] = await sql`select count(*)::int n from streams where fees_pence + shipping_pence = 0 and date < ${addDays(t, -14)}`;
  const since = addDays(t, -55);
  const [lab] = await sql`select coalesce(sum(pay_pence),0)::bigint t from shifts s join people p on p.id = s.person_id where p.active and s.date > ${since}`;
  const [oth] = await sql`select coalesce(sum(amount_pence),0)::bigint t from expenses where date > ${since} and overhead_id is null`;
  const [buy] = await sql`select coalesce(sum(amount_pence),0)::bigint t from invoice_payments where date > ${since}`;
  const [bl] = await sql.unsafe(`select ${BLENDED} b`);
  const [counts] = await sql`select (select coalesce(sum(items_sold),0) from streams)::bigint sold,
    (select coalesce(sum(units),0) from wholesale_deals where status <> 'cancelled' and not exists (select 1 from deal_stock ds where ds.deal_id = wholesale_deals.id))::bigint wsold,
    (select coalesce(sum(units),0) from stock_invoices where status = 'received')::bigint bought, (select count(*) from stock_invoices)::int ninv`;
  return {
    s, t, aov, pace, feeRate, feeSource: N(fr.g) ? `from ${fr.n} stream${fr.n === 1 ? '' : 's'} with fees entered` : s.fee_pct != null ? 'your estimate' : 'not known',
    unsettled: N(unsettled.n), teamPerWeek: N(lab.t) / 8, otherPerWeek: N(oth.t) / 8, buyPerWeekHist: N(buy.t) / 8, blended: N(bl?.b),
    recent: { aov14: N(d14.i) ? N(d14.g) / N(d14.i) : 0, pace14: N(d14.i) / 2, aovPrev: N(p28.i) ? N(p28.g) / N(p28.i) : 0, pacePrev: N(p28.i) / 4, streams28: N(d28.n) },
    soldAll: N(counts.sold) + N(counts.wsold), boughtAll: N(counts.bought), invoices: N(counts.ninv),
  };
}

export async function forecast(inp: Inputs) {
  const b = await baseline();
  const { t, s } = b;
  const sql = db();
  const stock = await stockPosition();
  const overheads = await sql`select * from overheads where active`;
  const dealsOwed = (await deals(`d.status <> 'cancelled'`)).filter(d => d.owed > 0);
  const d0 = parse(t), monday = addDays(t, -((d0.getUTCDay() + 6) % 7)), end = addDays(monday, inp.weeks * 7);

  // the stock queue: what's on hand now, then each incoming order in arrival order (first in, first out)
  const incoming = stock.inv.filter(i => i.status !== 'received' && i.remaining > 0);
  const queue = [
    { id: null as number | null, label: 'Stock on hand now', arrive: t, arriveGuessed: false, units: stock.onHandUnits, cpu: stock.blended, owed: 0, due: null as string | null },
    ...incoming.map(i => ({ id: i.id, label: `${i.supplier}${i.invoice_no ? ' ' + i.invoice_no : ''}`, arrive: i.expected_date || i.due_date || addDays(t, 14), arriveGuessed: !i.expected_date,
      units: i.remaining, cpu: i.total_pence / Math.max(1, i.units), owed: i.owed, due: i.due_date })),
  ].filter(q => q.units > 0).sort((a, b) => a.arrive.localeCompare(b.arrive));
  const left = queue.map(q => q.units);
  const firstSale: (string | null)[] = queue.map(() => null), soldOut: (string | null)[] = queue.map(() => null), soldIn = queue.map(() => 0);

  // money due out: unpaid stock (on its due date, or arrival), overheads on their dates
  const stockOut = stock.inv.filter(i => i.owed > 0).map(i => ({ date: i.due_date || i.expected_date || t, amt: i.owed }));
  const ohPay: { date: string; amt: number }[] = [];
  for (const o of overheads) {
    let d = o.next_due || t;
    for (let k = 0; k < 200 && d < end; k++) {
      if (d >= monday) ohPay.push({ date: d, amt: Number(o.amount_pence) });
      d = o.frequency === 'weekly' ? addDays(d, 7) : o.frequency === 'quarterly' ? addMonths(d, 3) : o.frequency === 'yearly' ? addMonths(d, 12) : addMonths(d, 1);
    }
  }
  const whIn = dealsOwed.map(d => ({ date: d.due_date || addDays(d.date, 14), amt: d.owed }));
  const inWeek = (xs: { date: string; amt: number }[], a: string, z: string, first: boolean) => xs.filter(x => (x.date >= a || (first && x.date < a)) && x.date <= z).reduce((s, x) => s + x.amt, 0);

  const lagWeeks = Math.round(inp.lagDays / 7);
  const pendingIn: number[] = Array(inp.weeks + lagWeeks + 2).fill(0);
  let cash = inp.cash;
  const weeks: Week[] = [];
  for (let w = 0; w < inp.weeks; w++) {
    const a = addDays(monday, w * 7), z = addDays(a, 6);
    const stockStart = queue.reduce((s, q, i) => s + (q.arrive <= a ? left[i] : 0), 0);
    const arriving = queue.reduce((s, q, i) => s + (q.arrive > a && q.arrive <= z ? left[i] : 0), 0);
    let need = inp.pace, sold = 0, cogs = 0;
    for (let i = 0; i < queue.length && need > 0.0001; i++) {
      if (queue[i].arrive > z || left[i] <= 0) continue;
      const take = Math.min(need, left[i]);
      if (take > 0) { firstSale[i] ??= a; left[i] -= take; soldIn[i] += take; need -= take; sold += take; cogs += take * queue[i].cpu; if (left[i] <= 0.0001) soldOut[i] = z; }
    }
    const revenue = sold * inp.aov, fees = revenue * inp.feeRate;
    pendingIn[w + lagWeeks] += revenue - fees;
    const wholesaleIn = inWeek(whIn, a, z, w === 0), sOut = inWeek(stockOut, a, z, w === 0), oh = inWeek(ohPay, a, z, w === 0);
    const team = b.teamPerWeek, other = b.otherPerWeek, buying = inp.buyPerWeek;
    const cashIn = pendingIn[w];
    cash += cashIn + wholesaleIn - sOut - oh - team - other - buying;
    weeks.push({ start: a, label: parse(a).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), stockStart, arriving, sold, short: Math.max(0, inp.pace - sold),
      revenue, cashIn, wholesaleIn, stockOut: sOut, overheads: oh, team, other, buying, cash, profit: revenue - fees - cogs - oh - team - other });
  }

  const runPerItem = inp.pace ? (b.teamPerWeek + b.otherPerWeek + ohPay.reduce((s, x) => s + x.amt, 0) / Math.max(1, inp.weeks)) / inp.pace : 0;
  const batches: Batch[] = queue.map((q, i) => {
    const revenue = q.units * inp.aov, fees = revenue * inp.feeRate, cost = q.units * q.cpu, running = q.units * runPerItem;
    const profit = revenue - fees - cost - running;
    return { ...q, cost, revenue, fees, running, profit, margin: revenue ? profit / revenue : 0, roi: cost ? profit / cost : 0, firstSale: firstSale[i], soldOut: soldOut[i], soldInWindow: soldIn[i] };
  });
  const breakevenAov = (q: { cpu: number }) => (q.cpu + runPerItem) / Math.max(0.01, 1 - inp.feeRate);
  const totals = weeks.reduce((s, w) => ({ revenue: s.revenue + w.revenue, sold: s.sold + w.sold, short: s.short + w.short, profit: s.profit + w.profit }), { revenue: 0, sold: 0, short: 0, profit: 0 });
  const low = weeks.reduce((m, w) => (w.cash < m.cash ? w : m), weeks[0]);
  const firstShort = weeks.find(w => w.short > inp.pace * 0.25);
  const allStock = batches.reduce((s, x) => s + x.units, 0);
  const sellAllRevenue = allStock * inp.aov, sellAllProfit = batches.reduce((s, x) => s + x.profit, 0);
  const lastSoldOut = batches.length && batches.every(x => x.soldOut) ? batches.map(x => x.soldOut!).sort().at(-1)! : null;
  // what it would take to keep selling at this pace for the whole period
  const restockUnits = Math.round(totals.short), restockCost = restockUnits * b.blended;
  const restockRevenue = restockUnits * inp.aov, restockProfit = restockRevenue * (1 - inp.feeRate) - restockCost;

  // things that don't add up
  const flags: Flag[] = [];
  const gbp = (p: number) => '£' + Math.round(p / 100).toLocaleString('en-GB');
  if (b.soldAll > b.boughtAll * 1.1 && b.soldAll > 20) flags.push({ level: 'bad', title: 'You\'ve sold more items than your stock invoices cover', detail: `${b.soldAll.toLocaleString('en-GB')} items sold vs ${b.boughtAll.toLocaleString('en-GB')} received on your stock invoices. Some stock invoices are probably missing, so your blended cost and stock on hand are off until they're added.`, href: '/stock/new' });
  if (b.feeSource === 'not known') flags.push({ level: 'warn', title: 'Platform fees aren\'t known yet', detail: 'Forecast profit ignores TikTok fees until you enter fees on a stream (from its settlement) or set an estimate on The numbers page. Profit will look too high.', href: '/numbers' });
  if (b.unsettled > 0) flags.push({ level: 'info', title: `${b.unsettled} stream${b.unsettled > 1 ? 's' : ''} older than 2 weeks with no fees or payout entered`, detail: 'Add them from the TikTok settlement so profit and the fee rate are real, not estimated.', href: '/sales' });
  if (!s.cash_balance_date || daysBetween(s.cash_balance_date, t) > 14) flags.push({ level: 'warn', title: 'Bank balance is out of date', detail: `The forecast starts from ${gbp(inp.cash)}${s.cash_balance_date ? `, last updated ${s.cash_balance_date}` : ', which has never been set'}. Update it below for a reliable cash picture.` });
  for (const x of batches.filter(x => x.id && x.arriveGuessed)) flags.push({ level: 'warn', title: `No arrival date for ${x.label}`, detail: `Assumed ${x.arrive}. Add the expected date so the forecast knows when you can sell it.`, href: `/stock/${x.id}` });
  for (const x of batches.filter(x => x.id && x.cpu > 0)) {
    const be = breakevenAov(x);
    if (inp.aov < be) flags.push({ level: 'bad', title: `${x.label} loses money at your current AOV`, detail: `It costs ${gbp(x.cpu)} an item, so you need about ${gbp(be)} per item (after fees and running costs) to break even. Your AOV is ${gbp(inp.aov)}. Projected loss: ${gbp(-x.profit)}.`, href: `/stock/${x.id}` });
    else if (b.blended && x.cpu > b.blended * 1.5) flags.push({ level: 'warn', title: `${x.label} is much dearer than your usual stock`, detail: `${gbp(x.cpu)} an item vs your blended ${gbp(b.blended)}. Still profitable at ${gbp(inp.aov)} AOV (${gbp(x.profit)} projected), but there's less room if AOV dips.`, href: `/stock/${x.id}` });
    if (x.owed > 0 && x.due && x.firstSale && x.due < x.firstSale) flags.push({ level: 'info', title: `You pay for ${x.label} before you can sell it`, detail: `${gbp(x.owed)} due ${x.due}, but it doesn't start selling until about ${x.firstSale}. Plan cash for that gap (or broker some of it).`, href: `/stock/${x.id}` });
  }
  if (firstShort) flags.push({ level: 'warn', title: `You'll run low on stock around ${firstShort.label}`, detail: `At ${Math.round(inp.pace)} items a week, stock runs short and about ${Math.round(totals.short).toLocaleString('en-GB')} items of sales are missed over the period (~${gbp(totals.short * inp.aov)}). Order more, or bring an arrival forward.`, href: '/stock/new' });
  if (inp.pace > 0 && stock.onHandUnits / inp.pace > 26) flags.push({ level: 'info', title: 'A lot of cash is sitting in stock', detail: `Stock on hand would last about ${Math.round(stock.onHandUnits / inp.pace)} weeks at your pace. Consider fewer pre-orders or wholesale/brokering some.` });
  if (low && low.cash < 0) flags.push({ level: 'bad', title: `Cash goes negative in the week of ${low.label}`, detail: `Lowest point ${gbp(low.cash)}. Move a supplier payment, broker some pre-order stock, or plan extra streams before then.` });
  if (b.recent.pacePrev > 0 && b.recent.pace14 < b.recent.pacePrev * 0.7) flags.push({ level: 'warn', title: 'Sales pace has dropped', detail: `${Math.round(b.recent.pace14)} items/week over the last 2 weeks vs ${Math.round(b.recent.pacePrev)} before. The forecast uses the last 4 weeks; set the pace below if you expect it to recover.` });
  if (b.recent.aovPrev > 0 && b.recent.aov14 > 0 && b.recent.aov14 < b.recent.aovPrev * 0.8) flags.push({ level: 'warn', title: 'AOV has dropped', detail: `${gbp(b.recent.aov14)} per item over the last 2 weeks vs ${gbp(b.recent.aovPrev)} before.` });
  if (b.invoices === 0) flags.push({ level: 'bad', title: 'No stock invoices yet', detail: 'Add your stock invoices (drop in the PDFs) so the forecast knows your stock and costs.', href: '/stock/new' });
  if (!overheads.length) flags.push({ level: 'info', title: 'No regular overheads set up', detail: 'Add things like phone, software and rent so they come out of the forecast.', href: '/overheads' });

  return { restockUnits, restockCost, restockRevenue, restockProfit, inputs: inp, base: b, weeks, batches, flags, totals, low, firstShort, allStock, sellAllRevenue, sellAllProfit, lastSoldOut, runPerItem, breakevenAov: b.blended ? (b.blended + runPerItem) / Math.max(0.01, 1 - inp.feeRate) : 0, onHand: stock.onHandUnits };
}
