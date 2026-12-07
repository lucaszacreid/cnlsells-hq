import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { deals, creditBalances, getSettings, referralAmount } from '@/lib/finance';
import { gbp, pounds } from '@/lib/money';
import { fmtDate, today } from '@/lib/dates';
import { PageHeader, Card, Field, Badge, Stat, Btn, Empty } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { Files } from '@/components/Files';
import { CustomerFields } from '@/components/CustomerFields';
import { payBadge } from '@/components/WholesaleBits';
import { updateCustomer, deleteCustomer, setReferredBy, addReferral, unlinkReferral, addCredit, payOutCredit, deleteCredit } from '../actions';

const KIND: Record<string, [string, 'good' | 'warn' | 'plain']> = { earned: ['Earned', 'good'], used: ['Used on a deal', 'plain'], paid: ['Paid out', 'warn'] };

export default async function CustomerPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string; err?: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const sql = db();
  const [c] = await sql`select c.*, r.name referrer from customers c left join customers r on r.id = c.referred_by where c.id = ${id}`;
  if (!c) notFound();
  const q = await searchParams;
  const all = await sql`select id, name, referred_by from customers where id <> ${id} order by name`;
  const referred = await sql`select c.id, c.name, c.business, c.created_at from customers c where c.referred_by = ${id} order by c.name`;
  const ledger = await sql`select rc.*, rcust.name referred_name, d.invoice_no from referral_credits rc
    left join customers rcust on rcust.id = rc.referred_customer_id left join wholesale_deals d on d.id = rc.deal_id where rc.customer_id = ${id} order by rc.date desc, rc.id desc`;
  const [myDeals, allDeals, bal, s] = await Promise.all([deals(`d.customer_id = ${id}`), deals(`d.status <> 'cancelled'`), creditBalances(), getSettings()]);
  const live = myDeals.filter(d => d.status !== 'cancelled');
  const spent = live.reduce((a, d) => a + d.net, 0), owed = live.reduce((a, d) => a + d.owed, 0), profit = live.reduce((a, d) => a + d.profit, 0);
  const credit = bal.get(id) ?? 0;
  const earnedTotal = ledger.filter((l: any) => l.kind === 'earned').reduce((a: number, l: any) => a + Number(l.amount_pence), 0);
  const refStats = referred.map((r: any) => {
    const ds = allDeals.filter(d => d.customer_id === r.id);
    return { ...r, spent: ds.reduce((a, d) => a + d.net, 0), deals: ds.length, earned: ledger.filter((l: any) => l.kind === 'earned' && l.referred_customer_id === r.id).reduce((a: number, l: any) => a + Number(l.amount_pence), 0) };
  });
  const linkable = all.filter((x: any) => x.referred_by !== id);
  return (
    <>
      <PageHeader title={c.name} sub={<>{c.business && <>{c.business} · </>}Customer since {fmtDate(String(c.created_at.toISOString?.() ?? c.created_at).slice(0, 10))} {q.saved && <Badge tone="good">Saved</Badge>}</>}
        actions={<><Btn href={`/wholesale/new?customer=${id}`}>+ New deal</Btn><ConfirmDelete action={deleteCustomer.bind(null, id)} label="Delete" message={`Delete ${c.name}? Only possible if they have no deals.`} /></>} />
      {q.err === 'deals' && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">This customer has deals, so they can't be deleted. Cancel or delete the deals first.</p>}
      {q.err === 'loop' && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">That would make a referral loop (someone referring the person who referred them).</p>}
      {q.err === 'ref' && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">Pick a customer or type a new name.</p>}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat tone="dark" label="Total spent" value={gbp(spent)} sub={`${live.length} deal${live.length === 1 ? '' : 's'} · ${gbp(profit)} profit`} />
        <Stat label="Owes you" value={gbp(owed)} tone={owed ? 'warn' : 'good'} />
        <Stat label="Credit balance" value={gbp(credit)} tone={credit > 0 ? 'good' : undefined} sub={`${gbp(earnedTotal)} earned in total`} />
        <Stat label="People referred" value={referred.length} sub={refStats.length ? `${gbp(refStats.reduce((a: number, r: any) => a + r.spent, 0))} spent by them` : 'none yet'} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <Card title="Deals">
            {myDeals.length === 0 ? <Empty>No deals yet. <Link href={`/wholesale/new?customer=${id}`} className="font-bold underline">Record one</Link>.</Empty> : (
              <div className="overflow-x-auto"><table className="t"><thead><tr><th>Date</th><th>Deal</th><th className="r">Price</th><th className="r">Owed</th><th>Payment</th></tr></thead>
                <tbody>{myDeals.map(d => <tr key={d.id}><td className="whitespace-nowrap"><Link href={`/wholesale/${d.id}`} className="font-bold hover:underline">{fmtDate(d.date)}</Link><div className="text-[12px] text-taupe">{d.invoice_no}</div></td>
                  <td>{d.description}</td><td className="r">{gbp(d.net)}</td><td className="r">{d.owed ? gbp(d.owed) : '—'}</td><td>{payBadge(d)}</td></tr>)}</tbody></table></div>)}
          </Card>
          <Card title="Referral credit">
            <p className="mb-3 text-sm text-ink2">Credit is earned when people they refer buy from you. It can be used against their own deals or paid out (paid-out credit is logged as a Referral rewards expense).</p>
            {ledger.length > 0 && <div className="mb-4 overflow-x-auto"><table className="t"><thead><tr><th>Date</th><th>Type</th><th>For</th><th className="r">Amount</th><th></th></tr></thead>
              <tbody>{ledger.map((l: any) => (
                <tr key={l.id}><td className="whitespace-nowrap">{fmtDate(l.date)}</td><td><Badge tone={KIND[l.kind][1]}>{KIND[l.kind][0]}</Badge></td>
                  <td className="text-[14px]">{l.referred_name ? <Link href={`/customers/${l.referred_customer_id}`} className="underline">Referring {l.referred_name}</Link> : null}{l.invoice_no && <> · <Link href={`/wholesale/${l.deal_id}`} className="underline">{l.invoice_no}</Link></>}{!l.referred_name && !l.invoice_no && l.note}</td>
                  <td className={`r font-bold ${l.kind === 'earned' ? 'text-good' : ''}`}>{l.kind === 'earned' ? '+' : '−'}{gbp(Number(l.amount_pence))}</td>
                  <td><ConfirmDelete label="×" message="Remove this credit entry?" action={deleteCredit.bind(null, l.id)} /></td></tr>))}
                <tr className="font-extrabold"><td colSpan={3}>Balance</td><td className="r">{gbp(credit)}</td><td></td></tr></tbody></table></div>}
            <div className="grid gap-4 lg:grid-cols-2">
              <form action={addCredit.bind(null, id)} className="space-y-3 rounded-xl bg-paper p-4">
                <div className="font-bold">Add credit manually</div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Amount £"><input name="amount" inputMode="decimal" required /></Field>
                  <Field label="Date"><input type="date" name="date" defaultValue={today()} /></Field>
                </div>
                <Field label="For referring"><select name="referred_customer_id"><option value="">—</option>{referred.map((r: any) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
                <Field label="Note"><input name="note" placeholder="e.g. goodwill" /></Field>
                <input type="hidden" name="kind" value="earned" />
                <Submit variant="light">Add credit</Submit>
              </form>
              <form action={payOutCredit.bind(null, id)} className="space-y-3 rounded-xl bg-paper p-4">
                <div className="font-bold">Pay credit out</div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Amount £"><input name="amount" inputMode="decimal" defaultValue={credit > 0 ? pounds(credit) : ''} required /></Field>
                  <Field label="Date"><input type="date" name="date" defaultValue={today()} /></Field>
                </div>
                <Field label="Paid by"><select name="method"><option>Bank</option><option>Cash</option></select></Field>
                <Submit variant="light">Record payout</Submit>
              </form>
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Referrals">
            <form action={setReferredBy.bind(null, id)} className="flex flex-wrap items-end gap-3">
              <Field label="Referred by" className="min-w-48 flex-1"><select name="referred_by" defaultValue={c.referred_by ?? ''}><option value="">Nobody</option>{all.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
              <Submit variant="light">Save</Submit>
            </form>
            {c.referrer && <p className="mt-2 text-sm"><Link href={`/customers/${c.referred_by}`} className="font-bold underline">{c.referrer}</Link> referred {c.name}.</p>}
            <h3 className="mb-2 mt-6 font-extrabold">People {c.name} referred</h3>
            {refStats.length === 0 ? <p className="text-sm text-taupe">Nobody yet.</p> : (
              <ul className="divide-y divide-line rounded-xl border border-line">{refStats.map((r: any) => (
                <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
                  <div><Link href={`/customers/${r.id}`} className="font-bold underline-offset-2 hover:underline">{r.name}</Link><div className="text-[12px] text-taupe">{r.deals} deals · {gbp(r.spent)} spent · {gbp(r.earned)} credit earned</div></div>
                  <ConfirmDelete label="Unlink" message={`Remove the referral link to ${r.name}?`} action={unlinkReferral.bind(null, id, r.id)} />
                </li>))}</ul>)}
            <form action={addReferral.bind(null, id)} className="mt-4 space-y-3 rounded-xl bg-paper p-4">
              <div className="font-bold">Add someone they referred</div>
              <Field label="Existing customer"><select name="referred_id"><option value="">Choose…</option>{linkable.map((x: any) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="…or new name"><input name="new_name" /></Field>
                <Field label="Their phone"><input name="new_phone" type="tel" /></Field>
              </div>
              <Field label={`Credit to give ${c.name} now £ (optional)`}><input name="credit" inputMode="decimal" placeholder={`usually given on their first deal (${s.referral_mode === 'percent' ? Number(s.referral_value) + '%' : gbp(referralAmount(s, 0))})`} /></Field>
              <Submit variant="light">Link referral</Submit>
            </form>
          </Card>
          <Card title="Profile">
            <form action={updateCustomer.bind(null, id)} className="space-y-4"><CustomerFields c={c} /><Submit>Save profile</Submit></form>
          </Card>
          <Card title="Documents"><Files entity="customer" id={id} /></Card>
        </div>
      </div>
    </>
  );
}
