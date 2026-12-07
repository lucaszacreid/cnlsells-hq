import 'server-only';
import { db } from './db';
import { addDays, addMonths, iso, monthStart, parse, today } from './dates';

export const VAT_THRESHOLD = 9_000_000; // £90,000 in pence (rolling 12 months, from 1 April 2024; unchanged for 2026/27)

export type Settings = {
  business_name: string; legal_name: string; address: string; accountant: string; accountant_email: string;
  company_number: string; utr: string; incorporation_date: string | null; year_end_month: number; year_end_day: number;
  confirmation_date: string | null; cash_balance_pence: number; cash_balance_date: string | null; vat_registered: boolean;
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
  const start = addDays(mk(Number(end.slice(0, 4)) - 1), 1);
  return { start, end };
}

const ALLOC = `select ss.stream_id, sum(ss.units * si.total_pence::numeric / nullif(si.units, 0)) as cost
  from stream_stock ss join stock_invoices si on si.id = ss.invoice_id group by ss.stream_id`;

export type Totals = {
  gross: number; fees: number; shipping: number; refunds: number; payout: number; items: number; streams: number;
  netSales: number; cogs: number; noCogs: number; grossProfit: number; expenses: number; labour: number; netProfit: number;
  byCategory: { category: string; total: number }[]; stockPaid: number; expensesPaidCash: number; labourPaid: number;
};

export async function totals(from: string, to: string): Promise<Totals> {
  const sql = db();
  const [s] = await sql.unsafe(`
    with a as (${ALLOC})
    select coalesce(sum(gross_pence),0)::bigint gross, coalesce(sum(fees_pence),0)::bigint fees, coalesce(sum(shipping_pence),0)::bigint shipping,
      coalesce(sum(refunds_pence),0)::bigint refunds, coalesce(sum(payout_pence),0)::bigint payout, coalesce(sum(items_sold),0)::int items, count(*)::int streams,
      coalesce(sum(coalesce(st.cogs_pence, a.cost, 0)),0)::bigint cogs,
      count(*) filter (where st.cogs_pence is null and a.cost is null)::int no_cogs
    from streams st left join a on a.stream_id = st.id where st.date between $1 and $2`, [from, to]);
  const cats = await sql<{ category: string; total: number }[]>`
    select category, sum(amount_pence)::bigint total from expenses where date between ${from} and ${to} group by category order by total desc`;
  const [l] = await sql<{ labour: number; paid: number }[]>`
    select coalesce(sum(pay_pence),0)::bigint labour, coalesce(sum(pay_pence) filter (where paid),0)::bigint paid from shifts where date between ${from} and ${to}`;
  const [p] = await sql<{ paid: number }[]>`select coalesce(sum(amount_pence),0)::bigint paid from invoice_payments where date between ${from} and ${to}`;
  const n = (x: any) => Number(x) || 0;
  const expenses = cats.reduce((a, c) => a + n(c.total), 0);
  const netSales = n(s.gross) - n(s.fees) - n(s.shipping) - n(s.refunds);
  const grossProfit = netSales - n(s.cogs);
  return {
    gross: n(s.gross), fees: n(s.fees), shipping: n(s.shipping), refunds: n(s.refunds), payout: n(s.payout), items: n(s.items), streams: n(s.streams),
    netSales, cogs: Math.round(n(s.cogs)), noCogs: n(s.no_cogs), grossProfit: Math.round(grossProfit), expenses, labour: n(l.labour),
    netProfit: Math.round(grossProfit - expenses - n(l.labour)), byCategory: cats.map(c => ({ category: c.category, total: n(c.total) })),
    stockPaid: n(p.paid), expensesPaidCash: expenses, labourPaid: n(l.paid),
  };
}

export type InvoiceRow = {
  id: number; supplier: string; invoice_no: string; description: string; order_date: string; expected_date: string | null;
  received_date: string | null; due_date: string | null; status: string; units: number; total_pence: number;
  paid: number; owed: number; allocated: number; remaining: number; cpu: number; remainingValue: number;
};
export async function invoices(where = 'true'): Promise<InvoiceRow[]> {
  const rows = await db().unsafe(`
    select si.*, coalesce((select sum(amount_pence) from invoice_payments p where p.invoice_id = si.id),0)::bigint paid,
      coalesce((select sum(units) from stream_stock ss where ss.invoice_id = si.id),0)::int allocated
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
  return {
    inv,
    onHandValue: received.reduce((a, i) => a + i.remainingValue, 0),
    onHandUnits: received.reduce((a, i) => a + i.remaining, 0),
    incomingValue: incoming.reduce((a, i) => a + i.total_pence, 0),
    incomingUnits: incoming.reduce((a, i) => a + i.units, 0),
    owed: inv.reduce((a, i) => a + i.owed, 0),
    overdue: inv.filter(i => i.owed > 0 && i.due_date && i.due_date < today()),
    // cash already spent on stock that hasn't been sold yet
    tiedUp: received.reduce((a, i) => a + i.remainingValue, 0) + incoming.reduce((a, i) => a + Math.min(i.paid, i.total_pence), 0),
  };
}

export async function monthly(months = 12, end = today()) {
  const start = addMonths(monthStart(end), -(months - 1));
  const sql = db();
  const sales = await sql.unsafe(`with a as (${ALLOC})
    select to_char(date,'YYYY-MM') m, sum(gross_pence)::bigint gross, sum(gross_pence - fees_pence - shipping_pence - refunds_pence)::bigint net,
      sum(coalesce(cogs_pence, a.cost, 0))::bigint cogs from streams st left join a on a.stream_id = st.id where date >= $1 group by 1`, [start]);
  const exp = await sql`select to_char(date,'YYYY-MM') m, sum(amount_pence)::bigint t from expenses where date >= ${start} group by 1`;
  const lab = await sql`select to_char(date,'YYYY-MM') m, sum(pay_pence)::bigint t from shifts where date >= ${start} group by 1`;
  const stk = await sql`select to_char(date,'YYYY-MM') m, sum(amount_pence)::bigint t from invoice_payments where date >= ${start} group by 1`;
  const get = (rows: any[], m: string, k = 't') => Number(rows.find(r => r.m === m)?.[k]) || 0;
  return Array.from({ length: months }, (_, i) => {
    const m = addMonths(start, i).slice(0, 7);
    const gross = get(sales, m, 'gross'), net = get(sales, m, 'net'), cogs = Math.round(get(sales, m, 'cogs')), e = get(exp, m), l = get(lab, m);
    return { month: m, label: parse(m + '-01').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }), gross, net, costs: cogs + e + l, profit: net - cogs - e - l, stockSpend: get(stk, m) };
  });
}

/** Rolling 12-month taxable turnover (gross sales) and a projection of when it crosses £90k. */
export async function vatStatus(asOf = today()) {
  const from = addDays(addMonths(asOf, -12), 1);
  const [r] = await db()<{ t: number }[]>`select coalesce(sum(gross_pence),0)::bigint t from streams where date between ${from} and ${asOf}`;
  const rolling = Number(r.t) || 0;
  const m = await monthly(12, asOf);
  const recent = m.slice(-3).reduce((a, x) => a + x.gross, 0) / 3;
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
