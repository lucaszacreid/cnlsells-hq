import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { deals, getSettings } from '@/lib/finance';
import { gbp } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { Btn } from '@/components/ui';
import { PrintButton } from '@/components/PrintButton';
import { Logo } from '@/components/Logo';
import { STAGES, stageLabel } from '@/lib/dealStages';

export const dynamic = 'force-dynamic';

// Internal completion statement: every cost, payment, date and the profit on one page.
export default async function DealStatement({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const [d] = await deals(`d.id = ${id}`);
  if (!d) notFound();
  const dd: any = d;
  const sql = db();
  const s = await getSettings();
  const costs = await sql`select * from deal_costs where deal_id = ${id} order by id`;
  const pays = await sql`select * from deal_payments where deal_id = ${id} order by date`;
  const events = await sql`select * from deal_events where deal_id = ${id} order by at`;
  const stock = await sql`select ds.units, si.supplier, si.invoice_no, (si.total_pence::numeric / nullif(si.units,0) * ds.units) cost from deal_stock ds join stock_invoices si on si.id = ds.invoice_id where ds.deal_id = ${id}`;
  const dates: Record<string, string> = dd.stage_dates || {};
  const units = Number(d.units) || 0;
  const profit = d.cost == null ? null : d.net - d.cost;
  const costPaid = costs.filter((c: any) => c.paid_date).reduce((a: number, c: any) => a + Number(c.amount_pence), 0);
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-6 flex flex-wrap gap-2"><Btn href={`/wholesale/${id}`} variant="light">‹ Back to deal</Btn><span className="flex-1" /><PrintButton label="Print / save PDF" /></div>
      <article className="print-card rounded-2xl border border-line bg-white p-8 sm:p-12">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex items-center gap-4"><Logo size={60} /><div><div className="text-lg font-extrabold">{s.legal_name}</div><div className="text-sm text-ink2">Deal statement · internal</div></div></div>
          <div className="text-right"><div className="text-xl font-extrabold">{d.invoice_no}</div><div className="text-sm text-ink2">{stageLabel(dd.stage)}{dates.closed ? ` · closed ${fmtDate(dates.closed)}` : ''}</div></div>
        </header>
        <section className="mt-8 grid gap-4 sm:grid-cols-2 text-sm">
          <div><div className="text-[12px] font-bold text-taupe">BUYER</div><div className="font-bold">{d.business || d.customer}</div>{d.business && <div>{d.customer}</div>}</div>
          <div><div className="text-[12px] font-bold text-taupe">SUPPLIER</div><div className="font-bold">{dd.supplier || stock.map((x: any) => x.supplier).join(', ') || '—'}</div></div>
          <div className="sm:col-span-2"><div className="text-[12px] font-bold text-taupe">STOCK</div><div>{d.description || '—'}{units ? ` · ${units} units` : ''}</div></div>
        </section>
        <table className="t mt-8 w-full"><tbody>
          <tr><td>Buyer price{units ? ` (${units} × ${gbp(Math.round(Number(d.total_pence) / units))})` : ''}</td><td className="r">{gbp(d.total_pence)}</td></tr>
          {d.credit_used_pence > 0 && <tr><td>Referral credit used</td><td className="r">−{gbp(d.credit_used_pence)}</td></tr>}
          {costs.map((c: any) => <tr key={c.id}><td className="text-ink2">{c.kind === 'supplier' ? 'Supplier' : c.kind === 'carriage' ? 'Delivery' : 'Other'}: {c.description}{c.paid_date ? ` (paid ${fmtDate(c.paid_date)})` : ' (unpaid)'}</td><td className="r text-ink2">−{gbp(c.amount_pence)}</td></tr>)}
          {!costs.length && stock.map((x: any, i: number) => <tr key={i}><td className="text-ink2">Stock: {x.units} units from {x.supplier} {x.invoice_no}</td><td className="r text-ink2">−{gbp(Math.round(Number(x.cost)))}</td></tr>)}
          {!costs.length && !stock.length && d.cost != null && <tr><td className="text-ink2">Stock cost</td><td className="r text-ink2">−{gbp(d.cost)}</td></tr>}
          <tr className="font-extrabold"><td>Profit</td><td className="r text-lg">{profit == null ? '—' : gbp(profit)}</td></tr>
          {profit != null && d.net > 0 && <tr><td className="text-taupe">Margin{units ? ' · per unit' : ''}</td><td className="r text-taupe">{Math.round((profit / d.net) * 100)}%{units ? ` · ${gbp(Math.round(profit / units))}` : ''}</td></tr>}
        </tbody></table>
        <section className="mt-6 grid gap-4 sm:grid-cols-2 text-sm">
          <div className="rounded-xl bg-paper p-4"><div className="font-bold">Money in from buyer</div>{pays.map((p: any) => <div key={p.id}>{fmtDate(p.date)} · {p.method} · {gbp(p.amount_pence)}</div>)}<div className="mt-1 font-bold">{gbp(d.paid)} received{d.owed > 0 ? ` · ${gbp(d.owed)} owed` : ''}</div></div>
          <div className="rounded-xl bg-paper p-4"><div className="font-bold">Money out</div><div>{gbp(costPaid)} paid to supplier & costs</div><div className="mt-1 font-bold">Net cash on the deal: {gbp(d.paid - costPaid)}</div></div>
        </section>
        <section className="mt-6 text-sm"><div className="text-[12px] font-bold text-taupe">TIMELINE</div>
          <ul className="mt-1 space-y-0.5">{STAGES.filter(st => dates[st.key]).map(st => <li key={st.key}>{fmtDate(dates[st.key])} · {st.label}</li>)}
            {events.filter((e: any) => e.note).map((e: any) => <li key={e.id} className="text-ink2">{new Date(e.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' })} · {e.note}{e.public ? '' : ' (private)'}</li>)}</ul></section>
        <p className="mt-8 text-[12px] text-taupe">Internal statement for {s.legal_name}. Not for the buyer: send them the invoice or tracker link instead.</p>
      </article>
    </div>
  );
}
