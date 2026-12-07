import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { gbp, pct } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { PageHeader, Card, Btn, Badge, Empty, Field } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { addPayout, deletePayout } from './actions';
import { today } from '@/lib/dates';

export const dynamic = 'force-dynamic';

export default async function Sales() {
  await requireUser('owner');
  const rows = await db().unsafe(`
    with a as (select ss.stream_id, sum(ss.units * si.total_pence::numeric / nullif(si.units,0)) cost from stream_stock ss join stock_invoices si on si.id = ss.invoice_id group by 1)
    select st.*, coalesce(st.cogs_pence, a.cost) cogs, st.items_sold * (select sum(total_pence)::numeric / nullif(sum(units),0) from stock_invoices where units > 0) est from streams st left join a on a.stream_id = st.id order by date desc, id desc`);
  const payouts = await db()`select * from platform_payouts where platform = 'whatnot' order by date desc, id desc`;
  const [ch] = await db()`select (select coalesce(sum(gross_pence),0) from streams where platform <> 'whatnot')::bigint tiktok, (select count(*) from streams where platform <> 'whatnot')::int nstreams,
    (select count(*) from streams where platform = 'whatnot')::int nshows,
    (select coalesce(sum(gross_pence),0) from streams where platform = 'whatnot')::bigint + case when exists (select 1 from streams where platform = 'whatnot') then 0 else (select coalesce(sum(amount_pence),0) from platform_payouts where platform = 'whatnot') end::bigint whatnot,
    (select coalesce(sum(total_pence - credit_used_pence),0) from wholesale_deals where status <> 'cancelled')::bigint wholesale`;
  const chTotal = Number(ch.tiktok) + Number(ch.whatnot) + Number(ch.wholesale) || 1;
  const chans = [['TikTok Shop', Number(ch.tiktok), 'bg-ink', `${ch.nstreams} streams (sales before fees)`], ['Whatnot', Number(ch.whatnot), 'bg-[#e8c400]', ch.nshows ? `${ch.nshows} shows` : `${payouts.length} payouts (after fees)`], ['Wholesale', Number(ch.wholesale), 'bg-taupe', 'direct deals']] as const;
  return (
    <>
      <PageHeader title="Sales & streams" sub="Every live auction with what it made. Stock cost uses your blended average cost per item. Fill in fees and payout from the TikTok settlement so profit is accurate."
        actions={<><Btn href="/sales/import">Import TikTok / Whatnot</Btn><Btn href="/sales/new" variant="light">+ New stream</Btn></>} />
      <Card className="mb-6" title="Where your sales come from (all time)">
        <div className="flex h-5 overflow-hidden rounded-full bg-paper">{chans.map(([n, v, c]) => <div key={n} className={c} style={{ width: `${(v / chTotal) * 100}%` }} title={n} />)}</div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">{chans.map(([n, v, c, sub]) => (
          <div key={n} className="flex items-start gap-3"><i className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${c}`} /><div><div className="text-sm font-semibold text-taupe">{n}</div><div className="num text-2xl font-extrabold">{gbp(v, { dp: false })}</div><div className="text-[12px] text-ink2">{sub} · {Math.round((v / chTotal) * 100)}%</div></div></div>))}</div>
      </Card>
      <h2 className="mb-3 text-xl font-extrabold">Streams &amp; shows</h2>
      <Card>
        {rows.length === 0 ? <Empty>No streams yet. <Link href="/sales/import" className="font-bold underline">Paste your TikTok LIVE export</Link>, add one by hand, or run Pick &amp; Pack and press "Save to sales".</Empty> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Date</th><th>Stream</th><th className="r">Length</th><th className="r">£/hour</th><th className="r">Customers</th><th className="r">Items</th><th className="r">Gross</th><th className="r">Fees + ship</th><th className="r">Stock cost</th><th className="r">Profit</th><th className="r">Margin</th><th>Payout</th></tr></thead>
            <tbody>{rows.map((r: any) => {
              const gross = Number(r.gross_pence), net = gross - Number(r.fees_pence) - Number(r.shipping_pence) - Number(r.refunds_pence);
              const exact = r.cogs != null, cogs = exact ? Math.round(Number(r.cogs)) : r.est != null ? Math.round(Number(r.est)) : null, profit = net - (cogs ?? 0);
              return <tr key={r.id}>
                <td className="whitespace-nowrap"><Link className="font-bold underline-offset-2 hover:underline" href={`/sales/${r.id}`}>{fmtDate(r.date)}</Link></td>
                <td>{r.title || '—'} {r.source === 'pickpack' && <Badge>PDF</Badge>}{r.platform === 'whatnot' ? <span className="ml-1 rounded-full bg-[#ffe14d] px-2 py-0.5 text-[11px] font-extrabold">WHATNOT</span> : r.room_id && <Badge tone="dark">TikTok</Badge>}</td>
                <td className="r">{r.duration_mins ? `${Math.floor(r.duration_mins / 60)}h${String(r.duration_mins % 60).padStart(2, '0')}` : '—'}</td>
                <td className="r">{r.duration_mins ? gbp(Math.round(gross / (r.duration_mins / 60)), { dp: false }) : '—'}</td>
                <td className="r">{r.customers ?? '—'}</td>
                <td className="r">{r.items_sold}</td><td className="r">{gbp(gross)}</td>
                <td className="r">{gbp(Number(r.fees_pence) + Number(r.shipping_pence))}</td>
                <td className="r">{cogs == null ? <Badge tone="warn">add stock</Badge> : <>{gbp(cogs)}{!exact && <div className="text-[11px] text-taupe">blended avg</div>}</>}</td>
                <td className={`r font-bold ${profit < 0 ? 'text-red' : ''}`}>{gbp(profit)}</td><td className="r">{pct(profit, gross)}</td>
                <td>{r.payout_pence > 0 ? <Badge tone="good">{gbp(Number(r.payout_pence))}</Badge> : <Badge tone="warn">awaiting</Badge>}</td>
              </tr>;
            })}</tbody>
          </table></div>
        )}
      </Card>
      <h2 className="mb-3 mt-8 text-xl font-extrabold">Whatnot payouts</h2>
      <Card>
        <form action={addPayout} className="mb-4 flex flex-wrap items-end gap-3">
          <input type="hidden" name="platform" value="whatnot" />
          <Field label="Amount £"><input name="amount" inputMode="decimal" required className="!w-32" /></Field>
          <Field label="Date"><input type="date" name="date" defaultValue={today()} required /></Field>
          <Field label="Note" className="min-w-40 flex-1"><input name="notes" /></Field>
          <Submit variant="light">Add one</Submit>
          <Btn href="/sales/import" variant="light">Paste payout list</Btn>
        </form>
        {payouts.length === 0 ? <Empty>No Whatnot payouts yet. Copy your payout list from Whatnot and paste it on the import page.</Empty> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Paid out</th><th>Arrived in bank</th><th className="r">Amount</th><th>Status</th><th></th></tr></thead>
            <tbody>{payouts.map((p: any) => <tr key={p.id}><td className="whitespace-nowrap font-bold">{fmtDate(p.date)} <span className="font-normal text-taupe">{String(p.initiated_at).slice(11)}</span></td><td>{p.completed_at || '—'}</td><td className="r font-bold">{gbp(Number(p.amount_pence))}</td><td>{p.status}{p.notes && <span className="text-taupe"> · {p.notes}</span>}</td>
              <td><ConfirmDelete label="×" message="Delete this payout?" action={deletePayout.bind(null, p.id)} /></td></tr>)}</tbody>
          </table></div>)}
        <p className="mt-3 text-[12px] text-taupe">{ch.nshows ? 'Your Whatnot shows are imported, so these payouts are just money moving to your bank and aren\'t counted as extra sales.' : 'No Whatnot shows imported yet, so these payouts (after Whatnot fees) count as Whatnot income. Import your shows list for exact sales, fees and items.'}</p>
      </Card>
    </>
  );
}
