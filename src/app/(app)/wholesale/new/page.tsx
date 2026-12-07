import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings, creditBalances, invoices } from '@/lib/finance';
import { fmtDate } from '@/lib/dates';
import { gbp } from '@/lib/money';
import { PageHeader, Card, Field } from '@/components/ui';
import { Submit } from '@/components/client';
import { DealFields } from '@/components/DealForm';
import { createDeal } from '../actions';

export default async function NewDeal({ searchParams }: { searchParams: Promise<{ customer?: string; err?: string }> }) {
  await requireUser('owner');
  const q = await searchParams;
  const customers = await db()`select c.id, c.name, c.business, r.name referrer from customers c left join customers r on r.id = c.referred_by order by c.name`;
  const [s, bal, inv] = await Promise.all([getSettings(), creditBalances(), invoices()]);
  const incoming = inv.filter(i => i.status !== 'received' && i.remaining > 0);
  const q2 = q as { type?: string };
  const pre = Number(q.customer) || 0;
  const pc = customers.find((c: any) => c.id === pre);
  const rule = s.referral_mode === 'percent' ? `${Number(s.referral_value)}% of the deal` : gbp(Number(s.referral_value) * 100);
  return (
    <>
      <PageHeader title="New wholesale deal" sub="Record a sale of stock outside the auctions. Payments, delivery and referral credit are all tracked from here." />
      {q.err && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">Pick a customer or type a new customer's name.</p>}
      <form action={createDeal} className="space-y-6">
        <Card title="Who's buying">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Existing customer"><select name="customer_id" defaultValue={pre || ''}><option value="">Choose…</option>{customers.map((c: any) => (
              <option key={c.id} value={c.id}>{c.name}{c.business ? ` (${c.business})` : ''}{(bal.get(c.id) ?? 0) > 0 ? ` · ${gbp(bal.get(c.id)!)} credit` : ''}{c.referrer ? ` · referred by ${c.referrer}` : ''}</option>))}</select></Field>
            <div className="rounded-xl bg-paper p-3">
              <div className="mb-2 text-sm font-bold">…or a new customer</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name"><input name="new_customer" placeholder="Leave blank if chosen on the left" /></Field>
                <Field label="Phone"><input name="new_phone" /></Field>
                <Field label="Referred by" className="sm:col-span-2"><select name="new_referred_by"><option value="">Nobody</option>{customers.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
              </div>
              <p className="mt-2 text-[12px] text-taupe">Add their full details later on their profile, or <Link href="/customers?new=1" className="underline">create a full profile first</Link>.</p>
            </div>
          </div>
        </Card>
        <Card title="What kind of deal">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-line p-4 has-[:checked]:border-ink has-[:checked]:bg-paper"><input type="radio" name="deal_type" value="stock" defaultChecked={q2.type !== 'broker'} className="mt-1 h-5 w-5" />
              <span><b>Selling our stock</b><span className="block text-[13px] text-ink2">Stock we have in. Its cost uses your blended average unless you link batches.</span></span></label>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border-2 border-line p-4 has-[:checked]:border-ink has-[:checked]:bg-paper"><input type="radio" name="deal_type" value="broker" defaultChecked={q2.type === 'broker'} className="mt-1 h-5 w-5" />
              <span><b>Brokering a pre-order</b><span className="block text-[13px] text-ink2">Selling on stock we've ordered but not received, at a margin that helps pay for the rest of the order.</span></span></label>
          </div>
          <div className="mt-4 grid gap-3 rounded-xl bg-paper p-4 sm:grid-cols-[minmax(0,1fr)_140px]">
            <Field label="If brokering: which pre-order"><select name="broker_invoice_id"><option value="">Choose a pre-order…</option>{incoming.map(i => <option key={i.id} value={i.id}>{i.supplier} {i.invoice_no} · {i.remaining} units left · {gbp(Math.round(i.cpu))} each · due {fmtDate(i.expected_date)}</option>)}</select></Field>
            <Field label="Units sold on"><input name="broker_units" inputMode="numeric" /></Field>
            {incoming.length === 0 && <p className="text-[13px] text-taupe sm:col-span-2">No pre-orders with units left. Add the pre-order in Stock first.</p>}
          </div>
        </Card>
        <Card title="The deal"><DealFields /></Card>
        <Card title="Money & credit">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Paid today £ (optional)"><input name="paid_now" inputMode="decimal" placeholder="0.00" /></Field>
            <Field label="Paid by"><select name="paid_method"><option>Bank</option><option>Cash</option><option>Card</option></select></Field>
            <Field label="Use their referral credit £"><input name="use_credit" inputMode="decimal" placeholder={pc && (bal.get(pc.id) ?? 0) > 0 ? `up to ${gbp(bal.get(pc.id)!)}` : '0.00'} /></Field>
          </div>
          <div className="mt-4 rounded-xl border-2 border-line p-4">
            <label className="flex items-start gap-3"><input type="checkbox" name="give_referral" defaultChecked className="mt-1 h-5 w-5" />
              <span><b>Give referral credit to whoever referred this customer</b>
                <span className="block text-[13px] text-ink2">Default is {rule}{s.referral_first_only ? ', on their first deal' : ''} (change in Settings). Nothing happens if nobody referred them.</span></span></label>
            <Field label="Referral credit £ (blank = default)" className="mt-3 max-w-xs"><input name="referral_amount" inputMode="decimal" /></Field>
          </div>
        </Card>
        <Submit className="w-full sm:w-auto">Save deal</Submit>
      </form>
    </>
  );
}
