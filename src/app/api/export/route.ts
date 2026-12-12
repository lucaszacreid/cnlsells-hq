import { NextResponse } from 'next/server';
import { getUser } from '@/lib/auth';
import { db } from '@/lib/db';

const cell = (v: any) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const p = (n: any) => ((Number(n) || 0) / 100).toFixed(2);

export async function GET(req: Request) {
  const u = await getUser();
  if (!u || u.role !== 'owner') return new NextResponse('Not allowed', { status: 401 });
  const url = new URL(req.url);
  const from = url.searchParams.get('from') || '2000-01-01', to = url.searchParams.get('to') || '2999-12-31';
  const sql = db();
  const origin = new URL(req.url).origin;
  const files = await sql`select entity, entity_id, string_agg(${origin + '/api/files/'} || id::text, ' ') urls from attachments group by 1, 2`;
  const f = (e: string, id: number) => files.find((x: any) => x.entity === e && x.entity_id === id)?.urls ?? '';
  const rows: any[][] = [['Type', 'Date', 'Who', 'Description', 'Category', 'Money in £', 'Money out £', 'VAT £', 'Files']];
  for (const s of await sql`select * from streams where date between ${from} and ${to} order by date`) {
    rows.push(['Sales (gross)', s.date, s.platform === 'whatnot' ? 'Whatnot' : 'TikTok Shop', s.title || 'Live auction', 'Sales', p(s.gross_pence), '', '', f('stream', s.id)]);
    if (Number(s.fees_pence)) rows.push(['Platform fees', s.date, (s.platform === 'whatnot' ? 'Whatnot' : 'TikTok Shop'), s.title, 'Platform fees', '', p(s.fees_pence), '', '']);
    if (Number(s.shipping_pence)) rows.push(['Shipping', s.date, (s.platform === 'whatnot' ? 'Whatnot' : 'TikTok Shop'), s.title, 'Postage & shipping', '', p(s.shipping_pence), '', '']);
    if (Number(s.refunds_pence)) rows.push(['Refunds', s.date, (s.platform === 'whatnot' ? 'Whatnot' : 'TikTok Shop'), s.title, 'Refunds', '', p(s.refunds_pence), '', '']);
  }
  const [{ shows }] = await sql`select exists (select 1 from streams where platform = 'whatnot') shows`;
  for (const w of await sql`select * from platform_payouts where date between ${from} and ${to} order by date`)
    rows.push([shows ? 'Whatnot payout (cash to bank, for info)' : 'Whatnot payout', w.date, 'Whatnot', `Payout to bank (after platform fees)${w.completed_at ? ', arrived ' + w.completed_at : ''}`, shows ? 'Whatnot payouts' : 'Whatnot sales', shows ? '' : p(w.amount_pence), '', '', '']);
  for (const d of await sql`select d.*, c.name from wholesale_deals d join customers c on c.id = d.customer_id where d.date between ${from} and ${to} and d.status <> 'cancelled' order by d.date`)
    rows.push(['Wholesale sale', d.date, d.name, `${d.invoice_no} ${d.description}`.trim() + (Number(d.credit_used_pence) ? ` (after £${p(d.credit_used_pence)} referral credit)` : ''), 'Wholesale sales', p(Number(d.total_pence) - Number(d.credit_used_pence)), '', '', f('deal', d.id)]);
  for (const x of await sql`select p.*, d.invoice_no, c.name from deal_payments p join wholesale_deals d on d.id = p.deal_id join customers c on c.id = d.customer_id where p.date between ${from} and ${to} order by p.date`)
    rows.push(['Wholesale payment received (cash)', x.date, x.name, `Payment of £${p(x.amount_pence)} on ${x.invoice_no} ${x.note}`.trim(), 'Wholesale payments', '', '', '', '']);
  for (const i of await sql`select * from stock_invoices where order_date between ${from} and ${to} order by order_date`)
    rows.push(['Stock invoice (for info - cash is in Stock payment rows)', i.order_date, i.supplier, `${i.invoice_no} ${i.description} - ${i.units} units, ${i.status}, invoice total £${p(i.total_pence)}`.trim(), 'Stock purchases', '', '', '', f('stock', i.id)]);
  for (const x of await sql`select p.*, i.supplier, i.invoice_no from invoice_payments p join stock_invoices i on i.id = p.invoice_id where p.date between ${from} and ${to} order by p.date`)
    rows.push(['Stock payment (cash)', x.date, x.supplier, `Payment on ${x.invoice_no || 'invoice'} ${x.note}`.trim(), 'Stock payments', '', p(x.amount_pence), '', '']);
  for (const e of await sql`select * from expenses where date between ${from} and ${to} order by date`)
    rows.push(['Expense', e.date, e.supplier, e.description, e.category, '', p(e.amount_pence), p(e.vat_pence), f('expense', e.id)]);
  for (const s of await sql`select s.*, pe.name from shifts s join people pe on pe.id = s.person_id where s.date between ${from} and ${to} order by s.date`)
    rows.push(['Freelancer pay', s.date, s.name, `${Number(s.hours)} hrs ${s.notes}`.trim() + (s.paid ? ` (paid ${s.paid_date})` : ' (unpaid)'), 'Freelancers & casual staff', '', p(s.pay_pence), '', '']);
  const csv = rows.map(r => r.map(cell).join(',')).join('\r\n');
  return new NextResponse(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="butterflybrands-${from}-to-${to}.csv"` } });
}
