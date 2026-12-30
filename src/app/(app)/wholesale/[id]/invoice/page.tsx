import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { deals, getSettings } from '@/lib/finance';
import { gbp } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { Btn } from '@/components/ui';
import { PrintButton } from '@/components/PrintButton';
import { Logo } from '@/components/Logo';
import { Terms } from '@/components/Terms';
import { termsText, shortTermsText } from '@/lib/terms';
import { SITE } from '@/lib/brand';
import { CopyLink } from '@/components/client';
import { randomBytes } from 'crypto';
import { schedule, nowDueLine } from '@/lib/deposit';

export default async function Invoice({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  await requireUser('owner');
  const id = Number((await params).id);
  const [d] = await deals(`d.id = ${id}`);
  if (!d) notFound();
  const s = await getSettings();
  const [c] = await db()`select * from customers where id = ${d.customer_id}`;
  const pays = await db()`select * from deal_payments where deal_id = ${id} order by date`;
  const lines = await db()`select * from deal_lines where deal_id = ${id} order by id`;
  const units = Number(d.units) || 0;
  const rows = lines.length ? lines.map((l: any) => ({ k: l.id, desc: l.description, qty: Number(l.qty), unit: Number(l.unit_pence), amt: Number(l.qty) * Number(l.unit_pence) }))
    : [{ k: 0, desc: d.description || 'Stock', qty: units, unit: units ? Math.round(Number(d.total_pence) / units) : 0, amt: Number(d.total_pence) }];
  const dd: any = d;
  const supplied = dd.stage_dates?.delivered || dd.delivered_date || null;
  const terms = termsText(s as any);
  const short = shortTermsText(s as any);
  const tradingAs = String((s as any).business_name || '').trim();
  const showTA = tradingAs && tradingAs.toLowerCase() !== String(s.legal_name || '').trim().toLowerCase();
  const regLine = <>{s.legal_name}{s.company_number && <> · {String(s.company_number).toUpperCase().startsWith('SC') ? 'Registered in Scotland, c' : 'C'}ompany no. {s.company_number}</>} · Registered office: {s.address}</>;
  const isNew = (await searchParams).new;
  let token: string = dd.track_token;
  if (!token) { token = randomBytes(9).toString('base64url'); await db()`update wholesale_deals set track_token = ${token} where id = ${id} and track_token is null`; }
  const link = `${SITE}/track/${token}`;
  const sch = schedule(dd);
  const mail = `mailto:${encodeURIComponent(c.email || '')}?subject=${encodeURIComponent(`Invoice ${d.invoice_no} from ${s.legal_name}`)}&body=${encodeURIComponent(`Hi ${String(c.name || '').split(' ')[0] || 'there'},\n\nPlease find ${sch ? 'pre-order ' : ''}invoice ${d.invoice_no} for ${gbp(d.net)} attached.${sch ? `\n\n${nowDueLine(sch)}.${sch.balanceOwed && sch.nowDue?.what === 'Deposit' ? ` The balance of ${gbp(sch.balanceOwed)} is due ${sch.balanceDue ? 'by ' + fmtDate(sch.balanceDue) : 'before dispatch'}.` : ''}` : ''}\n\nYou can also view your order, payment details and our Conditions of Sale here:\n${link}\n\n${sch ? 'Your deposit secures the stock with our supplier and is non-refundable except as set out in our Conditions of Sale.' : 'Payment is due in full before the goods are dispatched or collected.'} Please use ${d.invoice_no} as your payment reference.\n\nThanks,\n${s.legal_name}`)}`;
  return (
    <div className="mx-auto max-w-3xl">
      {isNew && <p className="no-print mb-4 rounded-lg bg-good/10 p-3 text-sm font-semibold text-good">Invoice created. Save it as a PDF, then email it, or just send the customer link.</p>}
      <div className="no-print mb-6 flex flex-wrap items-center gap-2"><Btn href={`/wholesale/${id}`} variant="light">‹ Back to deal</Btn><span className="flex-1" /><CopyLink url={link} label="Copy customer link" /><a href={mail} className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-bold">Email to customer</a><PrintButton label="Print / save PDF" /></div>
      <article className="print-card rounded-2xl border border-line bg-white p-8 sm:p-12">
        <header className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex items-center gap-4"><Logo size={72} /><div><div className="text-xl font-extrabold">{s.legal_name}</div>{showTA && <div className="text-sm font-semibold">Trading as {tradingAs}</div>}<div className="text-sm text-ink2">{s.address}</div>{(s as any).invoice_email && <div className="text-sm text-ink2">{(s as any).invoice_email}</div>}{(s as any).tiktok_account && <div className="text-sm text-ink2">TikTok Shop: {(s as any).tiktok_account}</div>}</div></div>
          <div className="ml-auto text-right"><div className={`display ${sch ? 'text-3xl' : 'text-5xl'}`}>{sch ? 'Pre-order invoice' : 'Invoice'}</div><table className="ml-auto mt-2 text-sm"><tbody><tr><td className="pr-3 text-right text-ink2">Invoice no.</td><td className="text-right font-bold">{d.invoice_no}</td></tr><tr><td className="pr-3 text-right text-ink2">Invoice date</td><td className="text-right">{fmtDate(d.date)}</td></tr>{sch ? dd.expected_date && <tr><td className="pr-3 text-right text-ink2">Stock expected</td><td className="text-right">{fmtDate(dd.expected_date)} (estimate)</td></tr> : <tr><td className="pr-3 text-right text-ink2">Date of supply</td><td className="text-right">{supplied ? fmtDate(supplied) : 'On dispatch / collection'}</td></tr>}{!sch && <tr><td className="pr-3 text-right text-ink2">Payment due</td><td className="text-right">{d.due_date ? fmtDate(d.due_date) : 'Before dispatch'}</td></tr>}</tbody></table></div>
        </header>
        <section className="mt-10"><div className="text-[12px] font-bold text-taupe">BILL TO</div>
          <div className="mt-1 font-extrabold">{c.business || c.name}</div>{c.business && <div>{c.name}</div>}
          {c.address && <div className="whitespace-pre-line text-sm">{c.address}</div>}{c.email && <div className="text-sm">{c.email}</div>}{c.phone && <div className="text-sm">{c.phone}</div>}</section>
        <table className="t mt-8"><thead><tr><th>Description</th><th className="r">Qty</th><th className="r">Unit price</th><th className="r">Amount</th></tr></thead>
          <tbody>
            {rows.map(r => <tr key={r.k}><td>{r.desc}</td><td className="r">{r.qty || ''}</td><td className="r">{r.qty ? gbp(r.unit) : ''}</td><td className="r">{gbp(r.amt)}</td></tr>)}
            {d.credit_used_pence > 0 && <tr><td>Referral credit applied</td><td></td><td></td><td className="r">-{gbp(d.credit_used_pence)}</td></tr>}
            <tr className="font-extrabold"><td>Total due</td><td className="r">{units || ''}</td><td></td><td className="r text-lg">{gbp(d.net)}</td></tr>
            {pays.map((p: any) => <tr key={p.id}><td className="text-ink2">Paid {fmtDate(p.date)} ({p.method})</td><td></td><td></td><td className="r text-ink2">-{gbp(p.amount_pence)}</td></tr>)}
            <tr className="font-extrabold"><td>{sch ? 'Left to pay' : 'Balance due'}</td><td></td><td></td><td className="r text-lg">{gbp(d.owed)}</td></tr>
          </tbody></table>
        {sch && <section className="mt-6 overflow-hidden rounded-xl border-2 border-ink">
          <div className="bg-ink px-4 py-2 text-[12px] font-bold tracking-wide text-white">PAYMENT SCHEDULE</div>
          <table className="t"><tbody>
            <tr><td><b>Deposit ({sch.pct}%): owed now</b><div className="text-[12px] text-ink2">Due {sch.depositDue ? fmtDate(sch.depositDue) : 'on receipt of this invoice'}. Secures your stock with our supplier.</div></td><td className="r num font-extrabold">{gbp(sch.deposit)}</td><td className="r text-[13px] font-bold">{sch.depositOwed ? <span className="text-red">Unpaid</span> : <span className="text-good">Paid ✓</span>}</td></tr>
            <tr><td><b>Balance: owed {sch.balanceDue ? `by ${fmtDate(sch.balanceDue)}` : 'before dispatch'}</b><div className="text-[12px] text-ink2">Must be paid in cleared funds before the goods are dispatched or collected.</div></td><td className="r num font-extrabold">{gbp(sch.balance)}</td><td className="r text-[13px] font-bold">{sch.balanceOwed === 0 ? <span className="text-good">Paid ✓</span> : sch.balanceOwed < sch.balance ? <span>{gbp(sch.balanceOwed)} left</span> : <span className="text-ink2">Not yet due</span>}</td></tr>
          </tbody></table>
          <div className="border-t border-line bg-paper px-4 py-2 text-[13px] font-bold">Pay now: {nowDueLine(sch)}</div>
        </section>}
        {!s.vat_registered && <p className="mt-6 text-sm text-ink2">{s.legal_name} is not registered for VAT. No VAT has been charged.</p>}
        {d.owed > 0 && ((s as any).pay_account_no ? <section className="mt-6 rounded-xl border border-line p-4 text-sm"><div className="text-[12px] font-bold text-taupe">HOW TO PAY</div>
          <div className="mt-1">{sch?.nowDue && <>Bank transfer of <b>{gbp(sch.nowDue.amount)}</b> ({sch.nowDue.what.toLowerCase()}) </>}{!sch && 'Bank transfer '}to <b>{(s as any).pay_account_name || s.legal_name}</b> · Sort code <b>{(s as any).pay_sort_code}</b> · Account <b>{(s as any).pay_account_no}</b></div>
          <div className="text-ink2">Reference: <b>{d.invoice_no}</b>{!d.due_date && <> · Please pay within {(s as any).invoice_terms_days ?? 14} days</>}</div></section>
          : <p className="no-print mt-6 rounded-lg border-2 border-gold p-3 text-sm">Add your bank details in Settings so they print here.</p>)}
        {sch ? <section className="mt-6 rounded-xl bg-paper p-4 text-[13px] leading-relaxed">
          <b>Sold subject to our Conditions of Sale (page 2).</b> This is a pre-order. The deposit is owed now and is non-refundable except as set out in section 5; the balance is owed by the date shown and before dispatch. If the balance isn&apos;t paid on time we may cancel, keep the deposit and resell the goods. The goods remain the property of {s.legal_name} until paid for in full. Check the goods within 48 hours of delivery: visible shortages, damage or wrong items must be reported in writing with photos within that time (other faults within 14 days). You must not advertise the goods using a brand name or trade mark unless you have the legal right to do so (section 10). We sell to trade buyers only: by ordering you confirm you are buying for your business, not as a consumer. Paying this invoice confirms acceptance of these conditions.
        </section> : <section className="mt-6 rounded-xl bg-paper p-4"><div className="mb-2 text-[12px] font-bold text-taupe">TERMS OF SALE</div><Terms text={short} small /></section>}
        <p className="mt-3 text-sm text-ink2">Thank you for your business.</p>
        <footer className="mt-8 border-t border-line pt-3 text-[12px] text-taupe">{regLine}</footer>
      </article>
      {sch && <article className="print-card mt-6 break-before-page rounded-2xl border border-line bg-white p-8 sm:p-12">
        <div className="mb-4 flex items-baseline justify-between gap-4"><h2 className="text-lg font-extrabold">Conditions of Sale</h2><span className="text-[12px] text-taupe">{s.legal_name} · {d.invoice_no}</span></div>
        <Terms text={terms} small />
        <footer className="mt-6 border-t border-line pt-3 text-[11px] text-taupe">{regLine}</footer>
      </article>}
    </div>
  );
}
