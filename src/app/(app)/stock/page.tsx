import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { stockPosition } from '@/lib/finance';
import { gbp } from '@/lib/money';
import { fmtDate, today } from '@/lib/dates';
import { PageHeader, Card, Btn, Badge, Empty, Grid, Stat } from '@/components/ui';

export const dynamic = 'force-dynamic';
const ST: Record<string, [string, 'warn' | 'plain' | 'good']> = { preorder: ['Pre-ordered', 'warn'], in_transit: ['On its way', 'plain'], received: ['In stock', 'good'] };

export default async function Stock({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  await requireUser('owner');
  const { f = 'all' } = await searchParams;
  const s = await stockPosition();
  const t = today();
  const rows = s.inv.filter(i => f === 'owed' ? i.owed > 0 : f === 'incoming' ? i.status !== 'received' : f === 'onhand' ? i.status === 'received' && i.remaining > 0 : true);
  const bySupplier = Object.entries(s.inv.reduce((a: Record<string, number>, i) => (i.owed ? { ...a, [i.supplier]: (a[i.supplier] || 0) + i.owed } : a), {})).sort((a, b) => b[1] - a[1]);
  const tab = (k: string, l: string, n: number) => <Link href={k === 'all' ? '/stock' : `/stock?f=${k}`} className={`rounded-full px-4 py-2 text-sm font-bold ${f === k ? 'bg-ink text-white' : 'border border-line bg-white'}`}>{l} <span className="opacity-60">{n}</span></Link>;
  return (
    <>
      <PageHeader title="Stock & invoices" sub="Every stock order from pre-order to sold, what you've paid and what you still owe." actions={<Btn href="/stock/new">+ Stock invoice</Btn>} />
      <Grid>
        <Stat tone="dark" label="Owed to suppliers" value={gbp(s.owed, { dp: false })} sub={s.overdue.length ? `${s.overdue.length} overdue` : 'nothing overdue'} />
        <Stat label="Stock on hand (cost)" value={gbp(s.onHandValue, { dp: false })} sub={`${s.onHandUnits.toLocaleString('en-GB')} units left`} />
        <Stat label="Incoming (pre-orders)" value={gbp(s.incomingValue, { dp: false })} sub={`${s.incomingUnits.toLocaleString('en-GB')} units`} />
        <Stat label="Money tied up in stock" value={gbp(s.tiedUp, { dp: false })} sub="paid for, not yet sold" />
      </Grid>
      {bySupplier.length > 0 && <Card className="mt-6" title="Owed by supplier"><div className="flex flex-wrap gap-2">{bySupplier.map(([n, v]) => <span key={n} className="rounded-xl border border-line px-3 py-2 text-sm"><b>{n}</b> <span className="num">{gbp(v)}</span></span>)}</div></Card>}
      <div className="my-5 flex flex-wrap gap-2">{tab('all', 'All', s.inv.length)}{tab('owed', 'Owed', s.inv.filter(i => i.owed > 0).length)}{tab('incoming', 'Incoming', s.inv.filter(i => i.status !== 'received').length)}{tab('onhand', 'On hand', s.inv.filter(i => i.status === 'received' && i.remaining > 0).length)}</div>
      <Card>
        {rows.length === 0 ? <Empty>Nothing here yet. <Link className="font-bold underline" href="/stock/new">Add a stock invoice</Link>.</Empty> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Supplier</th><th>Status</th><th className="r">Units</th><th className="r">Cost/unit</th><th className="r">Total</th><th className="r">Paid</th><th className="r">Owed</th><th>Due</th></tr></thead>
            <tbody>{rows.map(i => (
              <tr key={i.id}>
                <td><Link href={`/stock/${i.id}`} className="font-bold underline-offset-2 hover:underline">{i.supplier}</Link><div className="text-[12px] text-taupe">{[i.invoice_no, i.description].filter(Boolean).join(' · ')}</div></td>
                <td><Badge tone={ST[i.status]?.[1]}>{ST[i.status]?.[0] ?? i.status}</Badge>{i.status !== 'received' && i.expected_date && <div className="mt-1 text-[12px] text-taupe">due in {fmtDate(i.expected_date)}</div>}</td>
                <td className="r">{i.units}{i.allocated > 0 && <div className="text-[12px] text-taupe">{i.allocated} sold on</div>}</td><td className="r">{gbp(Math.round(i.cpu))}</td><td className="r">{gbp(i.total_pence)}</td><td className="r">{gbp(i.paid)}</td>
                <td className={`r font-bold ${i.owed ? '' : 'text-good'}`}>{i.owed ? gbp(i.owed) : 'Paid'}</td>
                <td className={`whitespace-nowrap ${i.owed && i.due_date && i.due_date < t ? 'font-bold text-red' : ''}`}>{i.owed ? fmtDate(i.due_date) : ''}</td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>
    </>
  );
}
