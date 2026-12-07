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
  const lines = await db()`select * from stock_invoice_lines where invoice_id = ${id} order by position, id`;
  const [st] = await db()`select legal_name, business_name from settings where id = 1`;
  const wrongCo = !!i.billed_to && !String(i.billed_to).toLowerCase().includes(String(st.legal_name || 'cnl').toLowerCase().split(' ')[0]);
  return (
    <>
      <PageHeader title={i.supplier} sub={<>{i.invoice_no && <>Invoice {i.invoice_no} · </>}{i.description} {saved && <Badge tone="good">Saved</Badge>}</>}
        actions={<>{i.status !== 'received' && <form action={markReceived.bind(null, id)}><Submit variant="light">Mark as received</Submit></form>}<ConfirmDelete action={deleteInvoice.bind(null, id)} label="Delete invoice" /></>} />
      {wrongCo && <p className="mb-4 rounded-lg border-2 border-gold bg-[#fbefcf] p-3 text-sm font-semibold text-[#6b4c00]">This invoice is addressed to {(i as any).billed_to}, not {st.legal_name}. Stock bought in another company's name normally can't go in these accounts. Check with Burgoyne Carey.</p>}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat tone="dark" label="Invoice total" value={gbp(i.total_pence)} sub={`${i.units} units @ ${gbp(Math.round(i.cpu))}`} />
        <Stat label="Paid" value={gbp(i.paid)} />
        <Stat label="Still owed" value={gbp(i.owed)} tone={i.owed && i.due_date && i.due_date < today() ? 'bad' : i.owed ? 'warn' : 'good'} sub={i.owed ? `due ${fmtDate(i.due_date)}` : 'fully paid'} />
        <Stat label="Units left" value={`${i.remaining} / ${i.units}`} sub={`${gbp(i.remainingValue)} at cost`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          {lines.length > 0 && <Card title="Items on this invoice">
            <div className="overflow-x-auto"><table className="t">
              <thead><tr><th>Code</th><th>Description</th><th className="r">Qty</th><th className="r">Unit</th><th className="r">Net</th><th className="r">VAT</th><th className="r">Cost each*</th></tr></thead>
              <tbody>{lines.map((l: any) => (
                <tr key={l.id} className={l.is_charge ? 'text-taupe' : ''}><td>{l.sku}</td><td>{l.description}{l.is_charge && ' (not stock)'}</td><td className="r">{Number(l.qty)}</td><td className="r">{gbp(l.unit_pence)}</td><td className="r">{gbp(l.net_pence)}</td><td className="r">{gbp(l.vat_pence)}</td>
                  <td className="r font-bold">{l.is_charge || !Number(l.qty) ? '' : gbp(Math.round((Number(l.net_pence) + Number(l.vat_pence)) / Number(l.qty)))}</td></tr>))}
                <tr className="font-extrabold"><td colSpan={4}>Total</td><td className="r">{gbp((i as any).net_pence ?? 0)}</td><td className="r">{gbp((i as any).vat_pence ?? 0)}</td><td className="r">{gbp(i.total_pence)}</td></tr></tbody>
            </table></div>
            <p className="mt-2 text-[12px] text-taupe">*Line price incl. VAT. You're not VAT registered, so VAT is part of what the stock costs you. Carriage is spread across all items in your blended cost.</p>
          </Card>}
          <Card title="Details"><InvoiceForm action={updateInvoice.bind(null, id)} i={i} suppliers={sup} /></Card>
        </div>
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
