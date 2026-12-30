import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/finance';
import { gbp } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { Logo } from '@/components/Logo';
import { STAGES, stageIndex } from '@/lib/dealStages';
import { Terms } from '@/components/Terms';
import { termsText, shortTermsText } from '@/lib/terms';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false } };

// Buyer-facing order tracker: no login, no costs or profit shown.
import { schedule, nowDueLine } from '@/lib/deposit';

export default async function Track({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{8,}$/.test(token)) notFound();
  const sql = db();
  const [d] = await sql`select d.*, c.name customer, c.business, coalesce((select sum(amount_pence) from deal_payments p where p.deal_id = d.id),0)::bigint paid
    from wholesale_deals d join customers c on c.id = d.customer_id where d.track_token = ${token}`;
  if (!d) notFound();
  const s = await getSettings() as any;
  const events = await sql`select at, stage, note from deal_events where deal_id = ${d.id} and public order by at desc, id desc`;
  const lines = await sql`select description, qty, unit_pence from deal_lines where deal_id = ${d.id} order by id`;
  const stage = d.stage as string, si = stageIndex(stage), dates: Record<string, string> = d.stage_dates || {};
  const net = Number(d.total_pence) - Number(d.credit_used_pence), paid = Number(d.paid), owed = Math.max(0, net - paid);
  const sch = schedule({ ...d, net, paid });
  return (
    <main className="min-h-screen bg-paper px-4 py-8">
      <div className="mx-auto max-w-2xl">
        <header className="mb-6 flex items-center gap-4"><Logo size={56} /><div><div className="text-lg font-extrabold">{s.legal_name}</div><div className="text-sm text-taupe">Order tracker</div></div></header>
        <section className="rounded-3xl bg-white p-6 shadow-sm">
          <div className="text-sm text-taupe">Order {d.invoice_no} · {d.business || d.customer}</div>
          <h1 className="mt-1 text-2xl font-extrabold">{d.description || 'Wholesale order'}</h1>
          <div className="mt-1 text-[15px] text-ink2">{d.units ? `${d.units} units · ` : ''}{gbp(net)}</div>
          {stage === 'cancelled' ? <p className="mt-6 rounded-xl bg-red/10 p-4 font-bold text-red">This order was cancelled.</p> : <>
            <ol className="mt-6 space-y-0">{STAGES.filter(st => st.key !== 'offered').map(st => {
              const i = stageIndex(st.key), done = i <= si, cur = i === si;
              return (
                <li key={st.key} className="flex gap-3">
                  <div className="flex flex-col items-center"><span className={`grid h-7 w-7 place-items-center rounded-full text-[13px] font-bold ${done ? 'bg-good text-white' : 'bg-paper text-taupe'} ${cur ? 'ring-4 ring-good/25' : ''}`}>{done ? '✓' : ''}</span><span className="w-0.5 flex-1 bg-line" /></div>
                  <div className="pb-5"><div className={`font-bold ${done ? '' : 'text-taupe'}`}>{st.buyer}</div>
                    <div className="text-[13px] text-taupe">{dates[st.key] ? fmtDate(dates[st.key]) : st.key === 'stock_in' && d.expected_date ? `Expected ${fmtDate(d.expected_date)}` : ''}</div></div>
                </li>);
            })}</ol>
          </>}
          <div className="mt-2 grid grid-cols-3 gap-3 rounded-2xl bg-paper p-4 text-center text-sm">
            <div><div className="text-taupe">Total</div><div className="font-extrabold">{gbp(net)}</div></div>
            <div><div className="text-taupe">Paid</div><div className="font-extrabold">{gbp(paid)}</div></div>
            <div><div className="text-taupe">Balance</div><div className={`font-extrabold ${owed ? 'text-red' : 'text-good'}`}>{gbp(owed)}</div></div>
          </div>
        </section>
        {sch && <section className="mt-4 rounded-3xl bg-white p-6 shadow-sm">
          <h2 className="font-extrabold">Pre-order payments</h2>
          <ul className="mt-3 divide-y divide-line text-[15px]">
            <li className="flex items-center justify-between gap-3 py-2"><span><b>Deposit ({sch.pct}%)</b>, owed now{sch.depositDue ? `, due ${fmtDate(sch.depositDue)}` : ''}</span><span className="text-right"><b>{gbp(sch.deposit)}</b><br /><span className={`text-[12px] font-bold ${sch.depositOwed ? 'text-red' : 'text-good'}`}>{sch.depositOwed ? 'Unpaid' : 'Paid ✓'}</span></span></li>
            <li className="flex items-center justify-between gap-3 py-2"><span><b>Balance</b>, owed {sch.balanceDue ? `by ${fmtDate(sch.balanceDue)}` : 'before dispatch'}</span><span className="text-right"><b>{gbp(sch.balance)}</b><br /><span className={`text-[12px] font-bold ${sch.balanceOwed ? 'text-taupe' : 'text-good'}`}>{sch.balanceOwed ? (sch.balanceOwed < sch.balance ? `${gbp(sch.balanceOwed)} left` : 'Not paid yet') : 'Paid ✓'}</span></span></li>
          </ul>
        </section>}
        {lines.length > 0 && <section className="mt-4 rounded-3xl bg-white p-6 shadow-sm">
          <h2 className="font-extrabold">Invoice {d.invoice_no}</h2>
          <div className="text-[13px] text-taupe">Dated {fmtDate(d.date)}{d.due_date ? ` · due ${fmtDate(d.due_date)}` : ''}</div>
          <table className="t mt-3"><thead><tr><th>Item</th><th className="r">Qty</th><th className="r">Each</th><th className="r">Amount</th></tr></thead><tbody>
            {lines.map((l: any, i: number) => <tr key={i}><td>{l.description}</td><td className="r">{l.qty}</td><td className="r">{gbp(l.unit_pence)}</td><td className="r">{gbp(Number(l.qty) * Number(l.unit_pence))}</td></tr>)}
            {Number(d.credit_used_pence) > 0 && <tr><td>Credit applied</td><td></td><td></td><td className="r">-{gbp(d.credit_used_pence)}</td></tr>}
            <tr className="font-extrabold"><td>Total</td><td className="r">{d.units}</td><td></td><td className="r">{gbp(net)}</td></tr>
          </tbody></table>
          {!s.vat_registered && <p className="mt-2 text-[13px] text-taupe">{s.legal_name} is not registered for VAT. No VAT has been charged.</p>}
        </section>}
        {owed > 0 && stage !== 'cancelled' && s.pay_account_no && <section className="mt-4 rounded-3xl bg-white p-6 shadow-sm">
          <h2 className="font-extrabold">How to pay</h2>
          <p className="mt-1 text-[15px]">Bank transfer of <b>{gbp(sch?.nowDue ? sch.nowDue.amount : owed)}</b>{sch?.nowDue ? ` (${sch.nowDue.what.toLowerCase()})` : ''} to <b>{s.pay_account_name || s.legal_name}</b> · Sort code <b>{s.pay_sort_code}</b> · Account <b>{s.pay_account_no}</b> · Reference <b>{d.invoice_no}</b></p>
          <p className="mt-1 text-[13px] text-taupe">{sch ? `${nowDueLine(sch)}. The balance must be paid before goods are dispatched or collected.` : 'Payment is due in full before goods are dispatched or collected.'}</p>
        </section>}
        {events.some((e: any) => e.note) && <section className="mt-4 rounded-3xl bg-white p-6 shadow-sm">
          <h2 className="font-extrabold">Updates</h2>
          <ul className="mt-2 divide-y divide-line">{events.filter((e: any) => e.note).map((e: any, i: number) => (
            <li key={i} className="py-2 text-[15px]"><span className="text-taupe">{new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })}</span> · {e.note}</li>))}</ul>
        </section>}
        <details className="mt-4 rounded-3xl bg-white p-6 shadow-sm">
          <summary className="cursor-pointer font-extrabold">{sch ? 'Conditions of Sale' : 'Terms of sale'}</summary>
          <p className="mt-2 text-[13px] text-taupe">This order is sold on the conditions below. Paying for the order confirms you accept them.</p>
          <div className="mt-3"><Terms text={sch ? termsText(s) : shortTermsText(s)} /></div>
        </details>
        <p className="mt-6 text-center text-[12px] text-taupe">{s.legal_name}{s.company_number ? ` · ${String(s.company_number).toUpperCase().startsWith('SC') ? 'Registered in Scotland' : 'Company'} no. ${s.company_number}` : ''}{s.address ? ` · ${s.address}` : ''}{s.invoice_email ? ` · ${s.invoice_email}` : ''}</p>
      </div>
    </main>
  );
}
