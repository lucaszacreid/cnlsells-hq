import Link from 'next/link';
import { ACCOUNTANT, BRAND } from '@/lib/brand';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings, financialYear, invoices, BLENDED, vatCountdown } from '@/lib/finance';
import { gbp } from '@/lib/money';
import { addDays, addMonths, daysBetween, fmtDate, fmtMonth, monthEnd, monthStart, today } from '@/lib/dates';
import { Card, Field, Badge } from '@/components/ui';
import { Submit } from '@/components/client';
import { AovChart } from '@/components/Charts';
import { CustomerGlobe } from '@/components/CustomerGlobe';
import { YearReplay } from '@/components/YearReplay';
import { customerMap } from '@/lib/customerMap';

export const dynamic = 'force-dynamic';

async function saveFee(f: FormData) {
  'use server';
  await requireUser('owner');
  const v = String(f.get('fee') || '').replace(/[%\s]/g, '');
  await db()`update settings set fee_pct = ${v === '' ? null : Number(v) || 0} where id = 1`;
  revalidatePath('/numbers');
}

const p2 = (p: number) => gbp(Math.round(p));
// The trading name drives the film's badge ("CNL Sells" → CNL / SELLS); falls back to the HQ's own mark.
const brandMark = (name: string) => { const w = name.trim().split(/\s+/).filter(Boolean); return w.length ? { mark: w[0], sub: w.slice(1).join(' ') } : { mark: BRAND.mark, sub: BRAND.markSub }; };

export default async function Numbers({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requireUser('owner');
  const { p = 'all' } = await searchParams;
  const s = await getSettings();
  const t = today(), fy = financialYear(s, t);
  const R: Record<string, [string, string, string]> = {
    '30d': [addDays(t, -29), t, 'Last 30 days'], month: [monthStart(t), monthEnd(t), 'This month'],
    fy: [fy.start, fy.end, 'This financial year'], all: ['2000-01-01', '2999-12-31', 'All time'],
  };
  const [from, to, label] = R[p] ?? R.all;
  const sql = db();
  const [stock] = await sql`select coalesce(sum(total_pence),0)::bigint spent, coalesce(sum(units),0)::bigint units, count(*)::int n from stock_invoices where units > 0`;
  const streams = await sql`select id, date, title, items_sold, gross_pence, fees_pence, shipping_pence, refunds_pence from streams where date between ${from} and ${to} order by date`;
  const [w] = await sql`select coalesce(sum(total_pence - credit_used_pence),0)::bigint rev, coalesce(sum(units),0)::bigint units from wholesale_deals where status <> 'cancelled' and date between ${from} and ${to}`;
  const [e] = await sql`select coalesce(sum(amount_pence),0)::bigint t from expenses where date between ${from} and ${to}`;
  const [l] = await sql`select coalesce(sum(pay_pence),0)::bigint t from shifts where date between ${from} and ${to}`;
  const [sold] = await sql`select (select coalesce(sum(items_sold),0) from streams)::bigint + (select coalesce(sum(units),0) from wholesale_deals where status <> 'cancelled')::bigint n`;
  const [wn] = await sql`select case when exists (select 1 from streams where platform = 'whatnot') then 0 else (select coalesce(sum(amount_pence),0) from platform_payouts where platform = 'whatnot' and date between ${from} and ${to}) end::bigint t`;
  const [wnShows] = await sql`select coalesce(sum(gross_pence),0)::bigint t from streams where platform = 'whatnot' and date between ${from} and ${to}`;
  const [bl] = await sql.unsafe(`select ${BLENDED} b`);
  const inv = await invoices();
  const vat = await vatCountdown();
  // month-to-date and last-30-day run rate, all channels
  const ms = monthStart(t), me = monthEnd(t), d30 = addDays(t, -29);
  const [mtd] = await sql`select (select coalesce(sum(gross_pence),0) from streams where date between ${ms} and ${t})::bigint + (select coalesce(sum(amount_pence),0) from platform_payouts where date between ${ms} and ${t})::bigint + (select coalesce(sum(total_pence - credit_used_pence),0) from wholesale_deals where status <> 'cancelled' and date between ${ms} and ${t})::bigint rev,
    (select coalesce(sum(items_sold),0) from streams where date between ${ms} and ${t})::bigint items`;
  const [r30] = await sql`select (select coalesce(sum(gross_pence),0) from streams where date between ${d30} and ${t})::bigint + (select coalesce(sum(amount_pence),0) from platform_payouts where date between ${d30} and ${t})::bigint rev,
    (select coalesce(sum(items_sold),0) from streams where date between ${d30} and ${t})::bigint + (select coalesce(sum(units),0) from wholesale_deals where status <> 'cancelled' and deal_type <> 'broker' and date between ${d30} and ${t})::bigint items`;
  const soldByMonth = await sql`select m, sum(n)::int n from (select to_char(date,'YYYY-MM') m, items_sold n from streams union all select to_char(date,'YYYY-MM'), units from wholesale_deals where status <> 'cancelled' and deal_type <> 'broker') x where m >= ${addMonths(ms, -3).slice(0, 7)} group by m`;

  const N = (x: any) => Number(x) || 0;
  const spent = N(stock.spent), bought = N(stock.units), blended = N(bl?.b);
  const aRev = streams.reduce((a: number, x: any) => a + N(x.gross_pence), 0), aItems = streams.reduce((a: number, x: any) => a + N(x.items_sold), 0);
  const wRev = N(w.rev), wUnits = N(w.units), wnRev = N(wn.t);
  const streamAov0 = aItems ? aRev / aItems : 0;
  const wnItems = streamAov0 ? Math.round(wnRev / streamAov0) : 0; // Whatnot has no item counts: estimated from your TikTok average
  const rev = aRev + wRev + wnRev, items = aItems + wUnits + wnItems;
  // TikTok fees: actual rate from streams where the settlement has been entered, else the rate set below
  const withFees = streams.filter((x: any) => N(x.fees_pence) + N(x.shipping_pence) > 0);
  const feeBase = withFees.reduce((a: number, x: any) => a + N(x.gross_pence), 0);
  const feeActual = withFees.reduce((a: number, x: any) => a + N(x.fees_pence) + N(x.shipping_pence) + N(x.refunds_pence), 0);
  const feeRate = feeBase > 0 ? feeActual / feeBase : s.fee_pct != null ? Number(s.fee_pct) / 100 : 0;
  const feeSource = feeBase > 0 ? `from ${withFees.length} settlement${withFees.length > 1 ? 's' : ''} you've entered` : s.fee_pct != null ? 'your estimate' : 'not set';
  const fees = aRev * feeRate;
  const running = N(e.t) + N(l.t);
  const aov = items ? rev / items : 0, streamAov = aItems ? aRev / aItems : 0;
  const feePerItem = items ? fees / items : 0, runPerItem = items ? running / items : 0;
  const trueBe = blended + feePerItem + runPerItem;
  const margin = aov - trueBe;
  const profit = rev - items * blended - fees - running;
  const soldAll = N(sold.n), left = Math.max(0, bought - soldAll), leftValue = left * blended;
  // pre-orders, brokering and incoming stock
  const incoming = inv.filter(i => i.status !== 'received').sort((a, b) => (a.expected_date ?? '9999').localeCompare(b.expected_date ?? '9999'));
  const preOwed = incoming.reduce((a, i) => a + i.owed, 0);
  const brokeredRows = await sql`select ds.invoice_id, ds.units, d.total_pence - d.credit_used_pence net, coalesce((select sum(units) from deal_stock x where x.deal_id = d.id),0)::int du,
      coalesce((select sum(amount_pence) from deal_payments p where p.deal_id = d.id),0)::bigint paid
    from deal_stock ds join wholesale_deals d on d.id = ds.deal_id join stock_invoices si on si.id = ds.invoice_id where d.status <> 'cancelled' and si.status <> 'received'`;
  const share = (b: any, v: number) => Math.round(v * (b.du ? b.units / b.du : 1));
  const brokeredValue = brokeredRows.reduce((a: number, b: any) => a + share(b, N(b.net)), 0), brokeredToCollect = brokeredRows.reduce((a: number, b: any) => a + share(b, N(b.net) - N(b.paid)), 0);
  const brokeredUnits = brokeredRows.reduce((a: number, b: any) => a + N(b.units), 0);
  const incomingUnits = incoming.reduce((a, i) => a + i.remaining, 0);
  const netPreorderCash = preOwed - brokeredToCollect;
  const potRev = incomingUnits * streamAov, potProfit = incomingUnits * (streamAov - trueBe);
  // this month's projection from the last 30 days' pace
  const daysLeft = Math.max(0, daysBetween(t, me)), perDayRev = N(r30.rev) / 30, perDayItems = N(r30.items) / 30;
  const projRev = N(mtd.rev) + perDayRev * daysLeft, projItems = N(mtd.items) + perDayItems * daysLeft;
  const projProfit = projRev - projItems * trueBe;
  const daysOfStock = perDayItems > 0 ? Math.round(left / perDayItems) : null;
  // stock timeline: items sold per month (last 3 months) and arriving per month (next 4)
  const timeline = Array.from({ length: 8 }, (_, k) => {
    const m = addMonths(ms, k - 3).slice(0, 7);
    const arriving = incoming.filter(i => (i.expected_date ?? '').slice(0, 7) === m).reduce((a, i) => a + i.remaining, 0);
    const received = inv.filter(i => i.status === 'received' && (i.received_date ?? i.order_date).slice(0, 7) === m).reduce((a, i) => a + i.units, 0);
    return { m, sold: N(soldByMonth.find((r: any) => r.m === m)?.n), arriving, received, future: k > 3, now: k === 3 };
  });
  const tlMax = Math.max(1, ...timeline.map(x => Math.max(x.sold, x.arriving + x.received)));
  const headroom = trueBe ? (aov / trueBe - 1) * 100 : 0;
  const pct = (x: number) => (trueBe ? Math.min(100, (x / Math.max(aov, trueBe)) * 100) : 0);
  const chart = streams.filter((x: any) => N(x.items_sold) > 0).map((x: any) => ({
    label: new Date(x.date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }), aov: Math.round(N(x.gross_pence) / N(x.items_sold)), items: N(x.items_sold) }));

  const tab = (k: string) => <Link key={k} href={k === 'all' ? '/numbers' : `/numbers?p=${k}`} className={`rounded-full px-4 py-2 text-sm font-bold ${p === k ? 'bg-white text-ink' : 'bg-white/10 text-white hover:bg-white/20'}`}>{R[k][2]}</Link>;

  return (
    <>
      <section className="-mx-4 -mt-6 bg-ink px-4 pb-10 pt-8 text-white sm:-mx-6 sm:px-6 lg:-mx-10 lg:-mt-10 lg:px-10 lg:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="display text-5xl leading-none sm:text-7xl">The numbers</h1>
          <div className="flex flex-wrap gap-2">{Object.keys(R).map(tab)}</div>
        </div>
        <p className="mt-3 max-w-2xl text-taupe-l">{label}: TikTok, Whatnot and wholesale together. Stock is costed at your blended average across your stock invoices.</p>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <div className="text-sm font-semibold text-taupe-l">Revenue</div>
            <div className="display num text-[clamp(56px,10vw,120px)] leading-[.9]">{gbp(rev, { dp: false })}</div>
            <div className="mt-2 text-taupe-l">TikTok {gbp(aRev - N(wnShows.t), { dp: false })} · Whatnot {gbp(wnRev + N(wnShows.t), { dp: false })} · wholesale {gbp(wRev, { dp: false })} · {items.toLocaleString('en-GB')} items{wnItems ? ` (incl. ~${wnItems} est. Whatnot)` : ''}</div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white/10 p-4"><div className="text-sm text-taupe-l">Live AOV</div><div className="display num text-5xl">{p2(streamAov)}</div><div className="text-[13px] text-taupe-l">per item, TikTok + Whatnot shows</div></div>
            <div className="rounded-2xl bg-white/10 p-4"><div className="text-sm text-taupe-l">Overall AOV</div><div className="display num text-5xl">{p2(aov)}</div><div className="text-[13px] text-taupe-l">per item, incl. wholesale</div></div>
            <div className="rounded-2xl bg-gold/90 p-4 text-ink"><div className="text-sm font-semibold">Blended stock cost</div><div className="display num text-5xl">{p2(blended)}</div><div className="text-[13px]">per item · {bought.toLocaleString('en-GB')} bought{brokeredUnits ? ` (brokered lots costed separately)` : ''}</div></div>
            <div className="rounded-2xl bg-red p-4 text-white"><div className="text-sm font-semibold">Breakeven AOV</div><div className="display num text-5xl">{p2(trueBe)}</div><div className="text-[13px]">stock + fees + running costs</div></div>
          </div>
        </div>

        <div className="mt-10 rounded-2xl bg-white/5 p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="text-lg font-bold">Every item you sell</div>
            <div className={`display num text-3xl ${margin >= 0 ? 'text-[#7fd49b]' : 'text-[#ff8a80]'}`}>{margin >= 0 ? '+' : '−'}{p2(Math.abs(margin))} <span className="font-sans text-base not-italic normal-case">{margin >= 0 ? 'profit' : 'loss'} per item · {headroom >= 0 ? `${headroom.toFixed(0)}% above` : `${Math.abs(headroom).toFixed(0)}% below`} breakeven</span></div>
          </div>
          <div className="mt-4 space-y-2 text-sm">
            <div className="flex items-center gap-3"><span className="w-32 shrink-0 text-taupe-l">Selling at</span><div className="h-7 flex-1 rounded-full bg-white/10"><div className="flex h-full items-center justify-end rounded-full bg-white px-3 font-bold text-ink" style={{ width: `${Math.max(12, pct(aov))}%` }}>{p2(aov)}</div></div></div>
            <div className="flex items-center gap-3"><span className="w-32 shrink-0 text-taupe-l">Costs you</span><div className="flex h-7 flex-1 overflow-hidden rounded-full bg-white/10">
              <div className="flex h-full items-center bg-gold px-2 text-[12px] font-bold text-ink" style={{ width: `${pct(blended)}%` }} title="Stock">{pct(blended) > 12 && `stock ${p2(blended)}`}</div>
              <div className="flex h-full items-center bg-[#e07b39] px-2 text-[12px] font-bold text-ink" style={{ width: `${pct(feePerItem)}%` }} title="TikTok fees">{pct(feePerItem) > 12 && `fees ${p2(feePerItem)}`}</div>
              <div className="flex h-full items-center bg-red px-2 text-[12px] font-bold" style={{ width: `${pct(runPerItem)}%` }} title="Running costs">{pct(runPerItem) > 12 && `running ${p2(runPerItem)}`}</div>
            </div></div>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-taupe-l">
            <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-gold" />Stock {p2(blended)}</span>
            <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-[#e07b39]" />TikTok fees {p2(feePerItem)} ({(feeRate * 100).toFixed(1)}%, {feeSource})</span>
            <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-red" />Running costs {p2(runPerItem)} (expenses + team ÷ items)</span>
          </div>
        </div>
      </section>
      {await (async () => {
        const map = await customerMap();
        const now = new Date(), year = now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
        const y0 = `${year}-01-01`, y1 = `${year + 1}-01-01`;
        const sql = db();
        const rows = await sql`select date::text d, sum(case when coalesce(parcels,0) > 0 then parcels else coalesce(items_sold,0) end)::int n from streams where date >= ${y0} and date < ${y1} group by date order by date`;
        const curve = rows.map((r: any) => [String(r.d), Number(r.n)] as [string, number]);
        const ords = await sql`select extract(epoch from at)::bigint ts, outcode from area_orders where at >= ${y0} and at < ${y1}
          union all select extract(epoch from created_at)::bigint, outcode from live_orders where outcode is not null and created_at >= ${y0} and created_at < ${y1} and order_id not in (select order_id from area_orders)`.catch(() => [] as any[]);
        const orders = ords.map((r: any) => [Number(r.ts), String(r.outcode)] as [number, string]);
        const ds = map.districts.filter(d => d.f >= y0 && d.f < y1);
        return <>
          <CustomerGlobe {...map} />
          {ds.length > 0 && <YearReplay districts={ds} orders={orders} curve={curve} year={year} handle={String((s as any).tiktok_account || '')}
            sales={ds.reduce((a, d) => a + d.s, 0)} brand={brandMark(String((s as any).business_name || ''))} />}
        </>;
      })()}

      <section className="mt-8 overflow-hidden rounded-3xl border-2 border-ink bg-white">
        <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className={`p-6 sm:p-8 ${vat.crossed ? 'bg-red text-white' : 'bg-gold text-ink'}`}>
            <div className="text-sm font-bold uppercase tracking-wide">VAT threshold countdown</div>
            {vat.crossed ? <>
              <div className="display mt-2 text-[clamp(48px,8vw,96px)] leading-[.9]">Over £90k</div>
              <p className="mt-3 text-[15px]">Rolling 12-month sales are {gbp(vat.rolling, { dp: false })}. You must register for VAT within 30 days of the end of the month you went over. Speak to {ACCOUNTANT} now.</p>
            </> : <>
              <div className="display num mt-2 text-[clamp(48px,8vw,96px)] leading-[.9]">{gbp(vat.remaining, { dp: false })}</div>
              <div className="mt-1 text-lg font-bold">to go before you must register</div>
              <div className="mt-5 flex items-end gap-3">
                <div className="display num text-6xl leading-none">{vat.daysLeft ?? '—'}</div>
                <div className="pb-1 text-[15px] font-semibold leading-tight">{vat.daysLeft != null ? <>days to go, around {fmtDate(vat.when!)}<br /><span className="font-normal">{vat.basis === 'recent' ? "at your last 30 days' pace" : 'at your average pace so far'}</span></> : <>not on course to reach it<br />in the next 3 years</>}</div>
              </div>
            </>}
            <div className="mt-6">
              <div className="relative h-5 overflow-hidden rounded-full bg-black/15"><div className={`h-full rounded-full ${vat.crossed ? 'bg-white' : 'bg-ink'}`} style={{ width: `${Math.min(100, vat.pct * 100)}%` }} /></div>
              <div className="mt-1 flex justify-between text-[13px] font-semibold"><span>{gbp(vat.rolling, { dp: false })} in the last 12 months</span><span>{Math.round(vat.pct * 100)}% of £90,000</span></div>
            </div>
          </div>
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2"><div className="text-sm font-semibold text-taupe">Rolling 12-month sales: last year, then projected at {gbp(vat.perMonth, { dp: false })} a month</div>
              <div className="flex gap-3 text-[12px] text-taupe"><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-ink align-middle" />actual</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-taupe-l align-middle" />projected</span></div></div>
            {(() => { const all = [...vat.past, ...vat.future]; const top = Math.max(9_000_000, ...all.map(x => x.rolling)) * 1.05; return <>
              <div className="relative mt-4 h-48">
                <div className="absolute inset-x-0 z-10 border-t-2 border-dashed border-red" style={{ bottom: `${(9_000_000 / top) * 100}%` }}><span className="absolute -top-5 left-0 bg-white px-1 text-[11px] font-bold text-red">£90k: must register</span></div>
                <div className="flex h-full items-end gap-[3px]">{all.map((x, i) => (
                  <div key={x.month} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${x.label}: ${gbp(x.rolling, { dp: false })}${x.projected ? ' (projected)' : ''}`}>
                    <div className={`rounded-t-sm ${x.rolling >= 9_000_000 ? 'bg-red' : x.projected ? 'bg-taupe-l' : 'bg-ink'} ${i === vat.past.length - 1 ? 'ring-2 ring-gold' : ''}`} style={{ height: `${Math.max(1, (x.rolling / top) * 100)}%` }} />
                  </div>))}</div>
              </div>
              <div className="mt-1 flex gap-[3px]">{all.map((x, i) => <div key={x.month} className={`min-w-0 flex-1 text-center text-[10px] ${i === vat.past.length - 1 ? 'font-bold text-ink' : 'text-taupe'}`}>{i === vat.past.length - 1 ? 'Now' : i % 3 === 0 && Math.abs(i - (vat.past.length - 1)) > 1 ? x.label : ''}</div>)}</div>
            </>; })()}
            <ul className="mt-5 space-y-2 text-[14px] text-ink2">
              <li><b className="text-ink">How it works:</b> HMRC looks at your sales over any rolling 12 months. Each month, that month's sales are added and the month from a year ago drops off.</li>
              <li><b className="text-ink">Two paces:</b> at your last 30 days ({gbp(vat.perDay30 * 30.4, { dp: false })} a month) you'd use up the remaining {gbp(vat.remaining, { dp: false })} in about <b className="text-ink">{vat.daysAtPace ?? '—'} days</b>; at your average pace so far ({gbp(vat.perMonth, { dp: false })} a month) you'd cross {vat.crossMonth ? <>in <b className="text-ink">{fmtMonth(vat.crossMonth)}</b></> : <b className="text-ink">not within 3 years</b>}. Averaging under {gbp(vat.safeMonthly, { dp: false })} a month over any 12 keeps you below it.</li>
              <li><b className="text-ink">If you go over:</b> tell HMRC within 30 days of the end of the month you went over, and charge VAT from the first day of the month after that. Separately, if you expect more than £90k in the next 30 days alone (a huge wholesale deal), you must register straight away.</li>
              <li><b className="text-ink">When you register,</b> VAT is charged on standard-rated sales: about a sixth of the price goes to HMRC (children's clothes are usually zero-rated). On {gbp(vat.perMonth, { dp: false })} a month that could be up to {gbp(vat.perMonth / 6, { dp: false })} a month, so plan prices with ' + ACCOUNTANT + ' before you reach it.</li>
            </ul>
            <p className="mt-3 text-[12px] text-taupe">Counts TikTok and Whatnot sales (GMV) and wholesale deals. If Whatnot only has payouts imported (not shows), those are used, which slightly understates sales. Not tax advice: check the figure with {ACCOUNTANT} as you get close.</p>
          </div>
        </div>
      </section>

      <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Big label="Estimated profit" value={gbp(profit, { dp: false })} tone={profit >= 0 ? 'good' : 'bad'} sub="revenue − stock − fees − running costs" />
        <Big label="Stock bought (all time)" value={gbp(spent, { dp: false })} sub={`${bought.toLocaleString('en-GB')} items · ${stock.n} invoices`} />
        <Big label="Items left (estimate)" value={left.toLocaleString('en-GB')} sub={`worth ${gbp(leftValue, { dp: false })} at cost`} />
        <Big label="Running costs" value={gbp(running, { dp: false })} sub={`expenses ${gbp(N(e.t), { dp: false })} · team ${gbp(N(l.t), { dp: false })}`} />
      </div>

      <section className="mt-8 grid gap-6 xl:grid-cols-2">
        <div className="rounded-3xl bg-ink p-6 text-white">
          <div className="text-sm font-semibold text-taupe-l">{fmtMonth(t)}: projected</div>
          <div className="display num mt-1 text-[clamp(44px,7vw,80px)] leading-none">{gbp(projRev, { dp: false })}</div>
          <div className="mt-2 text-taupe-l">{gbp(N(mtd.rev), { dp: false })} so far + {daysLeft} days at your last-30-day pace ({gbp(perDayRev, { dp: false })}/day)</div>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-white/10 p-3"><div className="text-[12px] text-taupe-l">Items</div><div className="num text-2xl font-extrabold">{Math.round(projItems).toLocaleString('en-GB')}</div></div>
            <div className="rounded-2xl bg-white/10 p-3"><div className="text-[12px] text-taupe-l">Profit</div><div className={`num text-2xl font-extrabold ${projProfit >= 0 ? 'text-[#7fd49b]' : 'text-[#ff8a80]'}`}>{gbp(projProfit, { dp: false })}</div></div>
            <div className="rounded-2xl bg-white/10 p-3"><div className="text-[12px] text-taupe-l">Stock lasts</div><div className="num text-2xl font-extrabold">{daysOfStock == null ? '—' : `${daysOfStock} days`}</div></div>
          </div>
          <p className="mt-3 text-[12px] text-taupe-l">Profit = projected revenue − items × breakeven ({p2(trueBe)}). Stock lasts = items on hand ÷ items sold per day.</p>
        </div>
        <div className="rounded-3xl border-2 border-ink bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-2"><div className="text-sm font-semibold text-taupe">Pre-orders: money still to pay</div><Link href="/stock?f=incoming" className="text-sm font-bold underline">See pre-orders</Link></div>
          <div className="display num mt-1 text-[clamp(44px,7vw,80px)] leading-none text-red">{gbp(preOwed, { dp: false })}</div>
          <div className="mt-4 space-y-2 text-[15px]">
            <div className="flex justify-between gap-3"><span>Brokered sales covering pre-orders</span><b className="num text-good">{gbp(brokeredValue, { dp: false })}</b></div>
            <div className="flex justify-between gap-3"><span>…still to collect from those buyers</span><b className="num">{gbp(brokeredToCollect, { dp: false })}</b></div>
            <div className="flex justify-between gap-3 border-t border-line pt-2 font-extrabold"><span>Cash you need to find</span><span className="num">{gbp(Math.max(0, netPreorderCash), { dp: false })}</span></div>
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-paper p-3"><div className="text-[12px] text-taupe">Items coming to you</div><div className="num text-2xl font-extrabold">{incomingUnits.toLocaleString('en-GB')}</div><div className="text-[12px] text-ink2">{brokeredUnits ? `after ${brokeredUnits} brokered` : 'none brokered'}</div></div>
            <div className="rounded-2xl bg-paper p-3"><div className="text-[12px] text-taupe">Could sell for</div><div className="num text-2xl font-extrabold">{gbp(potRev, { dp: false })}</div><div className={`text-[12px] font-bold ${potProfit >= 0 ? 'text-good' : 'text-red'}`}>{gbp(potProfit, { dp: false })} profit at {p2(streamAov)} AOV</div></div>
          </div>
        </div>
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Stock sold vs stock coming">
          <div className="flex h-56 items-end gap-2 sm:gap-3">{timeline.map(x => (
            <div key={x.m} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <div className="flex h-full w-full items-end justify-center gap-1">
                <div className="w-1/2 rounded-t-md bg-ink" style={{ height: `${(x.sold / tlMax) * 100}%` }} title={`${x.sold} sold`} />
                <div className="flex h-full w-1/2 flex-col justify-end"><div className="rounded-t-md bg-gold" style={{ height: `${(x.arriving / tlMax) * 100}%` }} title={`${x.arriving} arriving`} /><div className="bg-taupe-l" style={{ height: `${(x.received / tlMax) * 100}%` }} title={`${x.received} received`} /></div>
              </div>
              <div className={`text-[12px] ${x.now ? 'font-extrabold' : 'text-taupe'}`}>{new Date(x.m + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}</div>
            </div>))}</div>
          <div className="mt-3 flex flex-wrap gap-4 text-[13px]"><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-ink" />Items sold</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-taupe-l" />Stock received</span><span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-gold" />Stock due to arrive</span></div>
        </Card>
        <Card title="Arriving">
          {incoming.length === 0 ? <p className="text-sm text-ink2">No stock on order. <Link href="/stock/new" className="underline">Add a pre-order</Link>.</p> : (
            <ul className="divide-y divide-line">{incoming.map(i => (
              <li key={i.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0"><Link href={`/stock/${i.id}`} className="font-bold hover:underline">{i.supplier}</Link><div className="truncate text-[13px] text-taupe">{i.remaining} items{i.allocated ? ` · ${i.allocated} brokered` : ''} · {i.description}</div></div>
                <div className="shrink-0 text-right"><div className="font-extrabold">{i.expected_date ? fmtDate(i.expected_date) : 'date tbc'}</div><div className={`text-[13px] ${i.owed ? 'font-bold text-red' : 'text-good'}`}>{i.owed ? `${gbp(i.owed, { dp: false })} to pay${i.due_date ? ' by ' + fmtDate(i.due_date) : ''}` : 'paid'}</div></div>
              </li>))}</ul>)}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="Average per item, stream by stream">
          {chart.length ? <AovChart data={chart} stockBe={Math.round(blended)} trueBe={Math.round(trueBe)} /> : <p className="text-sm text-ink2">No streams in this period. <Link href="/sales/import" className="underline">Import your TikTok LIVE data</Link>.</p>}
        </Card>
        <Card title="TikTok fee rate">
          <p className="text-sm text-ink2">{feeBase > 0 ? <>Worked out from the fees and shipping on {withFees.length} stream{withFees.length > 1 ? 's' : ''} you've entered from settlements: <b>{(feeRate * 100).toFixed(1)}%</b> of sales.</> : 'No settlements entered yet, so fees use the estimate below. Enter fees on a stream from its settlement and the real rate takes over automatically.'}</p>
          <form action={saveFee} className="mt-4 flex items-end gap-3">
            <Field label="Estimate if no settlements (% of sales)" className="flex-1"><input name="fee" inputMode="decimal" defaultValue={s.fee_pct ?? ''} placeholder="e.g. your fees ÷ sales" /></Field>
            <Submit variant="light">Save</Submit>
          </form>
          {bought === 0 && <p className="mt-4 rounded-lg bg-[#fbefcf] p-3 text-sm font-semibold text-[#8a6200]">Add your stock invoices with the number of items in each so the blended cost can be worked out. <Link href="/stock/new" className="underline">Add one</Link></p>}
        </Card>
      </div>

      <Card title="Streams" className="mt-6">
        {streams.length === 0 ? <p className="text-sm text-ink2">No streams in this period.</p> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Date</th><th>Stream</th><th className="r">Items</th><th className="r">Revenue</th><th className="r">Avg per item</th><th className="r">vs breakeven</th><th className="r">Est. profit</th></tr></thead>
            <tbody>{[...streams].reverse().map((x: any) => {
              const it = N(x.items_sold), g = N(x.gross_pence), a = it ? g / it : 0;
              const f = N(x.fees_pence) + N(x.shipping_pence) > 0 ? N(x.fees_pence) + N(x.shipping_pence) + N(x.refunds_pence) : g * feeRate;
              const pr = g - f - it * blended - it * runPerItem;
              return <tr key={x.id}><td className="whitespace-nowrap"><Link href={`/sales/${x.id}`} className="font-bold hover:underline">{fmtDate(x.date)}</Link></td><td>{x.title}</td><td className="r">{it}</td><td className="r">{gbp(g)}</td>
                <td className="r font-bold">{it ? p2(a) : '—'}</td><td className="r">{it ? <Badge tone={a >= trueBe ? 'good' : 'bad'}>{a >= trueBe ? '+' : '−'}{p2(Math.abs(a - trueBe))}</Badge> : '—'}</td>
                <td className={`r font-bold ${pr < 0 ? 'text-red' : 'text-good'}`}>{gbp(pr)}</td></tr>;
            })}</tbody>
          </table></div>)}
        <p className="mt-3 text-[12px] text-taupe">Estimated profit per stream = revenue − fees − items × (blended stock cost + running costs per item). Revenue is TikTok's sales figure until you enter the settlement.</p>
      </Card>
    </>
  );
}

function Big({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5">
      <div className="text-[13px] font-semibold text-taupe">{label}</div>
      <div className={`display num mt-1 text-[clamp(30px,4vw,44px)] leading-none ${tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-red' : ''}`}>{value}</div>
      {sub && <div className="mt-2 text-[13px] text-ink2">{sub}</div>}
    </div>
  );
}
