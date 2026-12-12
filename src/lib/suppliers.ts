import 'server-only';
import { db } from './db';

const key = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(ltd|limited)$/, '');
export const supplierKey = key;

export type SupplierSummary = {
  id: number; name: string; contact: string; email: string; phone: string; terms_days: number | null; target_cpu_pence: number | null; notes: string;
  invoices: number; units: number; spent: number; paid: number; owed: number; incoming: number; avgCpu: number | null; lastCpu: number | null;
  firstDate: string | null; lastDate: string | null; bankPaid: number; deals: number; dealProfit: number;
};

export async function suppliersSummary(): Promise<SupplierSummary[]> {
  const sql = db();
  await sql`insert into suppliers (name) select distinct supplier from stock_invoices where supplier <> '' on conflict (name) do nothing`;
  const sups = await sql`select * from suppliers order by name`;
  const invs = await sql`select i.id, i.supplier, i.order_date::text d, i.units, i.total_pence, i.status,
      coalesce((select sum(amount_pence) from invoice_payments p where p.invoice_id = i.id),0)::bigint paid from stock_invoices i order by i.order_date`;
  const bank = await sql`select description, amount_pence from bank_txns where amount_pence < 0`;
  const deals = await sql`select d.supplier, d.total_pence - d.credit_used_pence net, d.cost_pence from wholesale_deals d where d.status <> 'cancelled' and coalesce(d.supplier,'') <> ''`;
  return sups.map((s: any) => {
    const k = key(s.name);
    const mine = invs.filter((i: any) => key(i.supplier) === k);
    const got = mine.filter((i: any) => i.status === 'received');
    const units = got.reduce((a: number, i: any) => a + Number(i.units), 0), spentRecv = got.reduce((a: number, i: any) => a + Number(i.total_pence), 0);
    const spent = mine.reduce((a: number, i: any) => a + Number(i.total_pence), 0), paid = mine.reduce((a: number, i: any) => a + Number(i.paid), 0);
    const last = [...got].reverse().find((i: any) => Number(i.units) > 0);
    const myDeals = deals.filter((d: any) => key(d.supplier) === k);
    return { ...s, invoices: mine.length, units, spent, paid, owed: Math.max(0, spent - paid),
      incoming: mine.filter((i: any) => i.status !== 'received').reduce((a: number, i: any) => a + Number(i.total_pence), 0),
      avgCpu: units ? spentRecv / units : null, lastCpu: last ? Number(last.total_pence) / Number(last.units) : null,
      firstDate: mine[0]?.d ?? null, lastDate: mine.at(-1)?.d ?? null,
      bankPaid: bank.filter((b: any) => key(b.description).includes(k.slice(0, Math.max(4, k.length)))).reduce((a: number, b: any) => a - Number(b.amount_pence), 0),
      deals: myDeals.length, dealProfit: myDeals.reduce((a: number, d: any) => a + (d.cost_pence != null ? Number(d.net) - Number(d.cost_pence) : 0), 0) };
  });
}
