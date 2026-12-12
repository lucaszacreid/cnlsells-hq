import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { invoices } from '@/lib/finance';
import { gbp } from '@/lib/money';
import { fmtDate, today } from '@/lib/dates';
import { PageHeader, Card, Field, Badge, Stat } from '@/components/ui';
import { InvoiceForm } from '@/components/InvoiceForm';
import { Submit, ConfirmDelete } from '@/components/client';
import { Files } from '@/components/Files';
import { updateInvoice, deleteInvoice, addPayment, deletePayment, markReceived } from '../actions';
import { setSoldAs } from '../../insights/actions';

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const [i] = await invoices(`si.id = ${id}`);
  if (!i) notFound();
  const { saved } = await searchParams;
  const pays = await db()`select * from invoice_payments where invoice_id = ${id} order by date`;
  const sold = await db()`select ss.units, st.id, st.date, st.title from stream_stock ss join streams st on st.id = ss.stream_id where ss.invoice_id = ${id} order by st.date`;
  const sup = (await db()`select distinct supplier from stock_invoices order by 1`).map((r: any) => r.supplier);
  const lines = await db()`select * from stock_invoice_lines where invoice_id = ${id} order by position, id`;
  const brokered = await db()`select ds.units, d.id, d.invoice_no, d.date, d.deal_type, d.total_pence - d.credit_used_pence net, c.name,
      coalesce((select sum(amount_pence) from deal_payments p where p.deal_id = d.id),0)::bigint paid,
      coalesce((select sum(units) from deal_stock x where x.deal_id = d.id),0)::int deal_units
    from deal_stock ds join wholesale_deals d on d.id = ds.deal_id join customers c on c.id = d.customer_id where ds.invoice_id = ${id} and d.status <> 'cancelled' order by d.date`;
  // share of each deal's price that relates to this invoice (a deal can draw on several invoices)
  const bRows = brokered.map((b: any) => ({ ...b, value: Math.round(Number(b.net) * (b.deal_units ? b.units / b.deal_units : 1)), paidShare: Math.round(Number(b.paid) * (b.deal_units ? b.units / b.deal_units : 1)) }));
  const bUnits = bRows.reduce((a: number, b: any) => a + b.units, 0), bValue = bRows.reduce((a: number, b: any) => a + b.value, 0), bPaid = bRows.reduce((a: number, b: any) => a + b.paidShare, 0);
  const bCost = Math.round(bUnits * i.cpu), keepUnits = i.units - bUnits, netCost = i.total_pence - bValue;
  const [st] = await db()`select legal_name, business_name, target_margin, margin_basis, fee_pct from settings where id = 1`;
  // minimum selling price per item for this batch to hit your target margin
  const tgt = (Number(st.target_margin) || 50) / 100, fee = st.fee_pct != null ? Number(st.fee_pct) / 100 : 0.15, onStock = st.margin_basis !== 'fees';
  const sellAt = (cost: number) => onStock ? cost / (1 - tgt) : cost / Math.max(0.05, 1 - fee - tgt);
  const breakEven = (cost: number) => cost / (1 - fee);
  const stockLines = lines.filter((l: any) => !l.is_charge), linesTotal = stockLines.reduce((a: number, l: any) => a + Number(l.net_pence) + Number(l.vat_pence), 0);
  const uplift = linesTotal ? i.total_pence / linesTotal : 1; // spreads carriage across the lines
  const squash = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(ltd|limited)$/, '');
  const wrongCo = !!i.billed_to && !/^(contact|details|invoice|address|deliver|bill|ship)/i.test(String(i.billed_to).trim()) && !squash(String(i.billed_to)).includes(squash(String(st.legal_name || ''))) && !squash(String(i.billed_to)).includes(squash(String(st.business_name || '')));
  return (
    <>
      <PageHeader title={i.supplier} sub={<>{i.invoice_no && <>Invoice {i.invoice_no} · </>}{i.description} {saved && <Badge tone="good">Saved</Badge>}</>}
        actions={<>{i.status !== 'received' && <form action={markReceived.bind(null, id)}><Submit variant="light">Mark as received</Submit></form>}<ConfirmDelete action={deleteInvoice.bind(null, id)} label="Delete invoice" /></>} />
      {wrongCo && <p className="mb-4 rounded-lg border-2 border-gold bg-[#fbefcf] p-3 text-sm font-semibold text-[#6b4c00]">This invoice is addressed to {(i as any).billed_to}, not {st.legal_name}. Stock bought in another company's name normally can't go in these accounts. Check with Burgoyne Carey.</p>}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat tone="dark" label="Invoice total" value={gbp(i.total_pence)} sub={`${i.units} units @ ${gbp(Math.round(i.cpu))}`} />
        <Stat label="Paid" value={gbp(i.paid)} />
        <Stat label="Still owed" value={gbp(i.owed)} tone={i.owed && i.due_date && i.due_date < today() ? 'bad' : i.owed ? 'warn' : 'good'} sub={i.owed ? `due ${fmtDate(i.due_date)}` : 'fully paid'} />
        <Stat label="Units" value={i.units} sub={i.allocated ? `${i.allocated} sold on wholesale · ${i.remaining} for you` : `${gbp(Math.round(i.cpu))} each incl. VAT`} />
      </div>
      {i.units > 0 && <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-gold px-5 py-4 text-ink">
        <div><div className="text-[13px] font-bold">To make {Math.round(tgt * 100)}% {onStock ? 'after stock' : 'after stock and fees'} on this batch</div><div className="display num text-4xl leading-none">sell at {gbp(Math.round(sellAt(i.cpu)))}+ an item</div></div>
        <div className="text-[14px]">Break-even (after {Math.round(fee * 100)}% fees): <b>{gbp(Math.round(breakEven(i.cpu)))}</b>. Set starting prices at or above this on these lines.</div>
      </div>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-6">
          {lines.length > 0 && <Card title="Items on this invoice">
            <div className="overflow-x-auto"><table className="t">
              <thead><tr><th>Code</th><th>Description</th><th className="r">Qty</th><th className="r">Unit</th><th className="r">Net</th><th className="r">VAT</th><th className="r">Cost each*</th><th className="r">Sell at for {Math.round(tgt * 100)}%</th><th className="r">Sold as</th></tr></thead>
              <tbody>{lines.map((l: any) => (
                <tr key={l.id} className={l.is_charge ? 'text-taupe' : ''}><td>{l.sku}</td><td>{l.description}{l.is_charge && ' (not stock)'}</td><td className="r">{Number(l.qty)}</td><td className="r">{gbp(l.unit_pence)}</td><td className="r">{gbp(l.net_pence)}</td><td className="r">{gbp(l.vat_pence)}</td>
                  <td className="r font-bold">{l.is_charge || !Number(l.qty) ? '' : gbp(Math.round((Number(l.net_pence) + Number(l.vat_pence)) / Number(l.qty) / (Number(l.sold_as) || 1)))}</td>
                  <td className="r font-bold text-[#6b4c00]">{l.is_charge || !Number(l.qty) ? '' : gbp(Math.round(sellAt((Number(l.net_pence) + Number(l.vat_pence)) * uplift / Number(l.qty) / (Number(l.sold_as) || 1))))}</td>
                  <td className="r">{!l.is_charge && <form action={setSoldAs.bind(null, l.id, id)} className="flex items-center justify-end gap-1"><select name="sold_as" defaultValue={String(l.sold_as || 1)} className="!min-h-8 !w-16 !px-1 !py-0 text-[13px]">{[1, 2, 3, 4, 5, 6, 8, 10, 12].map(n => <option key={n} value={n}>{n === 1 ? '1' : `×${n}`}</option>)}</select><button className="rounded-md border border-line px-2 py-1 text-[12px] font-bold">Set</button></form>}</td></tr>))}
                <tr className="font-extrabold"><td colSpan={4}>Total</td><td className="r">{gbp((i as any).net_pence ?? 0)}</td><td className="r">{gbp((i as any).vat_pence ?? 0)}</td><td className="r">{gbp(i.total_pence)}</td><td></td><td></td></tr></tbody>
            </table></div>
            <p className="mt-2 text-[12px] text-taupe">*Line price incl. VAT. You're not VAT registered, so VAT is part of what the stock costs you. Carriage is spread across all items in your blended cost. <b>Sold as</b>: if you split a pack into separate lots (a 5-pack sold as 5 single pairs), set ×5 and the item count and cost per item update everywhere.</p>
          </Card>}
          <Card title="Details"><InvoiceForm action={updateInvoice.bind(null, id)} i={i} suppliers={sup} /></Card>
        </div>
        <div className="space-y-6">
          <Card title="Payments">
            {pays.length > 0 && <ul className="mb-4 divide-y divide-line rounded-xl border border-line">{pays.map((p: any) => (
              <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><span>{fmtDate(p.date)} · {p.method} <span className="text-taupe">{p.note}</span></span>
                <span className="flex items-center gap-2 font-bold num">{gbp(p.amount_pence)}<ConfirmDelete label="×" message="Remove this payment?" action={deletePayment.bind(null, p.id)} /></span></li>))}</ul>}
            {i.owed > 0 ? <form action={addPayment.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Amount £"><input name="amount" inputMode="decimal" defaultValue={(i.owed / 100).toFixed(2)} required /></Field>
              <Field label="Date"><input type="date" name="date" defaultValue={today()} required /></Field>
              <Field label="Method"><select name="method"><option>Bank</option><option>Card</option><option>Cash</option><option>Other</option></select></Field>
              <Field label="Note"><input name="note" /></Field>
              <Submit className="sm:col-span-2">Record payment</Submit></form> : <p className="text-sm font-semibold text-good">Fully paid.</p>}
          </Card>
          <Card title="Invoice & documents"><Files entity="stock" id={id} /></Card>
          <Card title="Sold on / brokered">
            {bRows.length === 0 ? <p className="text-sm text-taupe">None of this order has been sold on wholesale. <a className="underline" href="/wholesale/new?type=broker">Broker some of it</a></p> : <>
              <ul className="mb-3 space-y-1 text-sm">{bRows.map((b: any) => <li key={b.id}><a className="font-bold underline" href={`/wholesale/${b.id}`}>{b.name} · {b.invoice_no}</a>: {b.units} units for {gbp(b.value)} <span className="text-taupe">({gbp(b.paidShare)} paid)</span></li>)}</ul>
              <div className="rounded-xl bg-paper p-3 text-sm">
                <div><b>{bUnits}</b> of {i.units} units sold on for <b>{gbp(bValue)}</b> (they cost {gbp(bCost)}, so <b className={bValue - bCost >= 0 ? 'text-good' : 'text-red'}>{gbp(bValue - bCost)}</b> margin).</div>
                <div className="mt-1">That covers <b>{Math.round((bValue / Math.max(1, i.total_pence)) * 100)}%</b> of this invoice. Your net cost for the {keepUnits} units you keep: <b>{gbp(Math.max(0, netCost))}</b>{keepUnits > 0 && <> (<b>{gbp(Math.round(Math.max(0, netCost) / keepUnits))}</b> each)</>}.</div>
                {bValue - bPaid > 0 && <div className="mt-1 text-[#8a6200]">Still to collect from buyers: <b>{gbp(bValue - bPaid)}</b></div>}
              </div></>}
          </Card>
          <Card title="Sold through">{sold.length ? <ul className="space-y-1 text-sm">{sold.map((r: any, k: number) => <li key={k}><a className="underline" href={`/sales/${r.id}`}>{fmtDate(r.date)} {r.title}</a>: {r.units} units</li>)}</ul> : <p className="text-sm text-taupe">Not linked to any stream yet. Link it from a stream's page.</p>}</Card>
        </div>
      </div>
    </>
  );
}
