import { Field } from './ui';
import { Submit } from './client';
import { pounds } from '@/lib/money';
import { today } from '@/lib/dates';

export function StreamForm({ action, s }: { action: (f: FormData) => Promise<void>; s?: any }) {
  const m = (k: string) => (s && s[k] != null ? pounds(s[k]) : '');
  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Stream date"><input type="date" name="date" defaultValue={s?.date ?? today()} required /></Field>
        <Field label="Name (optional)" className="sm:col-span-2"><input name="title" defaultValue={s?.title ?? ''} placeholder="e.g. Sunday night auction" /></Field>
        <Field label="Items sold"><input name="items_sold" inputMode="numeric" defaultValue={s?.items_sold ?? ''} /></Field>
        <Field label="Parcels"><input name="parcels" inputMode="numeric" defaultValue={s?.parcels ?? ''} /></Field>
        <Field label="Gross sales £"><input name="gross" inputMode="decimal" defaultValue={m('gross_pence')} placeholder="0.00" required /></Field>
      </div>
      <fieldset className="rounded-2xl bg-paper p-4">
        <legend className="px-1 text-sm font-bold">From the TikTok settlement (fill in when it arrives)</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="TikTok fees & commission £"><input name="fees" inputMode="decimal" defaultValue={m('fees_pence')} placeholder="0.00" /></Field>
          <Field label="Shipping / label costs £"><input name="shipping" inputMode="decimal" defaultValue={m('shipping_pence')} placeholder="0.00" /></Field>
          <Field label="Refunds £"><input name="refunds" inputMode="decimal" defaultValue={m('refunds_pence')} placeholder="0.00" /></Field>
          <Field label="Payout received £"><input name="payout" inputMode="decimal" defaultValue={m('payout_pence')} placeholder="0.00" /></Field>
          <Field label="Payout date"><input type="date" name="payout_date" defaultValue={s?.payout_date ?? ''} /></Field>
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Cost of stock sold £ (leave blank)"><input name="cogs" inputMode="decimal" defaultValue={s?.cogs_pence != null ? pounds(s.cogs_pence) : ''} placeholder="blank = items × blended cost" /></Field>
        <Field label="Notes" className="sm:col-span-2"><input name="notes" defaultValue={s?.notes ?? ''} /></Field>
      </div>
      <Submit>Save stream</Submit>
    </form>
  );
}
