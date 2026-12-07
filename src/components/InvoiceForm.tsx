import { Field } from './ui';
import { Submit } from './client';
import { pounds } from '@/lib/money';
import { today } from '@/lib/dates';

export function InvoiceForm({ action, i, suppliers, isNew }: { action: (f: FormData) => Promise<void>; i?: any; suppliers: string[]; isNew?: boolean }) {
  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Supplier"><input name="supplier" list="suppliers" defaultValue={i?.supplier ?? ''} required /><datalist id="suppliers">{suppliers.map(s => <option key={s} value={s} />)}</datalist></Field>
        <Field label="Invoice / order number"><input name="invoice_no" defaultValue={i?.invoice_no ?? ''} /></Field>
        <Field label="What is it?" className="sm:col-span-2"><input name="description" defaultValue={i?.description ?? ''} placeholder="e.g. 200 mixed hoodies, pre-order for January" /></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Units"><input name="units" inputMode="numeric" defaultValue={i?.units ?? ''} required /></Field>
        <Field label="Invoice total £"><input name="total" inputMode="decimal" defaultValue={i ? pounds(i.total_pence) : ''} required /></Field>
        {isNew && <Field label="Paid so far £ (deposit)"><input name="paid_now" inputMode="decimal" placeholder="0.00" /></Field>}
        <Field label="Status"><select name="status" defaultValue={i?.status ?? 'preorder'}>
          <option value="preorder">Pre-ordered</option><option value="in_transit">On its way</option><option value="received">Received (in stock)</option></select></Field>
        <Field label="Ordered"><input type="date" name="order_date" defaultValue={i?.order_date ?? today()} /></Field>
        <Field label="Expected arrival"><input type="date" name="expected_date" defaultValue={i?.expected_date ?? ''} /></Field>
        <Field label="Payment due"><input type="date" name="due_date" defaultValue={i?.due_date ?? ''} /></Field>
        <Field label="Received on"><input type="date" name="received_date" defaultValue={i?.received_date ?? ''} /></Field>
      </div>
      <Field label="Notes"><textarea name="notes" defaultValue={i?.notes ?? ''} /></Field>
      <Submit>{isNew ? 'Save invoice' : 'Save changes'}</Submit>
    </form>
  );
}
