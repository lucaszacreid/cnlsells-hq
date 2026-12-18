import 'server-only';
import { db } from './db';
import { addDays, addMonths, daysBetween, iso, monthStart, parse, today } from './dates';

export const VAT_THRESHOLD = 9_000_000; // £90,000 in pence (rolling 12 months, from 1 April 2024; unchanged for 2026/27)

export type Settings = {
  business_name: string; legal_name: string; address: string; accountant: string; accountant_email: string;
  company_number: string; utr: string; incorporation_date: string | null; year_end_month: number; year_end_day: number;
  confirmation_date: string | null; cash_balance_pence: number; cash_balance_date: string | null; vat_registered: boolean;
  referral_mode: 'fixed' | 'percent'; referral_value: number; referral_first_only: boolean; fee_pct: number | null;
};
export async function getSettings(): Promise<Settings> {
  const [s] = await db()<Settings[]>`select * from settings where id = 1`;
  return s;
}

/** Financial year containing `date`, based on the company's accounting year end. */
export function financialYear(s: Settings, date = today()) {
  const y = Number(date.slice(0, 4));
  const mk = (yy: number) => { const last = new Date(Date.UTC(yy, s.year_end_month, 0)).getUTCDate(); return iso(new Date(Date.UTC(yy, s.year_end_month - 1, Math.min(s.year_end_day, last)))); };
  let end = mk(y);
  if (end < date) end = mk(y + 1);
  let start = addDays(mk(Number(end.slice(0, 4)) - 1), 1);
  // first period runs from incorporation to the first year end (can be up to ~13 months)
  const inc = (s as any).incorporation_date as string | null;
  if (inc && inc <= date) {
    const anniv = addMonths(inc, 12); const firstEnd = iso(new Date(Date.UTC(Number(anniv.slice(0, 4)), Number(anniv.slice(5, 7)), 0)));
    if (date <= firstEnd) return { start: inc, end: firstEnd };
  }
  return { start, end };
}

/** Blended stock cost per item: everything spent on stock ÷ every unit bought (pence, may be null if no stock logged). */
const VATX = `case when (select vat_registered from settings where id = 1) then coalesce(si.vat_pence, 0) else 0 end`;
const ALLOCATED = `(select ds.invoice_id, ds.units from deal_stock ds union all select ss.invoice_id, ss.units from stream_stock ss)`;
/** Blended cost per item for general stock: total stock cost ÷ units bought, leaving out units tied to a specific sale
 *  (brokered / linked wholesale lots and any stream with exact batches), which carry their own exact cost. */
export const BLENDED = `((select sum(si.total_pence - ${VATX})::numeric from stock_invoices si where si.units > 0)
  - coalesce((select sum(al.units * (si.total_pence - ${VATX})::numeric / nullif(si.units, 0)) from ${ALLOCATED} al join stock_invoices si on si.id = al.invoice_id), 0))
  / nullif((select sum(units) from stock_invoices where units > 0) - coalesce((select sum(units) from ${ALLOCATED} al2), 0), 0)`;

const DEAL_ALLOC = `select ds.deal_id, sum(ds.units * si.total_pence::numeric / nullif(si.units, 0)) as cost
  from deal_stock ds join stock_invoices si on si.id = ds.invoice_id group by ds.deal_id`;

const ALLOC = `select ss.stream_id, sum(ss.units * si.total_pence::numeric / nullif(si.units, 0)) as cost
  from stream_stock ss join stock_invoices si on si.id = ss.invoice_id group by ss.stream_id`;

export type Totals = {
  gross: number; fees: number; shipping: number; refunds: number; payout: number; items: number; streams: number;
  netSales: number; cogs: number; noCogs: number; grossProfit: number; expenses: number; labour: number; netProfit: number;
  byCategory: { category: string; total: number }[]; stockPaid: number; expensesPaidCash: number; labourPaid: number;
  academyFees: number; academyFeesPaid: number; auctionGross: number; whatnot: number; whatnotPayoutIncome: number; whatnotCogs: number; wholesale: number; wholesaleCogs: number; wholesaleDeals: number; wholesaleNoCost: number; dealPaymentsIn: number;
};

export async function totals(from: string, to: string): Promise<Totals> {
  const sql = db();
  const [s] = await sql.unsafe(`
    with a as (${ALLOC})
    select coalesce(sum(gross_pence),0)::bigint gross, coalesce(sum(fees_pence),0)::bigint fees, coalesce(sum(shipping_pence),0)::bigint shipping,
      coalesce(sum(refunds_pence),0)::bigint refunds, coalesce(sum(payout_pence),0)::bigint payout, coalesce(sum(items_sold),0)::int items, count(*)::int streams,
      coalesce(sum(coalesce(st.cogs_pence, a.cost, st.items_sold * ${BLENDED}, 0)),0)::bigint cogs,
      count(*) filter (where st.cogs_pence is null and a.cost is null and ${BLENDED} is null and st.items_sold > 0)::int no_cogs
    from streams st left join a on a.stream_id = st.id where st.date between $1 and $2`, [from, to]);
  const cats = await sql<{ category: string; total: number }[]>`
    select category, sum(amount_pence)::bigint total from expenses where date between ${from} and ${to} group by category order by total desc`;
  const [l] = await sql<{ labour: number; paid: number }[]>`
    select coalesce(sum(pay_pence),0)::bigint labour, coalesce(sum(pay_pence) filter (where paid),0)::bigint paid from shifts where date between ${from} and ${to}`;
  const [p] = await sql<{ paid: number }[]>`select coalesce(sum(amount_pence),0)::bigint paid from invoice_payments where date between ${from} and ${to}`;
  const [w] = await sql.unsafe(`with a as (${DEAL_ALLOC})
    select coalesce(sum(total_pence - credit_used_pence),0)::bigint sales, coalesce(sum(coalesce(d.cost_pence, a.cost, nullif(d.units,0) * ${BLENDED}, 0)),0)::bigint cogs, count(*)::int n,
      count(*) filter (where d.cost_pence is null and a.cost is null and (d.units = 0 or ${BLENDED} is null))::int no_cost
    from wholesale_deals d left join a on a.deal_id = d.id where d.status <> 'cancelled' and d.date between $1 and $2`, [from, to]);
  const [dp] = await sql<{ t: number }[]>`select coalesce(sum(amount_pence),0)::bigint t from deal_payments where date between ${from} and ${to}`;
  const [af] = await sql<{ c: number; p: number }[]>`select (select coalesce(sum(amount_pence),0) from player_fees where date between ${from} and ${to})::bigint c,
    (select coalesce(sum(paid_pence),0) from player_fees where paid_date between ${from} and ${to})::bigint p`;
  const [wn] = await sql<{ t: number; shows: number; any_shows: boolean }[]>`select
      (select coalesce(sum(amount_pence),0) from platform_payouts where platform = 'whatnot' and date between ${from} and ${to})::bigint t,
      (select coalesce(sum(gross_pence),0) from streams where platform = 'whatnot' and date between ${from} and ${to})::bigint shows,
      exists (select 1 from streams where platform = 'whatnot') any_shows`;
  // Whatnot sales come from imported shows. Payouts only count as income if no shows have been imported (otherwise they're just cash to the bank).
  const whatnotPayoutRev = wn.any_shows ? 0 : Number(wn.t) || 0;
  const whatnotShows = Number(wn.shows) || 0;
  const whatnot = whatnotPayoutRev;
  // Whatnot payouts have no item counts, so stock used is estimated from the TikTok ratio of stock cost to sales
  const [ratio] = whatnot ? await sql.unsafe(`select ${BLENDED} / nullif((select sum(gross_pence)::numeric / nullif(sum(items_sold), 0) from streams), 0) r`) : [{ r: 0 }];
  const whatnotCogs = Math.round(whatnot * Math.min(1, Number(ratio?.r) || 0));
  const n = (x: any) => Number(x) || 0;
  const expenses = cats.reduce((a, c) => a + n(c.total), 0);
  const wSales = n(w.sales), wCogs = Math.round(n(w.cogs));
  const fees = n(af.c);
  const netSales = n(s.gross) + wSales + whatnot + fees - n(s.fees) - n(s.shipping) - n(s.refunds);
  const grossProfit = netSales - n(s.cogs) - wCogs - whatnotCogs;
  return {
    auctionGross: n(s.gross) - whatnotShows, whatnot: whatnotShows + whatnotPayoutRev, whatnotPayoutIncome: whatnotPayoutRev, whatnotCogs, wholesale: wSales, wholesaleCogs: wCogs, wholesaleDeals: n(w.n), wholesaleNoCost: n(w.no_cost), dealPaymentsIn: n(dp.t),
    academyFees: fees, academyFeesPaid: n(af.p),
    gross: n(s.gross) + wSales + whatnot + fees, fees: n(s.fees), shipping: n(s.shipping), refunds: n(s.refunds), payout: n(s.payout), items: n(s.items), streams: n(s.streams),
    netSales, cogs: Math.round(n(s.cogs)) + wCogs + whatnotCogs, noCogs: n(s.no_cogs), grossProfit: Math.round(grossProfit), expenses, labour: n(l.labour),
    netProfit: Math.round(grossProfit - expenses - n(l.labour)), byCategory: cats.map(c => ({ category: c.category, total: n(c.total) })),
    stockPaid: n(p.paid), expensesPaidCash: expenses, labourPaid: n(l.paid),
  };
}

export type InvoiceRow = {
  id: number; supplier: string; invoice_no: string; description: string; order_date: string; expected_date: string | null;
  received_date: string | null; due_date: string | null; status: string; units: number; total_pence: number; billed_to?: string; net_pence?: number | null; vat_pence?: number | null;
  paid: number; owed: number; allocated: number; remaining: number; cpu: number; remainingValue: number;
};
export async function invoices(where = 'true'): Promise<InvoiceRow[]> {
  const rows = await db().unsafe(`
    select si.*, coalesce((select sum(amount_pence) from invoice_payments p where p.invoice_id = si.id),0)::bigint paid,
      (coalesce((select sum(units) from stream_stock ss where ss.invoice_id = si.id),0) + coalesce((select sum(units) from deal_stock ds where ds.invoice_id = si.id),0))::int allocated
    from stock_invoices si where ${where} order by coalesce(si.due_date, si.expected_date, si.order_date) asc, si.id desc`);
  return rows.map((r: any) => {
    const units = Number(r.units) || 0, total = Number(r.total_pence) || 0, paid = Number(r.paid) || 0, allocated = Number(r.allocated) || 0;
    const cpu = units ? total / units : 0, remaining = Math.max(0, units - allocated);
    return { ...r, units, total_pence: total, paid, owed: Math.max(0, total - paid), allocated, remaining, cpu, remainingValue: Math.round(remaining * cpu) };
  });
}

export async function stockPosition() {
  const inv = await invoices();
  const received = inv.filter(i => i.status === 'received'), incoming = inv.filter(i => i.status !== 'received');
  // On hand (blended model): received units not tied to a specific sale, minus items sold through streams and
  // wholesale deals that weren't linked to a batch. Valued at the blended cost per item.
  const [x] = await db().unsafe(`select ${BLENDED} b,
    (select coalesce(sum(items_sold),0) from streams st where not exists (select 1 from stream_stock ss where ss.stream_id = st.id))::bigint s1,
    (select coalesce(sum(units),0) from wholesale_deals d where status <> 'cancelled' and not exists (select 1 from deal_stock ds where ds.deal_id = d.id))::bigint s2`);
  const blended = Number(x?.b) || 0;
  const freeUnits = received.reduce((a, i) => a + i.remaining, 0);
  const onHandUnits = Math.max(0, freeUnits - Number(x?.s1 || 0) - Number(x?.s2 || 0));
  const onHandValue = Math.round(onHandUnits * blended);
  return {
    inv, blended,
    onHandValue,
    onHandUnits,
    incomingValue: incoming.reduce((a, i) => a + i.total_pence, 0),
    incomingUnits: incoming.reduce((a, i) => a + i.units, 0),
    owed: inv.reduce((a, i) => a + i.owed, 0),
    overdue: inv.filter(i => i.owed > 0 && i.due_date && i.due_date < today()),
    // cash already spent on stock that hasn't been sold yet
    tiedUp: onHandValue + incoming.reduce((a, i) => a + Math.min(i.paid, i.total_pence), 0),
  };
}

export async function monthly(months = 12, end = today()) {
  const start = addMonths(monthStart(end), -(months - 1));
  const sql = db();
  const sales = await sql.unsafe(`with a as (${ALLOC})
    select to_char(date,'YYYY-MM') m, sum(gross_pence)::bigint gross, sum(gross_pence - fees_pence - shipping_pence - refunds_pence)::bigint net,
      sum(coalesce(cogs_pence, a.cost, st.items_sold * ${BLENDED}, 0))::bigint cogs from streams st left join a on a.stream_id = st.id where date >= $1 group by 1`, [start]);
  const whs = await sql.unsafe(`with a as (${DEAL_ALLOC})
    select to_char(date,'YYYY-MM') m, sum(total_pence - credit_used_pence)::bigint gross, sum(coalesce(d.cost_pence, a.cost, nullif(d.units,0) * ${BLENDED}, 0))::bigint cogs
    from wholesale_deals d left join a on a.deal_id = d.id where d.status <> 'cancelled' and date >= $1 group by 1`, [start]);
  const wnm = await sql`select to_char(date,'YYYY-MM') m, sum(amount_pence)::bigint t from platform_payouts where platform = 'whatnot' and date >= ${start} and not exists (select 1 from streams where platform = 'whatnot') group by 1`;
  const exp = await sql`select to_char(date,'YYYY-MM') m, sum(amount_pence)::bigint t from expenses where date >= ${start} group by 1`;
  const lab = await sql`select to_char(date,'YYYY-MM') m, sum(pay_pence)::bigint t from shifts where date >= ${start} group by 1`;
  const stk = await sql`select to_char(date,'YYYY-MM') m, sum(amount_pence)::bigint t from invoice_payments where date >= ${start} group by 1`;
  const get = (rows: any[], m: string, k = 't') => Number(rows.find(r => r.m === m)?.[k]) || 0;
  return Array.from({ length: months }, (_, i) => {
    const m = addMonths(start, i).slice(0, 7);
    const wg = get(whs, m, 'gross') + get(wnm, m), gross = get(sales, m, 'gross') + wg, net = get(sales, m, 'net') + wg, cogs = Math.round(get(sales, m, 'cogs') + get(whs, m, 'cogs')), e = get(exp, m), l = get(lab, m);
    return { month: m, label: parse(m + '-01').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), gross, net, costs: cogs + e + l, profit: net - cogs - e - l, stockSpend: get(stk, m) };
  });
}

/** Rolling 12-month taxable turnover (gross sales) and a projection of when it crosses £90k. */
export async function vatStatus(asOf = today()) {
  const from = addDays(addMonths(asOf, -12), 1);
  const [r] = await db()<{ t: number }[]>`select coalesce(sum(gross_pence),0)::bigint t from streams where date between ${from} and ${asOf}`;
  const [w] = await db()<{ t: number }[]>`select coalesce(sum(total_pence - credit_used_pence),0)::bigint t from wholesale_deals where status <> 'cancelled' and date between ${from} and ${asOf}`;
  const [wn] = await db()<{ t: number }[]>`select coalesce(sum(amount_pence),0)::bigint t from platform_payouts where date between ${from} and ${asOf} and not exists (select 1 from streams where platform = 'whatnot')`;
  const rolling = (Number(r.t) || 0) + (Number(w.t) || 0) + (Number(wn.t) || 0);
  const m = await monthly(12, asOf);
  // pace = sales per day since you started trading (or the last 90 days), so a new company isn't averaged with empty months
  const inc = ((await getSettings()) as any).incorporation_date as string | null;
  const [fs] = await db()`select least((select min(date) from streams where date >= ${from}), (select min(date) from wholesale_deals where status <> 'cancelled' and date >= ${from}))::text d`;
  const startActive = [inc || '', fs?.d || asOf, addDays(asOf, -89)].sort().at(-1)!;
  const [act] = await db()`select (select coalesce(sum(gross_pence),0) from streams where date between ${startActive} and ${asOf})::bigint
    + (select coalesce(sum(total_pence - credit_used_pence),0) from wholesale_deals where status <> 'cancelled' and date between ${startActive} and ${asOf})::bigint t`;
  const recent = (Number(act.t) || 0) / Math.max(1, daysBetween(startActive, asOf) + 1) * 30.4;
  let projected: string | null = null;
  if (rolling < VAT_THRESHOLD && recent > 0) {
    // roll the window forward month by month: add the recent average, drop the oldest month
    let window = m.map(x => x.gross);
    for (let i = 1; i <= 36; i++) {
      window = [...window.slice(1), recent];
      if (window.reduce((a, x) => a + x, 0) >= VAT_THRESHOLD) { projected = addMonths(monthStart(asOf), i); break; }
    }
  }
  return { rolling, threshold: VAT_THRESHOLD, remaining: Math.max(0, VAT_THRESHOLD - rolling), pct: rolling / VAT_THRESHOLD, monthlyAvg: Math.round(recent), projected, crossed: rolling >= VAT_THRESHOLD };
}

export type DealRow = {
  id: number; customer_id: number; customer: string; business: string; date: string; invoice_no: string; description: string; units: number;
  total_pence: number; credit_used_pence: number; cost_pence: number | null; due_date: string | null; delivered_date: string | null; status: string; notes: string;
  net: number; paid: number; owed: number; cost: number | null; profit: number;
};
/** Wholesale deals with what's been paid, what's owed and profit. */
export async function deals(where = 'true'): Promise<DealRow[]> {
  const rows = await db().unsafe(`with a as (${DEAL_ALLOC})
    select d.*, c.name customer, c.business, coalesce((select sum(amount_pence) from deal_payments p where p.deal_id = d.id),0)::bigint paid, a.cost alloc_cost, nullif(d.units,0) * ${BLENDED} blended_cost
    from wholesale_deals d join customers c on c.id = d.customer_id left join a on a.deal_id = d.id where ${where}
    order by d.date desc, d.id desc`);
  return rows.map((r: any) => {
    const net = Number(r.total_pence) - Number(r.credit_used_pence), paid = Number(r.paid) || 0;
    const cost = r.cost_pence != null ? Number(r.cost_pence) : r.alloc_cost != null ? Math.round(Number(r.alloc_cost)) : r.blended_cost != null ? Math.round(Number(r.blended_cost)) : null;
    return { ...r, total_pence: Number(r.total_pence), credit_used_pence: Number(r.credit_used_pence), units: Number(r.units), net, paid,
      owed: r.status === 'cancelled' ? 0 : Math.max(0, net - paid), cost, profit: net - (cost ?? 0) };
  });
}

/** Referral credit balance per customer: earned minus used/paid out. */
export async function creditBalances(): Promise<Map<number, number>> {
  const rows = await db()<{ customer_id: number; bal: number }[]>`
    select customer_id, sum(case when kind = 'earned' then amount_pence else -amount_pence end)::bigint bal from referral_credits group by 1`;
  return new Map(rows.map(r => [r.customer_id, Number(r.bal)]));
}

/** The referral credit the business gives for a referred customer's deal, from Settings. */
export function referralAmount(s: Settings, dealNetPence: number) {
  return s.referral_mode === 'percent' ? Math.round(dealNetPence * Number(s.referral_value) / 100) : Math.round(Number(s.referral_value) * 100);
}

/** VAT countdown: rolling 12-month sales for the past year, projected forward, plus a days-left estimate at two paces. */
export async function vatCountdown(asOf = today()) {
  const v = await vatStatus(asOf);
  const m = await monthly(24, asOf);
  const sql = db();
  const [d30] = await sql`select (select coalesce(sum(gross_pence),0) from streams where date > ${addDays(asOf, -30)} and date <= ${asOf})::bigint
    + (select coalesce(sum(total_pence - credit_used_pence),0) from wholesale_deals where status <> 'cancelled' and date > ${addDays(asOf, -30)} and date <= ${asOf})::bigint t`;
  const perDay30 = (Number(d30.t) || 0) / 30;
  // pace = average of the last 3 complete months (this month is only part-way through)
  const perMonth = v.monthlyAvg || Math.round(perDay30 * 30.4);
  const roll = (arr: number[], end: number) => arr.slice(Math.max(0, end - 11), end + 1).reduce((a, x) => a + x, 0);
  const g = m.map(x => x.gross);
  const past = m.slice(12).map((x, i) => ({ month: x.month + '-01', label: parse(x.month + '-01').toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }), rolling: roll(g, i + 12), projected: false }));
  past[past.length - 1].rolling = v.rolling; // today's exact figure
  // project: each future month adds the pace and drops the month from a year before
  let window = g.slice(-12); window[11] = Math.max(window[11], perMonth); // assume this month finishes at least at pace
  const future: typeof past = [];
  let crossMonth: string | null = v.crossed ? monthStart(asOf) : null;
  for (let i = 1; i <= 36; i++) {
    window = [...window.slice(1), perMonth];
    const mm = addMonths(monthStart(asOf), i), t = window.reduce((a, x) => a + x, 0);
    if (i <= 12) future.push({ month: mm, label: parse(mm).toLocaleDateString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' }), rolling: t, projected: true });
    if (!crossMonth && t >= VAT_THRESHOLD) crossMonth = mm;
  }
  const crossDate = crossMonth && !v.crossed ? addDays(addMonths(crossMonth, 1), -1) : null; // the month it happens in, worst case its last day
  const daysToCross = crossDate ? Math.max(0, daysBetween(asOf, crossDate)) : null;
  const daysAtPace = perDay30 > 0 && !v.crossed ? Math.ceil(v.remaining / perDay30) : null;
  // headline uses whichever is sooner, so it errs on the side of warning you early
  const useRecent = daysAtPace != null && (daysToCross == null || daysAtPace < daysToCross);
  const daysLeft = useRecent ? daysAtPace : daysToCross;
  const when = daysLeft != null ? addDays(asOf, daysLeft) : null;
  const safeMonthly = Math.floor(VAT_THRESHOLD / 12);
  return { ...v, past, future, perMonth, perDay30, daysLeft, when, basis: useRecent ? 'recent' as const : 'average' as const, daysToCross, crossMonth, daysAtPace, safeMonthly };
}
