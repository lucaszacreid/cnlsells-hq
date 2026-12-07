import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { invoices } from '@/lib/finance';
import { gbp } from '@/lib/money';
import { fmtDate, today } from '@/lib/dates';
import { PageHeader, Card, Field, Badge, Stat } from '@/components/ui';
import { InvoiceForm } from '@/components/InvoiceForm';
import { Submit, ConfirmDelete } from '@/components/client';
import { Files } from '@/components/Files';
import { updateInvoice, deleteInvoice, addPayment, deletePayment, markReceived } from '../actions';

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const [i] = await invoices(`si.id = ${id}`);
  if (!i) notFound();
  const { saved } = await searchParams;
  const pays = await db()`select * from invoice_payments where invoice_id = ${id} order by date`;
  const sold = await db()`select ss.units, st.id, st.date, st.title from stream_stock ss join streams st on st.id = ss.stream_id where ss.invoice_id = ${id} order by st.date`;
  const sup = (await db()`select distinct supplier from stock_invoices order by 1`).map((r: any) => r.supplier);
  return (
    <>
      <PageHeader title={i.supplier} sub={<>{i.invoice_no && <>Invoice {i.invoice_no} · </>}{i.description} {saved && <Badge tone="good">Saved</Badge>}</>}
        actions={<>{i.status !== 'received' && <form action={markReceived.bind(null, id)}><Submit variant="light">Mark as received</Submit></form>}<ConfirmDelete action={deleteInvoice.bind(null, id)} label="Delete invoice" /></>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat tone="dark" label="Invoice total" value={gbp(i.total_pence)} sub={`${i.units} units @ ${gbp(Math.round(i.cpu))}`} />
        <Stat label="Paid" value={gbp(i.paid)} />
        <Stat label="Still owed" value={gbp(i.owed)} tone={i.owed && i.due_date && i.due_date < today() ? 'bad' : i.owed ? 'warn' : 'good'} sub={i.owed ? `due ${fmtDate(i.due_date)}` : 'fully paid'} />
        <Stat label="Units left" value={`${i.remaining} / ${i.units}`} sub={`${gbp(i.remainingValue)} at cost`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Details"><InvoiceForm action={updateInvoice.bind(null, id)} i={i} suppliers={sup} /></Card>
        <div className="space-y-6">
          <Card title="Payments">
            {pays.length > 0 && <ul className="mb-4 divide-y divide-line rounded-xl border border-line">{pays.map((p: any) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><span>{fmtDate(p.date)} · {p.method} <span className="text-taupe">{p.note}</span></span>
                <span className="flex items-center gap-2 font-bold num">{gbp(p.amount_pence)}<ConfirmDelete label="×" message="Remove this payment?" action={deletePayment.bind(null, p.id)} /></span></li>))}</ul>}
            {i.owed > 0 ? <form action={addPayment.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Amount £"><input name="amount" inputMode="decimal" defaultValue={(i.owed / 100).toFixed(2)} required /></Field>
              <Field label="Date"><input type="date" name="date" defaultValue={today()} required /></Field>
              <Field label="Method"><select name="method"><option>Bank</option><option>Card</option><option>Cash</option><option>Other</option></select></Field>
              <Field label="Note"><input name="note" /></Field>
              <Submit className="sm:col-span-2">Record payment</Submit></form> : <p className="text-sm font-semibold text-good">Fully paid.</p>}
          </Card>
          <Card title="Invoice & documents"><Files entity="stock" id={id} /></Card>
          <Card title="Sold through">{sold.length ? <ul className="space-y-1 text-sm">{sold.map((r: any, k: number) => <li key={k}><a className="underline" href={`/sales/${r.id}`}>{fmtDate(r.date)} {r.title}</a>: {r.units} units</li>)}</ul> : <p className="text-sm text-taupe">Not linked to any stream yet. Link it from a stream's page.</p>}</Card>
        </div>
      </div>
    </>
  );
}
