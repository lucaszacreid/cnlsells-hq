import { Field } from './ui';
import { Submit } from './client';
import { pounds } from '@/lib/money';
import { today, addDays } from '@/lib/dates';

export function DealFields({ d }: { d?: any }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Date"><input type="date" name="date" defaultValue={d?.date ?? today()} required /></Field>
        <Field label="Invoice no. (blank = automatic)"><input name="invoice_no" defaultValue={d?.invoice_no ?? ''} /></Field>
        {d ? <input type="hidden" name="status" value={d.status} />
          : <Field label="Where it's at"><select name="stage" defaultValue="agreed"><option value="offered">Offered (buyer not confirmed)</option><option value="agreed">Agreed</option><option value="buyer_paid">Buyer paid</option><option value="supplier_paid">Supplier paid</option><option value="stock_in">Stock in</option><option value="delivered">Delivered</option><option value="closed">Closed</option></select></Field>}
        <Field label="What they're buying" className="sm:col-span-2"><input name="description" defaultValue={d?.description ?? ''} placeholder="e.g. 50 mixed hoodies, job lot" /></Field>
        <Field label="Units"><input name="units" inputMode="numeric" defaultValue={d?.units ?? ''} /></Field>
        <Field label="Price agreed £"><input name="total" inputMode="decimal" defaultValue={d ? pounds(d.total_pence) : ''} required /></Field>
        <Field label="Stock cost £ (optional)"><input name="cost" inputMode="decimal" defaultValue={d?.cost_pence != null ? pounds(d.cost_pence) : ''} placeholder="blank = units × blended cost" /></Field>
        <Field label="Payment due by"><input type="date" name="due_date" defaultValue={d ? d.due_date ?? '' : addDays(today(), 7)} /></Field>
        <Field label="Delivered on"><input type="date" name="delivered_date" defaultValue={d?.delivered_date ?? ''} /></Field>
        <Field label="Notes" className="sm:col-span-2"><input name="notes" defaultValue={d?.notes ?? ''} /></Field>
      </div>
    </>
  );
}

export function DealEditForm({ action, d }: { action: (f: FormData) => Promise<void>; d: any }) {
  return <form action={action} className="space-y-5"><DealFields d={d} /><Submit>Save changes</Submit></form>;
}
