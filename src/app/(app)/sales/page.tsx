import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { gbp, pct } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { PageHeader, Card, Btn, Badge, Empty } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Sales() {
  await requireUser('owner');
  const rows = await db().unsafe(`
    with a as (select ss.stream_id, sum(ss.units * si.total_pence::numeric / nullif(si.units,0)) cost from stream_stock ss join stock_invoices si on si.id = ss.invoice_id group by 1)
    select st.*, coalesce(st.cogs_pence, a.cost) cogs, st.items_sold * (select sum(total_pence)::numeric / nullif(sum(units),0) from stock_invoices where units > 0) est from streams st left join a on a.stream_id = st.id order by date desc, id desc`);
  return (
    <>
      <PageHeader title="Sales & streams" sub="Every live auction with what it made. Stock cost uses your blended average cost per item. Fill in fees and payout from the TikTok settlement so profit is accurate."
        actions={<><Btn href="/sales/import">Import from TikTok</Btn><Btn href="/sales/new" variant="light">+ New stream</Btn></>} />
      <Card>
        {rows.length === 0 ? <Empty>No streams yet. <Link href="/sales/import" className="font-bold underline">Paste your TikTok LIVE export</Link>, add one by hand, or run Pick &amp; Pack and press "Save to sales".</Empty> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Date</th><th>Stream</th><th className="r">Length</th><th className="r">£/hour</th><th className="r">Customers</th><th className="r">Items</th><th className="r">Gross</th><th className="r">Fees + ship</th><th className="r">Stock cost</th><th className="r">Profit</th><th className="r">Margin</th><th>Payout</th></tr></thead>
            <tbody>{rows.map((r: any) => {
              const gross = Number(r.gross_pence), net = gross - Number(r.fees_pence) - Number(r.shipping_pence) - Number(r.refunds_pence);
              const exact = r.cogs != null, cogs = exact ? Math.round(Number(r.cogs)) : r.est != null ? Math.round(Number(r.est)) : null, profit = net - (cogs ?? 0);
              return <tr key={r.id}>
                <td className="whitespace-nowrap"><Link className="font-bold underline-offset-2 hover:underline" href={`/sales/${r.id}`}>{fmtDate(r.date)}</Link></td>
                <td>{r.title || '—'} {r.source === 'pickpack' && <Badge>PDF</Badge>}{r.room_id && <Badge tone="dark">TikTok</Badge>}</td>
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
    </>
  );
}
