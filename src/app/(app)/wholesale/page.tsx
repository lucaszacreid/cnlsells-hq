import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { deals, getSettings, financialYear, creditBalances } from '@/lib/finance';
import { gbp, pct } from '@/lib/money';
import { fmtDate, today } from '@/lib/dates';
import { PageHeader, Card, Btn, Badge, Empty, Grid, Stat } from '@/components/ui';
import { payBadge } from '@/components/WholesaleBits';
import { stageLabel, stageIndex } from '@/lib/dealStages';

export const dynamic = 'force-dynamic';

export default async function Wholesale({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  await requireUser('owner');
  const { f = 'all' } = await searchParams;
  const [all, s, bal] = await Promise.all([deals(), getSettings(), creditBalances()]);
  const fy = financialYear(s);
  const t = today();
  const live = all.filter(d => d.status !== 'cancelled');
  const fyDeals = live.filter(d => d.date >= fy.start && d.date <= fy.end);
  const sales = fyDeals.reduce((a, d) => a + d.net, 0), profit = fyDeals.reduce((a, d) => a + d.profit, 0);
  const owed = live.reduce((a, d) => a + d.owed, 0), overdue = live.filter(d => d.owed && d.due_date && d.due_date < t);
  const creditOut = [...bal.values()].reduce((a, v) => a + Math.max(0, v), 0);
  const open = live.filter(d => stageIndex((d as any).stage) < stageIndex('closed'));
  const rows = all.filter(d => f === 'open' ? open.includes(d) : f === 'unpaid' ? d.owed > 0 : f === 'overdue' ? overdue.includes(d) : f === 'undelivered' ? d.status === 'agreed' : true);
  const tab = (k: string, l: string, n: number) => <Link href={k === 'all' ? '/wholesale' : `/wholesale?f=${k}`} className={`rounded-full px-4 py-2 text-sm font-bold ${f === k ? 'bg-ink text-white' : 'border border-line bg-white'}`}>{l} <span className="opacity-60">{n}</span></Link>;
  return (
    <>
      <PageHeader title="Wholesale" sub="Stock you sell on directly, outside the auctions: who bought it, what they owe, the stock it came from, and the profit."
        actions={<><Btn href="/customers" variant="light">Customers</Btn><Btn href="/wholesale/new" variant="light">+ New deal</Btn><Btn href="/wholesale/invoice/new">+ New invoice</Btn></>} />
      <Grid>
        <Stat tone="dark" label="Wholesale sales this year" value={gbp(sales, { dp: false })} sub={`${fyDeals.length} deals`} />
        <Stat label="Profit this year" value={gbp(profit, { dp: false })} sub={`${pct(profit, sales)} margin`} tone={profit < 0 ? 'bad' : undefined} />
        <Stat label="Customers owe you" value={gbp(owed, { dp: false })} tone={overdue.length ? 'bad' : owed ? 'warn' : 'good'} sub={overdue.length ? `${overdue.length} overdue` : 'nothing overdue'} />
        <Stat label="Referral credit outstanding" value={gbp(creditOut, { dp: false })} sub="owed to customers as credit" />
      </Grid>
      <div className="my-5 flex flex-wrap gap-2">{tab('all', 'All', all.length)}{tab('open', 'Open deals', open.length)}{tab('unpaid', 'Unpaid', live.filter(d => d.owed > 0).length)}{tab('overdue', 'Overdue', overdue.length)}{tab('undelivered', 'Not delivered', live.filter(d => d.status === 'agreed').length)}</div>
      <Card>
        {rows.length === 0 ? <Empty>No deals here yet. <Link href="/wholesale/new" className="font-bold underline">Record a wholesale deal</Link>.</Empty> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Date</th><th>Customer</th><th>Deal</th><th className="r">Price</th><th className="r">Profit</th><th className="r">Owed</th><th>Payment</th><th>Where it's at</th></tr></thead>
            <tbody>{rows.map(d => (
              <tr key={d.id}>
                <td className="whitespace-nowrap"><Link href={`/wholesale/${d.id}`} className="font-bold hover:underline">{fmtDate(d.date)}</Link><div className="text-[12px] text-taupe">{d.invoice_no}</div></td>
                <td><Link href={`/customers/${d.customer_id}`} className="font-semibold hover:underline">{d.customer}</Link>{d.business && <div className="text-[12px] text-taupe">{d.business}</div>}</td>
                <td className="text-[14px]">{(d as any).deal_type === 'broker' && <Badge tone="dark">Brokered</Badge>} {d.description || '—'}{d.units ? <span className="text-taupe"> · {d.units} units</span> : ''}</td>
                <td className="r">{gbp(d.net)}{d.credit_used_pence > 0 && <div className="text-[12px] text-taupe">after {gbp(d.credit_used_pence)} credit</div>}</td>
                <td className={`r ${d.profit < 0 ? 'text-red' : ''}`}>{d.cost == null ? <Badge tone="warn">no cost</Badge> : gbp(d.profit)}</td>
                <td className="r font-bold">{d.owed ? gbp(d.owed) : '—'}</td>
                <td>{payBadge(d)}{d.owed > 0 && d.due_date && <div className="mt-1 text-[12px] text-taupe">due {fmtDate(d.due_date)}</div>}</td>
                <td>{(() => { const st = (d as any).stage as string; return <><Badge tone={st === 'closed' || st === 'delivered' ? 'good' : st === 'cancelled' ? 'plain' : st === 'offered' ? 'warn' : 'dark'}>{stageLabel(st)}</Badge>{(d as any).expected_date && stageIndex(st) < stageIndex('stock_in') && st !== 'cancelled' && <div className="mt-1 text-[12px] text-taupe">stock due {fmtDate((d as any).expected_date)}</div>}</>; })()}</td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>
    </>
  );
}
