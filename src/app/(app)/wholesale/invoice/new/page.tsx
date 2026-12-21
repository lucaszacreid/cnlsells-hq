import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/finance';
import { today, addDays } from '@/lib/dates';
import { PageHeader, Card, Field } from '@/components/ui';
import { Submit } from '@/components/client';
import { InvoiceLines } from '@/components/InvoiceLines';
import { createInvoice } from '../../actions';

export default async function NewInvoice({ searchParams }: { searchParams: Promise<{ customer?: string; err?: string }> }) {
  await requireUser('owner');
  const q = await searchParams;
  const sql = db();
  const customers = await sql`select id, name, business from customers order by name`;
  const suppliers = (await sql`select name from suppliers order by name`).map((r: any) => r.name as string);
  const s: any = await getSettings();
  const t = today();
  return (
    <>
      <PageHeader title="New invoice" sub={<>Fill this in and it makes a proper {s.legal_name} invoice, with your Conditions of Sale on page 2 and a link the customer can open. It's also saved as a wholesale deal so payments and profit are tracked.</>} />
      {q.err && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">{q.err === 'lines' ? 'Add at least one line with an item and a quantity.' : 'Pick a customer or fill in a new one.'}</p>}
      <form action={createInvoice} className="space-y-6">
        <Card title="Bill to">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Existing customer" className="sm:col-span-2"><select name="customer_id" defaultValue={Number(q.customer) || ''}><option value="">New customer (fill in below)</option>{customers.map((c: any) => <option key={c.id} value={c.id}>{c.business ? `${c.business} (${c.name})` : c.name}</option>)}</select></Field>
            <Field label="Contact name"><input name="new_name" placeholder="e.g. Elliot Smith" /></Field>
            <Field label="Business name"><input name="new_business" placeholder="e.g. Smith Clothing Ltd" /></Field>
            <Field label="Address" className="sm:col-span-2"><textarea name="new_address" rows={2} /></Field>
            <Field label="Email"><input type="email" name="new_email" /></Field>
            <Field label="Phone"><input name="new_phone" /></Field>
          </div>
          <p className="mt-2 text-[13px] text-taupe">For an existing customer leave these blank. You can update their details on their customer page.</p>
        </Card>
        <Card title="Invoice details">
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Invoice date"><input type="date" name="date" defaultValue={t} /></Field>
            <Field label="Payment due (pre-order: balance due)"><input type="date" name="due_date" defaultValue={addDays(t, Number(s.invoice_terms_days) || 14)} /></Field>
            <Field label="Invoice number (blank = automatic)"><input name="invoice_no" placeholder="BB-…" /></Field>
            <Field label="Type"><select name="deal_type"><option value="stock">From our stock</option><option value="broker">Brokered (bought in for them)</option></select></Field>
            <Field label="Supplier (private, not on the invoice)" className="sm:col-span-2"><input name="supplier" list="sup" placeholder="e.g. J & N Herz Ltd" /><datalist id="sup">{suppliers.map(n => <option key={n} value={n} />)}</datalist></Field>
            <Field label="Private notes" className="sm:col-span-2"><input name="notes" /></Field>
          </div>
        </Card>
        <Card title="What they're buying"><InvoiceLines /></Card>
        <Card title="Pre-order deposit (optional)">
          <p className="mb-4 text-[14px] text-ink2">For stock you're ordering in for them. The invoice then shows a <b>deposit owed now</b> and the <b>balance owed by</b> the payment due date above. Leave blank for a normal invoice.</p>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Deposit %"><input name="deposit_pct" inputMode="decimal" placeholder="e.g. 25" /></Field>
            <Field label="or deposit £"><input name="deposit_amount" inputMode="decimal" placeholder="e.g. 500" /></Field>
            <Field label="Deposit due"><input type="date" name="deposit_due" defaultValue={t} /></Field>
            <Field label="Stock expected (estimate)"><input type="date" name="expected_date" /></Field>
          </div>
          <p className="mt-3 text-[13px] text-taupe">Keep the deposit in line with what you're committing to your supplier for their order. A deposit that's much bigger than your real exposure is harder to keep if they back out (see the Conditions of Sale, section 5).</p>
        </Card>
        <div className="flex justify-end"><Submit>Create invoice</Submit></div>
      </form>
    </>
  );
}
