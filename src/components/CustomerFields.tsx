import { Field } from './ui';

export function CustomerFields({ c }: { c?: any }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name"><input name="name" defaultValue={c?.name ?? ''} required /></Field>
      <Field label="Business (optional)"><input name="business" defaultValue={c?.business ?? ''} /></Field>
      <Field label="Phone"><input name="phone" type="tel" defaultValue={c?.phone ?? ''} /></Field>
      <Field label="Email"><input name="email" type="email" defaultValue={c?.email ?? ''} /></Field>
      <Field label="Address" className="sm:col-span-2"><textarea name="address" defaultValue={c?.address ?? ''} rows={2} /></Field>
      <Field label="Notes" className="sm:col-span-2"><input name="notes" defaultValue={c?.notes ?? ''} placeholder="e.g. buys hoodies, pays cash on collection" /></Field>
    </div>
  );
}
