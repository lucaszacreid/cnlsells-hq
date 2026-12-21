import { schedule, nowDueLine } from '@/lib/deposit';
import { SITE } from '@/lib/brand';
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
import { setDealType, updateDeal, deleteDeal, setDealStatus, addDealPayment, deleteDealPayment, addDealStock, removeDealStock, applyCredit, rewardReferrer,
  setStage, addDealNote, deleteDealEvent, saveSourcing, addDealCost, markCostPaid, deleteDealCost, shareTracker, addDealLine, deleteDealLine , setDeposit } from '../actions';
import { STAGES, stageIndex, stageLabel, nextStage } from '@/lib/dealStages';
import { CopyLink } from '@/components/client';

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
  const costs = await sql`select * from deal_costs where deal_id = ${id} order by id`;
  const lines = await sql`select * from deal_lines where deal_id = ${id} order by id`;
  const events = await sql`select * from deal_events where deal_id = ${id} order by at desc, id desc`;
  const suppliers = (await sql`select name from suppliers order by name`).map((r: any) => r.name as string);
  const dd: any = d;
  const stage: string = dd.stage || 'agreed', si = stageIndex(stage), nx = nextStage(stage);
  const dates: Record<string, string> = dd.stage_dates || {};
  const costTotal = costs.reduce((a: number, c: any) => a + Number(c.amount_pence), 0);
  const costPaid = costs.filter((c: any) => c.paid_date).reduce((a: number, c: any) => a + Number(c.amount_pence), 0);
  const supCost = costs.filter((c: any) => c.kind === 'supplier').reduce((a: number, c: any) => a + Number(c.amount_pence), 0);
  const otherCost = costTotal - supCost;
  const units = Number(d.units) || 0;
  const sellCpu = units ? d.net / units : 0, supCpu = dd.supplier_cpu_pence != null ? Number(dd.supplier_cpu_pence) : units && supCost ? supCost / units : null;
  const profit = d.cost == null ? null : d.net - d.cost;
  const cashHeld = d.paid - costPaid;
  const trackUrl = dd.track_token ? `${SITE}/track/${dd.track_token}` : null;
  return (
    <>
      <PageHeader title={`${d.invoice_no || 'Deal'} · ${d.customer}`} sub={<>{(d as any).deal_type === 'broker' && <Badge tone="dark">Brokered pre-order</Badge>} {fmtDate(d.date)} · {d.description} {saved && <Badge tone="good">Saved</Badge>}</>}
        actions={<><Btn href={`/wholesale/${id}/invoice`} variant="light">Invoice</Btn>
          <ConfirmDelete action={deleteDeal.bind(null, id)} label="Delete deal" message="Delete this deal, its payments and any referral credit it created?" /></>} />
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat tone="dark" label="Price" value={gbp(d.net)} sub={d.credit_used_pence ? `${gbp(d.total_pence)} less ${gbp(d.credit_used_pence)} credit` : `${d.units || 0} units`} />
        <Stat label="Paid" value={gbp(d.paid)} sub={payBadge(d)} />
        <Stat label="Still owed" value={gbp(d.owed)} tone={d.owed ? (d.due_date && d.due_date < today() ? 'bad' : 'warn') : 'good'} sub={d.owed ? `due ${fmtDate(d.due_date)}` : 'settled'} />
        <Stat label="Profit" value={d.cost == null ? '—' : gbp(d.profit)} sub={d.cost == null ? <span className="text-red">add stock cost</span> : `stock cost ${gbp(d.cost)}`} tone={d.cost != null && d.profit < 0 ? 'bad' : undefined} />
      </div>
      <Card className="mb-6" title="Deal tracker" actions={<span className="flex items-center gap-2">{trackUrl ? <CopyLink url={trackUrl} label="Copy buyer link" /> : <form action={shareTracker.bind(null, id)}><button className="rounded-lg border border-line px-3 py-1.5 text-[13px] font-bold">Create buyer link</button></form>}<Btn href={`/wholesale/${id}/statement`} variant="light">Deal statement</Btn></span>}>
        {stage === 'cancelled' ? <p className="font-bold text-red">Cancelled{dates.cancelled && ` on ${fmtDate(dates.cancelled)}`}.</p> : <>
          <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">{STAGES.map((st, i) => (
            <li key={st.key} className={`rounded-xl border p-3 ${i < si ? 'border-good/40 bg-good/10' : i === si ? 'border-ink bg-ink text-white' : 'border-line bg-paper text-taupe'}`}>
              <div className="text-[12px] font-bold">{i + 1}. {st.label}</div>
              <div className="mt-0.5 text-[12px]">{dates[st.key] ? fmtDate(dates[st.key]) : i === stageIndex('stock_in') && dd.expected_date && i > si ? `due ${fmtDate(dd.expected_date)}` : '—'}</div>
            </li>))}</ol>
          {nx && <form action={setStage.bind(null, id)} className="mt-4 grid gap-3 sm:grid-cols-[1fr_160px_1.5fr_auto] sm:items-end">
            <Field label="Move to"><select name="stage" defaultValue={nx.key}>{STAGES.slice(si + 1).map(st => <option key={st.key} value={st.key}>{st.label}</option>)}<option value="cancelled">Cancelled</option></select></Field>
            <Field label="Date"><input type="date" name="date" defaultValue={today()} /></Field>
            <Field label="Update for the buyer (optional)"><input name="note" placeholder={nx.key === 'supplier_paid' ? 'e.g. Ordered, due Thursday' : 'e.g. Arrived, ready to collect'} /></Field>
            <Submit>Update</Submit>
            <label className="flex items-center gap-2 text-[13px] text-taupe sm:col-span-4"><input type="checkbox" name="private" className="h-4 w-4" /> Keep this note private (buyer won't see it)</label>
          </form>}
          {!nx && <p className="mt-3 text-sm font-semibold text-good">Deal complete.</p>}
        </>}
      </Card>

      <div className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Sourcing & costs">
          <form action={saveSourcing.bind(null, id)} className="grid gap-3 sm:grid-cols-5 sm:items-end">
            <Field label="Supplier" className="sm:col-span-2"><input name="supplier" list="suppliers" defaultValue={dd.supplier || ''} placeholder="e.g. J & N Herz Ltd" /><datalist id="suppliers">{suppliers.map(n => <option key={n} value={n} />)}</datalist></Field>
            <Field label="Units"><input name="units" inputMode="numeric" defaultValue={units || ''} /></Field>
            <Field label="Supplier £ / unit"><input name="supplier_cpu" inputMode="decimal" defaultValue={dd.supplier_cpu_pence != null ? pounds(dd.supplier_cpu_pence) : ''} /></Field>
            <Field label="Buyer £ / unit"><input name="sell_cpu" inputMode="decimal" defaultValue={units ? pounds(Math.round(Number(d.total_pence) / units)) : ''} /></Field>
            <Field label="Stock expected" className="sm:col-span-2"><input type="date" name="expected_date" defaultValue={dd.expected_date ?? ''} /></Field>
            <div className="sm:col-span-3 flex items-end"><Submit variant="light">Save</Submit></div>
          </form>
          {supCpu != null && units > 0 && <p className="mt-3 text-[14px]">Bump: <b>{gbp(Math.round(sellCpu - supCpu))}</b> a unit on {gbp(Math.round(supCpu))} ({supCpu ? Math.round(((sellCpu - supCpu) / supCpu) * 100) : 0}% markup) · {units} units</p>}
          <div className="mt-4 border-t border-line pt-4">
            {costs.length > 0 && <ul className="mb-3 divide-y divide-line rounded-xl border border-line">{costs.map((c: any) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                <span><Badge tone={c.kind === 'supplier' ? 'dark' : 'plain'}>{c.kind === 'supplier' ? 'Supplier' : c.kind === 'carriage' ? 'Delivery' : 'Other'}</Badge> {c.description}</span>
                <span className="flex items-center gap-2"><b className="num">{gbp(c.amount_pence)}</b>{c.paid_date ? <span className="text-[12px] text-good">paid {fmtDate(c.paid_date)}</span> : <form action={markCostPaid.bind(null, c.id, id)}><button className="text-[12px] font-bold underline">Mark paid</button></form>}<ConfirmDelete label="×" message="Remove this cost?" action={deleteDealCost.bind(null, c.id, id)} /></span></li>))}</ul>}
            <form action={addDealCost.bind(null, id)} className="grid gap-3 sm:grid-cols-6 sm:items-end">
              <Field label="Cost" className="sm:col-span-2"><select name="kind"><option value="supplier">Supplier</option><option value="carriage">Delivery</option><option value="other">Other</option></select></Field>
              <Field label="What" className="sm:col-span-4"><input name="description" placeholder="e.g. Pallet delivery" /></Field>
              <Field label="£" className="sm:col-span-2"><input name="amount" inputMode="decimal" required /></Field>
              <Field label="Paid on (blank = not yet)" className="sm:col-span-3"><input type="date" name="paid_date" /></Field>
              <Submit variant="light">Add</Submit>
            </form>
          </div>
        </Card>
        <Card title="Profit breakdown">
          <table className="t w-full"><tbody>
            <tr><td>Buyer pays</td><td className="r num">{gbp(d.net)}</td></tr>
            <tr><td className="text-ink2">Supplier</td><td className="r num text-ink2">−{gbp(supCost || (d.cost ?? 0))}</td></tr>
            {otherCost > 0 && <tr><td className="text-ink2">Delivery & other</td><td className="r num text-ink2">−{gbp(otherCost)}</td></tr>}
            <tr className="font-extrabold"><td>Profit</td><td className={`r num ${profit != null && profit < 0 ? 'text-red' : ''}`}>{profit == null ? '—' : gbp(profit)}</td></tr>
            {profit != null && d.net > 0 && <tr><td className="text-taupe">Margin · per unit</td><td className="r text-taupe">{Math.round((profit / d.net) * 100)}% · {units ? gbp(Math.round(profit / units)) : '—'}</td></tr>}
          </tbody></table>
          <div className="mt-4 rounded-xl bg-paper p-3 text-[14px]">
            <div>Received from buyer: <b>{gbp(d.paid)}</b>{d.owed > 0 && <span className="text-red"> · {gbp(d.owed)} still to come</span>}</div>
            <div>Paid to supplier & costs: <b>{gbp(costPaid)}</b>{costTotal - costPaid > 0 && <span className="text-red"> · {gbp(costTotal - costPaid)} still to pay</span>}</div>
            <div className="mt-1 font-bold">{cashHeld >= 0 ? `Holding ${gbp(cashHeld)} of the buyer's money` : `You're ${gbp(-cashHeld)} out of pocket on this deal`}</div>
          </div>
        </Card>
      </div>

      <Card className="mb-6" title="Updates">
        <form action={addDealNote.bind(null, id)} className="mb-3 flex flex-wrap items-end gap-3">
          <Field label="Add an update" className="min-w-64 flex-1"><input name="note" placeholder="e.g. Supplier says Tuesday delivery" /></Field>
          <label className="flex items-center gap-2 pb-3 text-[13px] text-taupe"><input type="checkbox" name="private" className="h-4 w-4" /> Private</label>
          <Submit variant="light">Add</Submit>
        </form>
        {events.length ? <ul className="divide-y divide-line">{events.map((e: any) => (
          <li key={e.id} className="flex items-start justify-between gap-3 py-2 text-sm"><span><span className="text-taupe">{new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })}</span>{e.stage && <> · <b>{stageLabel(e.stage)}</b></>}{e.note && <> · {e.note}</>} {!e.public && <Badge>private</Badge>}</span>
            <ConfirmDelete label="×" message="Remove this update?" action={deleteDealEvent.bind(null, e.id)} /></li>))}</ul> : <p className="text-sm text-taupe">No updates yet. Updates (unless private) show on the buyer's tracker link.</p>}
      </Card>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          <Card title="Invoice lines" actions={<Btn href={`/wholesale/${id}/invoice`} variant="light">View invoice</Btn>}>
            <p className="mb-3 text-sm text-ink2">List each product the buyer is getting, like your supplier's invoice does. Once you add lines, the deal's units and price are worked out from them.{!lines.length && <> Until then the invoice shows one line: {d.description || 'Stock'}.</>}</p>
            {lines.length > 0 && <table className="t mb-3"><thead><tr><th>Item</th><th className="r">Qty</th><th className="r">Unit</th><th className="r">Amount</th><th></th></tr></thead><tbody>
              {lines.map((l: any) => <tr key={l.id}><td>{l.description}</td><td className="r">{l.qty}</td><td className="r">{gbp(l.unit_pence)}</td><td className="r">{gbp(Number(l.qty) * Number(l.unit_pence))}</td><td className="r"><ConfirmDelete label="×" message="Remove this line?" action={deleteDealLine.bind(null, l.id, id)} /></td></tr>)}
              <tr className="font-extrabold"><td>Total</td><td className="r">{lines.reduce((a: number, l: any) => a + Number(l.qty), 0)}</td><td></td><td className="r">{gbp(lines.reduce((a: number, l: any) => a + Number(l.qty) * Number(l.unit_pence), 0))}</td><td></td></tr>
            </tbody></table>}
            <form action={addDealLine.bind(null, id)} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_90px_110px_auto] sm:items-end">
              <Field label="Item"><input name="description" placeholder="e.g. Men's short sleeve polo shirts, mixed sizes" required /></Field>
              <Field label="Qty"><input name="qty" inputMode="numeric" required /></Field>
              <Field label="£ each"><input name="unit" inputMode="decimal" required /></Field>
              <Submit variant="light">Add line</Submit>
            </form>
          </Card>
          <Card title="Pre-order deposit">{(() => { const sc = schedule(d as any); const dd2: any = d; return <>
            {sc ? <p className="mb-3 text-[14px]"><b>{gbp(sc.deposit)}</b> deposit ({sc.pct}%) {sc.depositOwed ? <span className="font-bold text-red">unpaid</span> : <span className="font-bold text-good">paid ✓</span>} · balance <b>{gbp(sc.balance)}</b> {sc.balanceDue ? `by ${fmtDate(sc.balanceDue)}` : 'before dispatch'}. <span className="text-ink2">{nowDueLine(sc)}.</span></p>
              : <p className="mb-3 text-[14px] text-ink2">Not a pre-order. Add a deposit and the invoice shows a deposit owed now and the balance owed later.</p>}
            <form action={setDeposit.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Deposit %"><input name="deposit_pct" inputMode="decimal" defaultValue={sc ? sc.pct : ''} /></Field>
              <Field label="or deposit £"><input name="deposit_amount" inputMode="decimal" placeholder="overrides %" /></Field>
              <Field label="Deposit due"><input type="date" name="deposit_due" defaultValue={dd2.deposit_due ?? today()} /></Field>
              <Field label="Balance due"><input type="date" name="due_date" defaultValue={dd2.due_date ?? ''} /></Field>
              <Field label="Stock expected" className="sm:col-span-2"><input type="date" name="expected_date" defaultValue={dd2.expected_date ?? ''} /></Field>
              <div className="flex gap-3 sm:col-span-2"><Submit variant="light">Save deposit</Submit>{sc && <button name="clear" value="1" className="text-[13px] font-bold underline">Remove deposit</button>}</div>
            </form></>; })()}
          </Card>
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
              <Field label="Amount £"><input name="amount" inputMode="decimal" defaultValue={pounds(schedule(d as any)?.nowDue?.amount ?? d.owed)} required /></Field>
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
