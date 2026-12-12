import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { suppliersSummary } from '@/lib/suppliers';
import { gbp } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { PageHeader, Card, Field, Empty } from '@/components/ui';
import { Submit } from '@/components/client';
import { saveSupplier } from './actions';

export const dynamic = 'force-dynamic';

export default async function Suppliers() {
  await requireUser('owner');
  const sups = await suppliersSummary();
  const totalSpent = sups.reduce((a, s) => a + s.spent, 0);
  return (
    <>
      <PageHeader title="Suppliers" sub="Everyone you buy stock from: what you've bought, what it cost per item, what you owe, and how their stock sells. Open one for the full account." />
      {sups.length === 0 ? <Empty>No suppliers yet. They appear here automatically from your stock invoices.</Empty> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{sups.map(s => (
          <Link key={s.id} href={`/suppliers/${s.id}`} className="block rounded-2xl border border-line bg-white p-5 transition hover:border-ink">
            <div className="flex items-start justify-between gap-2"><div className="text-lg font-extrabold">{s.name}</div>{s.owed > 0 && <span className="rounded-full bg-gold/20 px-2 py-0.5 text-[12px] font-bold">owe {gbp(s.owed, { dp: false })}</span>}</div>
            <div className="mt-1 text-[13px] text-taupe">{s.invoices} invoice{s.invoices === 1 ? '' : 's'}{s.lastDate ? ` · last ${fmtDate(s.lastDate)}` : ''}{s.terms_days != null ? ` · ${s.terms_days}-day terms` : ''}</div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-paper p-2"><div className="text-[11px] text-taupe">Spent</div><div className="num font-extrabold">{gbp(s.spent, { dp: false })}</div></div>
              <div className="rounded-xl bg-paper p-2"><div className="text-[11px] text-taupe">Avg per item</div><div className="num font-extrabold">{s.avgCpu == null ? '—' : gbp(Math.round(s.avgCpu))}</div></div>
              <div className="rounded-xl bg-paper p-2"><div className="text-[11px] text-taupe">Share of buying</div><div className="num font-extrabold">{totalSpent ? Math.round((s.spent / totalSpent) * 100) : 0}%</div></div>
            </div>
            {s.target_cpu_pence != null && s.avgCpu != null && <div className={`mt-3 text-[13px] font-semibold ${s.avgCpu <= s.target_cpu_pence ? 'text-good' : 'text-red'}`}>Target {gbp(s.target_cpu_pence)} an item · {s.avgCpu <= s.target_cpu_pence ? 'hitting it' : `${gbp(Math.round(s.avgCpu - s.target_cpu_pence))} over`}</div>}
          </Link>))}</div>)}
      <Card className="mt-6" title="Add a supplier">
        <form action={saveSupplier.bind(null, null)} className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <Field label="Name" className="sm:col-span-2"><input name="name" required placeholder="e.g. New Supplier Ltd" /></Field>
          <Field label="Contact"><input name="contact" /></Field>
          <Submit>Add</Submit>
        </form>
      </Card>
    </>
  );
}
