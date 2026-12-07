import { Field } from './ui';
import { Submit } from './client';
import { pounds } from '@/lib/money';
import { today } from '@/lib/dates';
import { EXPENSE_CATEGORIES } from '@/lib/categories';

export function ExpenseForm({ action, e, withFile, suppliers = [] }: { action: (f: FormData) => Promise<void>; e?: any; withFile?: boolean; suppliers?: string[] }) {
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Date"><input type="date" name="date" defaultValue={e?.date ?? today()} required /></Field>
      <Field label="Amount £ (total paid)"><input name="amount" inputMode="decimal" defaultValue={e ? pounds(e.amount_pence) : ''} required /></Field>
      <Field label="Category"><select name="category" defaultValue={e?.category ?? 'Packaging & postage supplies'}>{EXPENSE_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field>
      <Field label="Paid to"><input name="supplier" list="exp-sup" defaultValue={e?.supplier ?? ''} /><datalist id="exp-sup">{suppliers.map(s => <option key={s} value={s} />)}</datalist></Field>
      <Field label="What for" className="sm:col-span-2"><input name="description" defaultValue={e?.description ?? ''} /></Field>
      <Field label="VAT on receipt £ (if shown)"><input name="vat" inputMode="decimal" defaultValue={e?.vat_pence ? pounds(e.vat_pence) : ''} placeholder="0.00" /></Field>
      <Field label="Paid by"><select name="method" defaultValue={e?.method ?? 'Card'}><option>Card</option><option>Bank</option><option>Cash</option><option>Personal card (reclaim)</option></select></Field>
      {withFile && <Field label="Receipt (photo or PDF)" className="sm:col-span-2"><input type="file" name="receipt" accept="image/*,application/pdf" multiple className="block w-full rounded-xl border-2 border-dashed border-taupe-l p-3 text-sm" /></Field>}
      <div className="flex items-end"><Submit className="w-full">{e ? 'Save changes' : 'Add expense'}</Submit></div>
    </form>
  );
}
