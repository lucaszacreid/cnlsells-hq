import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings, totals, stockPosition, vatStatus, deals } from '@/lib/finance';
import { gbp, pct } from '@/lib/money';
import { addMonths, fmtDate, fmtMonth, monthEnd, today } from '@/lib/dates';
import { Btn } from '@/components/ui';
import { PrintButton } from '@/components/PrintButton';
import { Logo } from '@/components/Logo';

export const dynamic = 'force-dynamic';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="mt-8 break-inside-avoid"><h2 className="mb-3 border-b-2 border-ink pb-1 text-lg font-extrabold">{title}</h2>{children}</section>;
}

export default async function Statement({ params }: { params: Promise<{ month: string }> }) {
  await requireUser('owner');
  const { month } = await params;
  if (!/^\d{4}-\d{2}$/.test(month)) notFound();
  const from = `${month}-01`, to = monthEnd(from);
  const sql = db();
  const [s, r, stock, vat] = await Promise.all([getSettings(), totals(from, to), stockPosition(), vatStatus(to < today() ? to : today())]);
  const streams = await sql`select * from streams where date between ${from} and ${to} order by date`;
  const exps = await sql`select e.*, (select count(*) from attachments a where a.entity='expense' and a.entity_id=e.id)::int files from expenses e where date between ${from} and ${to} order by date`;
  const invs = await sql`select * from stock_invoices where order_date between ${from} and ${to} order by order_date`;
  const pays = await sql`select p.*, i.supplier, i.invoice_no from invoice_payments p join stock_invoices i on i.id = p.invoice_id where p.date between ${from} and ${to} order by p.date`;
  const pay = await sql`select pe.name, sum(s.hours)::float hours, sum(s.pay_pence)::bigint pay, sum(s.pay_pence) filter (where s.paid)::bigint paid
    from shifts s join people pe on pe.id = s.person_id where s.date between ${from} and ${to} group by pe.name order by pe.name`;
  const wdeals = await deals(`d.date between '${from}' and '${to}'`);
  const wpays = await sql`select p.*, d.invoice_no, c.name from deal_payments p join wholesale_deals d on d.id = p.deal_id join customers c on c.id = d.customer_id where p.date between ${from} and ${to} order by p.date`;
  const credits = await sql`select rc.*, c.name, rcust.name referred_name from referral_credits rc join customers c on c.id = rc.customer_id left join customers rcust on rcust.id = rc.referred_customer_id where rc.date between ${from} and ${to} order by rc.date`;
  const missingReceipts = exps.filter((e: any) => !e.files).length;
  const payoutsIn = streams.reduce((a: number, x: any) => a + Number(x.payout_pence), 0);
  const cashOut = r.stockPaid + r.expenses + r.labourPaid;
  const L = ({ l, v, b, i, n }: { l: string; v: number; b?: boolean; i?: boolean; n?: boolean }) => (
    <tr className={b ? 'font-extrabold' : ''}><td className={i ? 'pl-6' : ''}>{l}</td><td className="r">{n && v ? `(${gbp(v)})` : gbp(v)}</td></tr>);

  return (
    <div className="mx-auto max-w-4xl">
      <div className="no-print mb-6 flex flex-wrap items-center gap-2">
        <Btn href={`/reports/statement/${addMonths(from, -1).slice(0, 7)}`} variant="light">‹ {fmtMonth(addMonths(from, -1))}</Btn>
        <Btn href={`/reports/statement/${addMonths(from, 1).slice(0, 7)}`} variant="light">{fmtMonth(addMonths(from, 1))} ›</Btn>
        <span className="flex-1" />
        <Btn href={`/api/export?from=${from}&to=${to}`} variant="light">Transactions CSV</Btn>
        <PrintButton label="Print / save PDF" />
      </div>
      <article className="print-card rounded-2xl border border-line bg-white p-6 sm:p-10">
        <header className="flex flex-wrap items-start justify-between gap-6 border-b-4 border-ink pb-6">
          <div className="flex items-center gap-4"><Logo size={72} /><div><div className="text-xl font-extrabold">{s.legal_name}</div><div className="text-sm text-ink2">{s.address}{s.company_number && <> · Company no. {s.company_number}</>}</div></div></div>
          <div className="text-right"><div className="display text-4xl">{fmtMonth(from)}</div><div className="text-sm text-ink2">Month-end statement · {fmtDate(from)} – {fmtDate(to)}</div><div className="text-sm text-ink2">Prepared for {s.accountant} · generated {fmtDate(today())}</div></div>
        </header>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[['Gross sales', r.gross], ['Net profit', r.netProfit], ['Total spend', r.stockPaid + r.expenses + r.labour], ['Owed to suppliers (now)', stock.owed]].map(([l, v]) => (
            <div key={l as string} className="rounded-xl bg-paper p-3"><div className="text-[12px] font-semibold text-taupe">{l}</div><div className={`num text-xl font-extrabold ${l === 'Net profit' && (v as number) < 0 ? 'text-red' : ''}`}>{gbp(v as number)}</div></div>))}
        </div>

        <Section title="Profit and loss">
          <table className="t"><tbody>
            <L l="TikTok Shop sales" v={r.auctionGross} i /><L l="Whatnot sales" v={r.whatnot} i /><L l="Wholesale sales" v={r.wholesale} i /><L l="Total sales" v={r.gross} b /><L l="TikTok fees & commission" v={r.fees} i n /><L l="Shipping / label costs" v={r.shipping} i n /><L l="Refunds" v={r.refunds} i n />
            <L l="Net sales" v={r.netSales} b /><L l="Cost of stock sold" v={r.cogs} i n />
            <L l={`Gross profit (${pct(r.grossProfit, r.gross)})`} v={r.grossProfit} b />
            {r.byCategory.map(c => <L key={c.category} l={c.category} v={c.total} i n />)}
            <L l="Freelancers & casual staff" v={r.labour} i n /><L l="Net profit before tax" v={r.netProfit} b />
          </tbody></table>
        </Section>

        <Section title="Cash movement">
          <table className="t"><tbody>
            <L l="TikTok payouts received" v={payoutsIn} />{r.whatnotPayoutIncome > 0 && <L l="Whatnot payouts received" v={r.whatnotPayoutIncome} />}<L l="Wholesale payments received" v={r.dealPaymentsIn} /><L l="Paid to stock suppliers" v={r.stockPaid} n /><L l="Expenses paid" v={r.expenses} n /><L l="Freelancer pay paid" v={r.labourPaid} n />
            <L l="Net cash in / (out)" v={payoutsIn + r.whatnotPayoutIncome + r.dealPaymentsIn - cashOut} b />
          </tbody></table>
        </Section>

        <Section title={`Sales: ${streams.length} stream${streams.length === 1 ? '' : 's'}`}>
          {streams.length ? <table className="t"><thead><tr><th>Date</th><th>Stream</th><th className="r">Items</th><th className="r">Gross</th><th className="r">Fees+ship</th><th className="r">Payout</th></tr></thead>
            <tbody>{streams.map((x: any) => <tr key={x.id}><td>{fmtDate(x.date)}</td><td>{x.title || 'Live auction'}</td><td className="r">{x.items_sold}</td><td className="r">{gbp(x.gross_pence)}</td><td className="r">{gbp(Number(x.fees_pence) + Number(x.shipping_pence))}</td><td className="r">{Number(x.payout_pence) ? gbp(x.payout_pence) : 'awaiting'}</td></tr>)}</tbody></table> : <p className="text-sm">No streams this month.</p>}
        </Section>

        <Section title={`Wholesale: ${wdeals.filter(d => d.status !== 'cancelled').length} deal${wdeals.length === 1 ? '' : 's'}`}>
          {wdeals.length ? <table className="t"><thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th className="r">Price</th><th className="r">Stock cost</th><th className="r">Owed now</th></tr></thead>
            <tbody>{wdeals.map(d => <tr key={d.id}><td>{fmtDate(d.date)}</td><td>{d.invoice_no}{d.status === 'cancelled' && ' (cancelled)'}</td><td>{d.customer}</td><td className="r">{gbp(d.net)}</td><td className="r">{d.cost == null ? 'not recorded' : gbp(d.cost)}</td><td className="r">{gbp(d.owed)}</td></tr>)}</tbody></table> : <p className="text-sm">No wholesale deals this month.</p>}
          {wpays.length > 0 && <><h3 className="mb-2 mt-4 text-sm font-bold">Wholesale payments received</h3><table className="t"><tbody>{wpays.map((x: any) => <tr key={x.id}><td>{fmtDate(x.date)}</td><td>{x.name} · {x.invoice_no}</td><td>{x.method}</td><td className="r">{gbp(x.amount_pence)}</td></tr>)}</tbody></table></>}
          {credits.length > 0 && <><h3 className="mb-2 mt-4 text-sm font-bold">Referral credit</h3><table className="t"><tbody>{credits.map((x: any) => <tr key={x.id}><td>{fmtDate(x.date)}</td><td>{x.name}</td><td>{x.kind === 'earned' ? `earned${x.referred_name ? ' for referring ' + x.referred_name : ''}` : x.kind === 'used' ? 'used against a deal (discount)' : 'paid out (in expenses)'}</td><td className="r">{gbp(Number(x.amount_pence))}</td></tr>)}</tbody></table></>}
        </Section>

        <Section title="Stock purchasing">
          {invs.length ? <><h3 className="mb-2 text-sm font-bold">Invoices raised this month</h3><table className="t"><thead><tr><th>Date</th><th>Supplier</th><th>Ref</th><th className="r">Units</th><th className="r">Total</th><th>Status</th></tr></thead>
            <tbody>{invs.map((x: any) => <tr key={x.id}><td>{fmtDate(x.order_date)}</td><td>{x.supplier}</td><td>{x.invoice_no} {x.description}</td><td className="r">{x.units}</td><td className="r">{gbp(x.total_pence)}</td><td>{x.status.replace('_', ' ')}</td></tr>)}</tbody></table></> : <p className="text-sm">No new stock invoices this month.</p>}
          {pays.length > 0 && <><h3 className="mb-2 mt-4 text-sm font-bold">Payments to suppliers this month</h3><table className="t"><tbody>{pays.map((x: any) => <tr key={x.id}><td>{fmtDate(x.date)}</td><td>{x.supplier} {x.invoice_no}</td><td>{x.method}</td><td className="r">{gbp(x.amount_pence)}</td></tr>)}</tbody></table></>}
          <p className="mt-3 text-sm">Position today: stock on hand <b>{gbp(stock.onHandValue)}</b> at cost ({stock.onHandUnits} units), incoming pre-orders <b>{gbp(stock.incomingValue)}</b>, owed to suppliers <b>{gbp(stock.owed)}</b>.</p>
        </Section>

        <Section title={`Expenses (${exps.length})`}>
          {exps.length ? <table className="t"><thead><tr><th>Date</th><th>Paid to</th><th>Category</th><th className="r">VAT</th><th className="r">Amount</th><th>Receipt</th></tr></thead>
            <tbody>{exps.map((x: any) => <tr key={x.id}><td>{fmtDate(x.date)}</td><td>{x.supplier} <span className="text-taupe">{x.description}</span></td><td>{x.category}</td><td className="r">{Number(x.vat_pence) ? gbp(x.vat_pence) : ''}</td><td className="r">{gbp(x.amount_pence)}</td><td>{x.files ? 'Yes' : <b className="text-red">Missing</b>}</td></tr>)}</tbody></table> : <p className="text-sm">No expenses this month.</p>}
          {missingReceipts > 0 && <p className="mt-2 text-sm font-bold text-red">{missingReceipts} receipt{missingReceipts > 1 ? 's' : ''} missing. <Link className="no-print underline" href={`/expenses?m=${month}`}>Add them</Link></p>}
        </Section>

        <Section title="Freelancers & casual staff">
          {pay.length ? <table className="t"><thead><tr><th>Name</th><th className="r">Hours</th><th className="r">Earned</th><th className="r">Paid</th><th className="r">Owed</th></tr></thead>
            <tbody>{pay.map((x: any) => <tr key={x.name}><td>{x.name}</td><td className="r">{x.hours}</td><td className="r">{gbp(x.pay)}</td><td className="r">{gbp(x.paid || 0)}</td><td className="r">{gbp(Number(x.pay) - Number(x.paid || 0))}</td></tr>)}</tbody></table> : <p className="text-sm">No hours logged.</p>}
        </Section>

        <Section title="VAT position">
          <p className="text-sm">Sales in the 12 months to {fmtDate(to < today() ? to : today())}: <b>{gbp(vat.rolling)}</b> of the £90,000 registration threshold ({Math.round(vat.pct * 100)}%). {s.vat_registered ? 'The company is VAT registered.' : vat.crossed ? 'Over the threshold: register with HMRC within 30 days of the end of the month it was passed.' : 'Not VAT registered.'}</p>
        </Section>
        <p className="mt-10 text-[12px] text-taupe">Management information prepared from {s.legal_name} HQ records. Not statutory accounts.</p>
      </article>
    </div>
  );
}
