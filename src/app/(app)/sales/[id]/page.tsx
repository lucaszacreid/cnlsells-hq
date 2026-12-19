import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { invoices } from '@/lib/finance';
import { gbp } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { PageHeader, Card, Field, Badge } from '@/components/ui';
import { StreamForm } from '@/components/StreamForm';
import { Submit, ConfirmDelete } from '@/components/client';
import { Files } from '@/components/Files';
import { StreamEngagement } from '@/components/Engagement';
import { updateStream, deleteStream, addAllocation, removeAllocation } from '../actions';

export default async function StreamPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const [s] = await db()`select * from streams where id = ${id}`;
  if (!s) notFound();
  const { saved } = await searchParams;
  const allocs = await db()`select ss.id, ss.units, si.supplier, si.invoice_no, si.description, si.total_pence::numeric / nullif(si.units,0) cpu
    from stream_stock ss join stock_invoices si on si.id = ss.invoice_id where ss.stream_id = ${id}`;
  const inv = (await invoices(`status = 'received'`)).filter(i => i.remaining > 0);
  const allocTotal = allocs.reduce((a: number, r: any) => a + r.units * Number(r.cpu || 0), 0);
  return (
    <>
      <PageHeader title={s.title || `Stream ${fmtDate(s.date)}`} sub={saved ? <Badge tone="good">Saved</Badge> : `Stream on ${fmtDate(s.date)}`}
        actions={<ConfirmDelete action={deleteStream.bind(null, id)} label="Delete stream" />} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Details"><StreamForm action={updateStream.bind(null, id)} s={s} /></Card>
        <div className="space-y-6">
          <StreamEngagement id={id} />
          {s.room_id && <Card title="TikTok LIVE stats">
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">{([
              ['Length', s.duration_mins ? `${Math.floor(s.duration_mins / 60)}h ${s.duration_mins % 60}m` : '—'],
              ['Sales per hour', s.duration_mins ? gbp(Math.round(Number(s.gross_pence) / (s.duration_mins / 60))) : '—'],
              ['Customers', s.customers], ['Orders', s.orders],
              ['Avg order', s.orders ? gbp(Math.round(Number(s.gross_pence) / s.orders)) : '—'], ['Views', Number(s.views).toLocaleString('en-GB')],
              ['New followers', s.new_followers], ['Comments', Number(s.comments).toLocaleString('en-GB')], ['Likes', Number(s.likes).toLocaleString('en-GB')],
            ] as [string, any][]).map(([l, v]) => <div key={l}><div className="text-[12px] font-semibold text-taupe">{l}</div><div className="num text-lg font-extrabold">{v ?? '—'}</div></div>)}</div>
            <p className="mt-3 text-[12px] text-taupe">Started {s.start_at} · Room {s.room_id}</p>
          </Card>}
          <Card title="Stock sold in this stream (optional)">
            <p className="mb-3 text-sm text-ink2">You don't need this: by default the stock cost is items sold × your blended cost per item. Only link batches if you sold a specific lot and want exact figures{s.cogs_pence != null && ' (the manual figure on the left overrides this)'}.</p>
            {allocs.length > 0 && <ul className="mb-4 divide-y divide-line rounded-xl border border-line">{allocs.map((a: any) => (
              <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span><b>{a.units} units</b> · {a.supplier} {a.invoice_no} <span className="text-taupe">{a.description}</span></span>
                <span className="flex items-center gap-2 num">{gbp(Math.round(a.units * Number(a.cpu || 0)))}<ConfirmDelete label="×" message="Remove this link?" action={removeAllocation.bind(null, a.id)} /></span>
              </li>))}
              <li className="flex justify-between px-3 py-2 text-sm font-bold"><span>Total stock cost</span><span className="num">{gbp(Math.round(allocTotal))}</span></li></ul>}
            {inv.length ? (
              <form action={addAllocation.bind(null, id)} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_100px_auto] sm:items-end">
                <Field label="Batch"><select name="invoice_id">{inv.map(i => <option key={i.id} value={i.id}>{i.supplier} {i.invoice_no} · {i.remaining} left @ {gbp(Math.round(i.cpu))}</option>)}</select></Field>
                <Field label="Units"><input name="units" inputMode="numeric" required /></Field>
                <Submit variant="light">Add</Submit>
              </form>) : <p className="text-sm text-taupe">No received stock with units left. Add stock invoices and mark them received.</p>}
          </Card>
          <Card title="Files"><p className="mb-3 text-sm text-ink2">Settlement statement, label PDF summary, anything else.</p><Files entity="stream" id={id} /></Card>
        </div>
      </div>
    </>
  );
}
