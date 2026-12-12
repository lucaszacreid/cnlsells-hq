import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { suppliersSummary, supplierKey } from '@/lib/suppliers';
import { insights } from '@/lib/insights';
import { gbp, pounds } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { PageHeader, Card, Field, Stat, Badge, Btn } from '@/components/ui';
import { Submit } from '@/components/client';
import { PrintButton } from '@/components/PrintButton';
import { stageLabel } from '@/lib/dealStages';
import { saveSupplier } from '../actions';

export const dynamic = 'force-dynamic';

export default async function Supplier({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const s = (await suppliersSummary()).find(x => x.id === id);
  if (!s) notFound();
  const { saved } = await searchParams;
  const sql = db();
  const k = supplierKey(s.name);
  const rows = (await sql`select i.id, i.supplier, i.invoice_no, i.description, i.order_date::text d, i.status, i.units, i.total_pence, i.expected_date::text expected,
      coalesce((select sum(amount_pence) from invoice_payments p where p.invoice_id = i.id),0)::bigint paid from stock_invoices i order by i.order_date desc, i.id desc`)
    .filter((i: any) => supplierKey(i.supplier) === k);
  const mine = rows.map((i: any) => i.id as number);
  const lines = mine.length ? await sql`select l.description, sum(l.qty)::numeric qty, sum(l.net_pence + l.vat_pence)::bigint cost, max(l.sold_as) sold_as
    from stock_invoice_lines l where l.invoice_id in ${sql(mine)} and not l.is_charge group by l.description order by sum(l.net_pence + l.vat_pence) desc limit 30` : [];
  const myDeals = (await sql`select d.id, d.invoice_no, d.date::text date, d.description, d.units, d.stage, d.supplier, d.total_pence - d.credit_used_pence net, d.cost_pence, c.name customer
    from wholesale_deals d join customers c on c.id = d.customer_id where d.status <> 'cancelled' order by d.date desc`).filter((d: any) => supplierKey(d.supplier || '') === k);
  const ins = await insights();
  const batches = ins.batches.filter(b => mine.includes(b.id));
  const soldRev = batches.reduce((a, b) => a + b.revenue, 0), soldCost = batches.reduce((a, b) => a + b.sold * b.unitCost, 0);
  const maxCpu = Math.max(1, ...rows.map((r: any) => (Number(r.units) ? Number(r.total_pence) / Number(r.units) : 0)));
  return (
    <>
      <PageHeader title={s.name} sub={<>{s.invoices} invoices since {fmtDate(s.firstDate)}{saved && <> <Badge tone="good">Saved</Badge></>}</>}
        actions={<><Btn href="/suppliers" variant="light">All suppliers</Btn><PrintButton label="Print report" /></>} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat tone="dark" label="Spent with them" value={gbp(s.spent, { dp: false })} sub={`${s.units.toLocaleString('en-GB')} items received`} />
        <Stat label="Average cost per item" value={s.avgCpu == null ? '—' : gbp(Math.round(s.avgCpu))} sub={s.lastCpu != null ? `last order ${gbp(Math.round(s.lastCpu))}` : undefined} />
        <Stat label="You owe them" value={gbp(s.owed, { dp: false })} tone={s.owed ? 'warn' : 'good'} sub={s.incoming ? `${gbp(s.incoming, { dp: false })} on its way` : 'nothing incoming'} />
        <Stat label="Margin on their stock (est.)" value={soldRev ? `${Math.round(((soldRev - soldCost) / soldRev) * 100)}%` : '—'} sub="after stock, oldest-first estimate" />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <Card title="Cost per item, order by order">
            {rows.length ? <ul className="space-y-2">{[...rows].reverse().map((r: any) => { const cpu = Number(r.units) ? Number(r.total_pence) / Number(r.units) : 0; return (
              <li key={r.id} className="grid grid-cols-[110px_1fr_70px] items-center gap-3 text-[13px]"><span className="text-taupe">{fmtDate(r.d)}</span>
                <div className="h-3 rounded-full bg-paper"><div className={`h-full rounded-full ${s.target_cpu_pence != null && cpu > s.target_cpu_pence ? 'bg-red' : 'bg-ink'}`} style={{ width: `${(cpu / maxCpu) * 100}%` }} /></div>
                <span className="num text-right font-bold">{cpu ? gbp(Math.round(cpu)) : '—'}</span></li>); })}</ul> : <p className="text-sm text-taupe">No invoices yet.</p>}
            {s.target_cpu_pence != null && <p className="mt-3 text-[13px] text-taupe">Red = above your target of {gbp(s.target_cpu_pence)} an item.</p>}
          </Card>
          <Card title="What you buy from them">
            {lines.length ? <table className="t w-full"><thead><tr><th>Item</th><th className="r">Qty</th><th className="r">Cost each</th><th className="r">Total</th></tr></thead>
              <tbody>{lines.map((l: any, i: number) => <tr key={i}><td className="text-[14px]">{l.description}</td><td className="r">{Math.round(Number(l.qty))}</td><td className="r num">{Number(l.qty) ? gbp(Math.round(Number(l.cost) / Number(l.qty))) : '—'}</td><td className="r num">{gbp(Number(l.cost), { dp: false })}</td></tr>)}</tbody></table>
              : <p className="text-sm text-taupe">Line items appear when invoices are read from PDF.</p>}
          </Card>
          <Card title="Invoices">
            <div className="overflow-x-auto"><table className="t w-full min-w-[640px]"><thead><tr><th>Date</th><th>Invoice</th><th className="r">Items</th><th className="r">Cost / item</th><th className="r">Total</th><th className="r">Owed</th><th>Status</th></tr></thead>
              <tbody>{rows.map((r: any) => <tr key={r.id}><td className="whitespace-nowrap">{fmtDate(r.d)}</td><td><Link href={`/stock/${r.id}`} className="font-semibold hover:underline">{r.invoice_no || 'Invoice'}</Link><div className="text-[12px] text-taupe">{String(r.description || '').slice(0, 60)}</div></td>
                <td className="r">{r.units}</td><td className="r num">{Number(r.units) ? gbp(Math.round(Number(r.total_pence) / Number(r.units))) : '—'}</td><td className="r num">{gbp(r.total_pence)}</td>
                <td className="r num">{Number(r.total_pence) - Number(r.paid) > 0 ? gbp(Number(r.total_pence) - Number(r.paid)) : '—'}</td>
                <td>{r.status === 'received' ? <Badge tone="good">In stock</Badge> : <Badge tone="warn">{r.status === 'in_transit' ? 'On its way' : 'Pre-ordered'}{r.expected ? ` · ${fmtDate(r.expected)}` : ''}</Badge>}</td></tr>)}</tbody></table></div>
            {s.bankPaid > 0 && <p className="mt-3 text-[13px] text-taupe">Paid to them through the bank (imported statements): {gbp(s.bankPaid)}.</p>}
          </Card>
          {myDeals.length > 0 && <Card title="Wholesale deals sourced from them">
            <table className="t w-full"><thead><tr><th>Date</th><th>Deal</th><th>Buyer</th><th className="r">Price</th><th className="r">Profit</th><th>Stage</th></tr></thead>
              <tbody>{myDeals.map((d: any) => <tr key={d.id}><td>{fmtDate(d.date)}</td><td><Link href={`/wholesale/${d.id}`} className="font-semibold hover:underline">{d.invoice_no}</Link><div className="text-[12px] text-taupe">{d.description}</div></td><td>{d.customer}</td>
                <td className="r num">{gbp(Number(d.net))}</td><td className="r num">{d.cost_pence != null ? gbp(Number(d.net) - Number(d.cost_pence)) : '—'}</td><td><Badge>{stageLabel(d.stage)}</Badge></td></tr>)}</tbody></table>
          </Card>}
        </div>
        <div className="space-y-6 no-print">
          <Card title="Account details">
            <form action={saveSupplier.bind(null, id)} className="grid gap-3">
              <Field label="Name"><input name="name" defaultValue={s.name} required /></Field>
              <Field label="Contact person"><input name="contact" defaultValue={s.contact} /></Field>
              <div className="grid grid-cols-2 gap-3"><Field label="Email"><input name="email" type="email" defaultValue={s.email} /></Field><Field label="Phone"><input name="phone" defaultValue={s.phone} /></Field></div>
              <div className="grid grid-cols-2 gap-3"><Field label="Payment terms (days)"><input name="terms_days" inputMode="numeric" defaultValue={s.terms_days ?? ''} placeholder="e.g. 0 = upfront" /></Field>
                <Field label="Target cost per item £"><input name="target_cpu" inputMode="decimal" defaultValue={s.target_cpu_pence != null ? pounds(s.target_cpu_pence) : ''} placeholder={`for ${Math.round(ins.target * 100)}% you'd pay ≤ ${(ins.maxBuy(ins.recentAov || ins.total.aov) / 100).toFixed(2)}`} /></Field></div>
              <Field label="Notes (terms agreed, minimums, who to call)"><textarea name="notes" rows={4} defaultValue={s.notes} /></Field>
              <Submit>Save</Submit>
            </form>
          </Card>
          <Card title="Negotiating">
            <p className="text-[14px]">At your current selling price of <b>{gbp(Math.round(ins.recentAov || ins.total.aov))}</b> an item, a <b>{Math.round(ins.target * 100)}%</b> margin {ins.basis === 'stock' ? 'after stock' : 'after stock and fees'} means paying no more than <b>{gbp(Math.round(ins.maxBuy(ins.recentAov || ins.total.aov)))}</b> an item.</p>
            {s.avgCpu != null && <p className="mt-2 text-[14px]">{s.name} averages <b>{gbp(Math.round(s.avgCpu))}</b>: {s.avgCpu <= ins.maxBuy(ins.recentAov || ins.total.aov) ? 'already within that.' : <>you'd need about <b>{Math.round((1 - ins.maxBuy(ins.recentAov || ins.total.aov) / s.avgCpu) * 100)}% off</b>, or a higher selling price on their lines.</>}</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
