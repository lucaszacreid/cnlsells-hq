import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings, stockPosition, deals } from '@/lib/finance';
import { gbp, pounds, toPence } from '@/lib/money';
import { addDays, addMonths, fmtDate, parse, today } from '@/lib/dates';
import { PageHeader, Card, Field, Stat, Badge } from '@/components/ui';
import { Submit } from '@/components/client';
import { CashChart } from '@/components/Charts';

export const dynamic = 'force-dynamic';

async function saveCash(f: FormData) {
  'use server';
  await requireUser('owner');
  await db()`update settings set cash_balance_pence = ${toPence(f.get('cash'))}, cash_balance_date = ${today()} where id = 1`;
  revalidatePath('/forecast');
}

export default async function Forecast({ searchParams }: { searchParams: Promise<{ w?: string; rev?: string; buy?: string }> }) {
  await requireUser('owner');
  const q = await searchParams;
  const s = await getSettings();
  const t = today();
  const sql = db();
  const since = addDays(t, -56);
  const [h] = await sql`select coalesce(sum(case when payout_pence > 0 then payout_pence else gross_pence - fees_pence - shipping_pence - refunds_pence end),0)::bigint inc from streams where date > ${since}`;
  const [l] = await sql`select coalesce(sum(pay_pence),0)::bigint t from shifts where date > ${since}`;
  const [wn] = await sql`select coalesce(sum(amount_pence),0)::bigint t from platform_payouts where date > ${since}`;
  const [b] = await sql`select coalesce(sum(amount_pence),0)::bigint t from invoice_payments where date > ${since}`;
  const avgIn = Math.round((Number(h.inc) + Number(wn.t)) / 8), avgLab = Math.round(Number(l.t) / 8), avgBuy = Math.round(Number(b.t) / 8);
  const weeks = Math.min(52, Math.max(4, Number(q.w) || 13));
  const weeklyIn = q.rev != null && q.rev !== '' ? toPence(q.rev) : avgIn;
  const weeklyBuy = q.buy != null && q.buy !== '' ? toPence(q.buy) : 0;

  const stock = await stockPosition();
  const overheads = await sql`select * from overheads where active`;
  const d0 = parse(t); const monday = addDays(t, -((d0.getUTCDay() + 6) % 7));
  const end = addDays(monday, weeks * 7);
  // expand overheads into dated payments
  const ohPay: { date: string; amt: number; name: string }[] = [];
  for (const o of overheads) {
    let d = o.next_due || t;
    for (let i = 0; i < 120 && d < end; i++) {
      if (d >= monday) ohPay.push({ date: d, amt: Number(o.amount_pence), name: o.name });
      d = o.frequency === 'weekly' ? addDays(d, 7) : o.frequency === 'quarterly' ? addMonths(d, 3) : o.frequency === 'yearly' ? addMonths(d, 12) : addMonths(d, 1);
    }
  }
  const invPay = stock.inv.filter(i => i.owed > 0).map(i => {
    const due = i.due_date || i.expected_date || t;
    return { date: due < monday ? monday : due, amt: i.owed, name: `${i.supplier}${i.invoice_no ? ' ' + i.invoice_no : ''}`, late: due < t };
  });
  const dealIn = (await deals(`d.status <> 'cancelled'`)).filter(d => d.owed > 0).map(d => {
    const due = d.due_date || addDays(d.date, 14);
    return { date: due < monday ? monday : due, amt: d.owed, name: `${d.customer} ${d.invoice_no}`, late: due < t };
  });
  let cash = Number(s.cash_balance_pence) || 0;
  const rows = Array.from({ length: weeks }, (_, k) => {
    const a = addDays(monday, k * 7), z = addDays(a, 6);
    const inv = invPay.filter(p => p.date >= a && p.date <= z), oh = ohPay.filter(p => p.date >= a && p.date <= z);
    const invT = inv.reduce((x, p) => x + p.amt, 0), ohT = oh.reduce((x, p) => x + p.amt, 0);
    const wIn = dealIn.filter(p => p.date >= a && p.date <= z).reduce((x, p) => x + p.amt, 0);
    const open = cash; cash = cash + weeklyIn + wIn - invT - ohT - avgLab - weeklyBuy;
    return { a, label: parse(a).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), open, inc: weeklyIn, wIn, invT, inv, ohT, lab: avgLab, buy: weeklyBuy, cash };
  });
  const low = rows.reduce((m, r) => (r.cash < m.cash ? r : m), rows[0]);
  const firstNeg = rows.find(r => r.cash < 0);

  return (
    <>
      <PageHeader title="Forecast" sub="Week-by-week cash: what's coming in from streams against every invoice, overhead and wage due. This is how you see a pre-order bill coming before it lands." />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Stat tone="dark" label={`Cash in ${weeks} weeks`} value={gbp(rows.at(-1)!.cash, { dp: false })} />
            <Stat label="Lowest point" value={gbp(low.cash, { dp: false })} tone={low.cash < 0 ? 'bad' : 'good'} sub={`week of ${fmtDate(low.a)}`} />
            <Stat label="Supplier bills in this period" value={gbp(invPay.filter(p => p.date < end).reduce((x, p) => x + p.amt, 0), { dp: false })} sub={`${invPay.filter(p => p.late).length} already overdue`} />
          </div>
          {firstNeg && <div className="rounded-2xl border-2 border-red bg-[#f9e2e0] p-4 font-semibold text-red">Cash goes below zero in the week of {fmtDate(firstNeg.a)}. Move a supplier payment, slow stock buying, or plan more streams before then.</div>}
          <Card title="Cash in the bank, week by week"><CashChart data={rows.map(r => ({ label: r.label, cash: r.cash }))} /></Card>
          <Card title="Week by week">
            <div className="overflow-x-auto"><table className="t">
              <thead><tr><th>Week of</th><th className="r">In (streams)</th><th className="r">Wholesale due</th><th className="r">Stock invoices</th><th className="r">Overheads</th><th className="r">Team</th><th className="r">New stock</th><th className="r">Cash at end</th></tr></thead>
              <tbody>{rows.map(r => (
                <tr key={r.a}><td className="whitespace-nowrap font-bold">{fmtDate(r.a)}</td><td className="r text-good">{gbp(r.inc, { dp: false })}</td><td className="r text-good">{r.wIn ? gbp(r.wIn, { dp: false }) : '—'}</td>
                  <td className="r">{r.invT ? <span title={r.inv.map(p => p.name).join(', ')} className="font-bold text-red">-{gbp(r.invT, { dp: false })}</span> : '—'}</td>
                  <td className="r">{r.ohT ? '-' + gbp(r.ohT, { dp: false }) : '—'}</td><td className="r">{r.lab ? '-' + gbp(r.lab, { dp: false }) : '—'}</td>
                  <td className="r">{r.buy ? '-' + gbp(r.buy, { dp: false }) : '—'}</td><td className={`r font-extrabold ${r.cash < 0 ? 'text-red' : ''}`}>{gbp(r.cash, { dp: false })}</td></tr>))}</tbody>
            </table></div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Cash in the bank today">
            <form action={saveCash} className="space-y-3">
              <Field label="Balance £"><input name="cash" inputMode="decimal" defaultValue={pounds(s.cash_balance_pence)} /></Field>
              <p className="text-[13px] text-taupe">Last updated {fmtDate(s.cash_balance_date)}. Update it whenever you check the bank.</p>
              <Submit className="w-full">Update balance</Submit>
            </form>
          </Card>
          <Card title="What if…">
            <form className="space-y-3">
              <Field label="Weeks ahead"><select name="w" defaultValue={String(weeks)}><option value="8">8</option><option value="13">13 (3 months)</option><option value="26">26 (6 months)</option><option value="52">52</option></select></Field>
              <Field label="Money in per week £"><input name="rev" inputMode="decimal" defaultValue={pounds(weeklyIn)} /></Field>
              <p className="-mt-2 text-[12px] text-taupe">Last 8 weeks averaged {gbp(avgIn)} a week.</p>
              <Field label="New stock buying per week £"><input name="buy" inputMode="decimal" defaultValue={weeklyBuy ? pounds(weeklyBuy) : ''} placeholder="0.00" /></Field>
              <p className="-mt-2 text-[12px] text-taupe">You paid suppliers {gbp(avgBuy)} a week on average recently. Bills you've already logged are included automatically.</p>
              <button className="min-h-11 w-full rounded-xl border-2 border-ink font-bold">Recalculate</button>
            </form>
          </Card>
          {dealIn.length > 0 && <Card title="Wholesale money due in">
            <ul className="space-y-2 text-sm">{dealIn.filter(p => p.date < end).sort((a, b) => a.date.localeCompare(b.date)).map((p, i) => (
              <li key={i} className="flex justify-between gap-2"><span>{p.name} {p.late && <Badge tone="bad">overdue</Badge>}</span><span className="num whitespace-nowrap">{fmtDate(p.date)} · <b>{gbp(p.amt, { dp: false })}</b></span></li>))}</ul>
          </Card>}
          <Card title="Bills in this forecast">
            <ul className="space-y-2 text-sm">{invPay.filter(p => p.date < end).sort((a, b) => a.date.localeCompare(b.date)).map((p, i) => (
              <li key={i} className="flex justify-between gap-2"><span>{p.name} {p.late && <Badge tone="bad">overdue</Badge>}</span><span className="num whitespace-nowrap">{fmtDate(p.date)} · <b>{gbp(p.amt, { dp: false })}</b></span></li>))}
              {invPay.length === 0 && <li className="text-taupe">No unpaid stock invoices.</li>}</ul>
          </Card>
        </div>
      </div>
    </>
  );
}
