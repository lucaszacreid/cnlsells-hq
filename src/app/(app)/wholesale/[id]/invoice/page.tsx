import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { deals, getSettings } from '@/lib/finance';
import { gbp } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { Btn } from '@/components/ui';
import { PrintButton } from '@/components/PrintButton';
import { Logo } from '@/components/Logo';

export default async function Invoice({ params }: { params: Promise<{ id: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const [d] = await deals(`d.id = ${id}`);
  if (!d) notFound();
  const s = await getSettings();
  const [c] = await db()`select * from customers where id = ${d.customer_id}`;
  const pays = await db()`select * from deal_payments where deal_id = ${id} order by date`;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-6 flex flex-wrap gap-2"><Btn href={`/wholesale/${id}`} variant="light">‹ Back to deal</Btn><span className="flex-1" /><PrintButton label="Print / save PDF" /></div>
      <article className="print-card rounded-2xl border border-line bg-white p-8 sm:p-12">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex items-center gap-4"><Logo size={72} /><div><div className="text-xl font-extrabold">{s.legal_name}</div><div className="text-sm text-ink2">{s.address}</div>{s.company_number && <div className="text-sm text-ink2">Company no. {s.company_number}</div>}</div></div>
          <div className="text-right"><div className="display text-5xl">Invoice</div><div className="mt-1 font-bold">{d.invoice_no}</div><div className="text-sm text-ink2">Date {fmtDate(d.date)}</div>{d.due_date && <div className="text-sm text-ink2">Due {fmtDate(d.due_date)}</div>}</div>
        </header>
        <section className="mt-10"><div className="text-[12px] font-bold text-taupe">BILL TO</div>
          <div className="mt-1 font-extrabold">{c.business || c.name}</div>{c.business && <div>{c.name}</div>}
          {c.address && <div className="whitespace-pre-line text-sm">{c.address}</div>}{c.email && <div className="text-sm">{c.email}</div>}{c.phone && <div className="text-sm">{c.phone}</div>}</section>
        <table className="t mt-8"><thead><tr><th>Description</th><th className="r">Qty</th><th className="r">Amount</th></tr></thead>
          <tbody>
            <tr><td>{d.description || 'Stock'}</td><td className="r">{d.units || ''}</td><td className="r">{gbp(d.total_pence)}</td></tr>
            {d.credit_used_pence > 0 && <tr><td>Referral credit applied</td><td></td><td className="r">-{gbp(d.credit_used_pence)}</td></tr>}
            <tr className="font-extrabold"><td>Total</td><td></td><td className="r text-lg">{gbp(d.net)}</td></tr>
            {pays.map((p: any) => <tr key={p.id}><td className="text-ink2">Paid {fmtDate(p.date)} ({p.method})</td><td></td><td className="r text-ink2">-{gbp(p.amount_pence)}</td></tr>)}
            <tr className="font-extrabold"><td>Balance due</td><td></td><td className="r text-lg">{gbp(d.owed)}</td></tr>
          </tbody></table>
        {!s.vat_registered && <p className="mt-6 text-sm text-ink2">{s.legal_name} is not registered for VAT. No VAT has been charged.</p>}
        <p className="mt-2 text-sm text-ink2">Thank you for your business.</p>
      </article>
    </div>
  );
}
