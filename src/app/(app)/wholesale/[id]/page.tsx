import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { deals, invoices, creditBalances, getSettings, referralAmount } from '@/lib/finance';
import { gbp, pounds } from '@/lib/money';
import { fmtDate, today } from '@/lib/dates';
import { PageHeader, Card, Field, Badge, Stat, Btn } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { Files } from '@/components/Files';
import { DealEditForm } from '@/components/DealForm';
import { payBadge } from '@/components/WholesaleBits';
import { setDealType, updateDeal, deleteDeal, setDealStatus, addDealPayment, deleteDealPayment, addDealStock, removeDealStock, applyCredit, rewardReferrer } from '../actions';

export default async function DealPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const [d] = await deals(`d.id = ${id}`);
  if (!d) notFound();
  const { saved } = await searchParams;
  const sql = db();
  const [cust] = await sql`select c.*, r.name referrer_name from customers c left join customers r on r.id = c.referred_by where c.id = ${d.customer_id}`;
  const pays = await sql`select * from deal_payments where deal_id = ${id} order by date`;
  const stock = await sql`select ds.id, ds.units, si.supplier, si.invoice_no, si.description, si.total_pence::numeric / nullif(si.units,0) cpu from deal_stock ds join stock_invoices si on si.id = ds.invoice_id where ds.deal_id = ${id}`;
  const credits = await sql`select rc.*, c.name from referral_credits rc join customers c on c.id = rc.customer_id where rc.deal_id = ${id} order by rc.id`;
  const inv = (await invoices()).filter(i => i.remaining > 0 && (i.status === 'received' || (d as any).deal_type === 'broker'));
  const [bal, s] = await Promise.all([creditBalances(), getSettings()]);
  const myCredit = bal.get(d.customer_id) ?? 0;
  const earned = credits.filter((c: any) => c.kind === 'earned');
  return (
    <>
      <PageHeader title={`${d.invoice_no || 'Deal'} · ${d.customer}`} sub={<>{(d as any).deal_type === 'broker' && <Badge tone="dark">Brokered pre-order</Badge>} {fmtDate(d.date)} · {d.description} {saved && <Badge tone="good">Saved</Badge>}</>}
        actions={<><Btn href={`/wholesale/${id}/invoice`} variant="light">Invoice</Btn>
          {d.status === 'agreed' && <form action={setDealStatus.bind(null, id, 'delivered')}><Submit variant="light">Mark delivered</Submit></form>}
          <ConfirmDelete action={deleteDeal.bind(null, id)} label="Delete deal" message="Delete this deal, its payments and any referral credit it created?" /></>} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat tone="dark" label="Price" value={gbp(d.net)} sub={d.credit_used_pence ? `${gbp(d.total_pence)} less ${gbp(d.credit_used_pence)} credit` : `${d.units || 0} units`} />
        <Stat label="Paid" value={gbp(d.paid)} sub={payBadge(d)} />
        <Stat label="Still owed" value={gbp(d.owed)} tone={d.owed ? (d.due_date && d.due_date < today() ? 'bad' : 'warn') : 'good'} sub={d.owed ? `due ${fmtDate(d.due_date)}` : 'settled'} />
        <Stat label="Profit" value={d.cost == null ? '—' : gbp(d.profit)} sub={d.cost == null ? <span className="text-red">add stock cost</span> : `stock cost ${gbp(d.cost)}`} tone={d.cost != null && d.profit < 0 ? 'bad' : undefined} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <Card title="Deal details"><DealEditForm action={updateDeal.bind(null, id)} d={d} /></Card>
          <Card title={(d as any).deal_type === 'broker' ? 'Pre-order stock brokered' : 'Stock it came from'} actions={<form action={setDealType.bind(null, id, (d as any).deal_type === 'broker' ? 'stock' : 'broker')}><button className="text-[13px] font-bold underline">{(d as any).deal_type === 'broker' ? 'Not brokered' : 'Mark as brokered'}</button></form>}>
            <p className="mb-3 text-sm text-ink2">Link the batches you sold from. Their units come off your stock and their cost becomes this deal's stock cost{d.cost_pence != null && ' (the stock cost typed in the details overrides this)'}.</p>
            {stock.length > 0 && <ul className="mb-4 divide-y divide-line rounded-xl border border-line">{stock.map((a: any) => (
              <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><span><b>{a.units} units</b> · {a.supplier} {a.invoice_no} <span className="text-taupe">{a.description}</span></span>
                <span className="flex items-center gap-2 num">{gbp(Math.round(a.units * Number(a.cpu || 0)))}<ConfirmDelete label="×" message="Remove this link?" action={removeDealStock.bind(null, a.id)} /></span></li>))}</ul>}
            {inv.length ? <form action={addDealStock.bind(null, id)} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_100px_auto] sm:items-end">
              <Field label="Batch"><select name="invoice_id">{inv.map(i => <option key={i.id} value={i.id}>{i.supplier} {i.invoice_no} · {i.remaining} left @ {gbp(Math.round(i.cpu))}</option>)}</select></Field>
              <Field label="Units"><input name="units" inputMode="numeric" required /></Field>
              <Submit variant="light">Add</Submit></form> : <p className="text-sm text-taupe">No received stock with units left.</p>}
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Customer">
            <Link href={`/customers/${cust.id}`} className="text-lg font-extrabold underline-offset-2 hover:underline">{cust.name}</Link>
            {cust.business && <div className="text-sm text-ink2">{cust.business}</div>}
            <div className="mt-2 space-y-0.5 text-sm">{cust.phone && <div>{cust.phone}</div>}{cust.email && <div>{cust.email}</div>}{cust.address && <div className="text-ink2">{cust.address}</div>}</div>
            <div className="mt-3 text-sm">Referred by: {cust.referrer_name ? <Link href={`/customers/${cust.referred_by}`} className="font-bold underline">{cust.referrer_name}</Link> : 'nobody'}</div>
          </Card>
          <Card title="Payments">
            {pays.length > 0 && <ul className="mb-4 divide-y divide-line rounded-xl border border-line">{pays.map((p: any) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><span>{fmtDate(p.date)} · {p.method} <span className="text-taupe">{p.note}</span></span>
                <span className="flex items-center gap-2 font-bold num">{gbp(p.amount_pence)}<ConfirmDelete label="×" message="Remove this payment?" action={deleteDealPayment.bind(null, p.id)} /></span></li>))}</ul>}
            {d.owed > 0 ? <form action={addDealPayment.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Amount £"><input name="amount" inputMode="decimal" defaultValue={pounds(d.owed)} required /></Field>
              <Field label="Date"><input type="date" name="date" defaultValue={today()} /></Field>
              <Field label="Method"><select name="method"><option>Bank</option><option>Cash</option><option>Card</option><option>Other</option></select></Field>
              <Field label="Note"><input name="note" /></Field>
              <Submit className="sm:col-span-2">Record payment</Submit></form> : d.status !== 'cancelled' && <p className="text-sm font-semibold text-good">Fully paid.</p>}
          </Card>
          <Card title="Referral credit">
            {credits.length > 0 && <ul className="mb-3 space-y-1 text-sm">{credits.map((c: any) => (
              <li key={c.id}>{c.kind === 'earned' ? <><b>{c.name}</b> earned <b>{gbp(c.amount_pence)}</b> for referring {d.customer}</> : <><b>{c.name}</b> used <b>{gbp(c.amount_pence)}</b> credit on this deal</>}</li>))}</ul>}
            {myCredit > 0 && d.owed > 0 && <form action={applyCredit.bind(null, id)} className="mb-3 flex flex-wrap items-end gap-3">
              <Field label={`Use ${d.customer}'s credit (${gbp(myCredit)} available) £`} className="min-w-48 flex-1"><input name="amount" inputMode="decimal" defaultValue={pounds(Math.min(myCredit, d.owed))} /></Field>
              <Submit variant="light">Apply credit</Submit></form>}
            {cust.referred_by && earned.length === 0 && <form action={rewardReferrer.bind(null, id)} className="flex flex-wrap items-end gap-3">
              <Field label={`Give ${cust.referrer_name} referral credit £`} className="min-w-48 flex-1"><input name="amount" inputMode="decimal" defaultValue={pounds(referralAmount(s, d.net))} /></Field>
              <Submit variant="light">Give credit</Submit></form>}
            {!cust.referred_by && credits.length === 0 && myCredit <= 0 && <p className="text-sm text-taupe">No referral involved. Link who referred {d.customer} on their profile.</p>}
          </Card>
          <Card title="Documents"><Files entity="deal" id={id} /></Card>
        </div>
      </div>
    </>
  );
}
