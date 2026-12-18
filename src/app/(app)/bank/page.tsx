import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { ACADEMY } from '@/lib/mode';
import { PageHeader, Card, Stat, Grid, Empty, Badge } from '@/components/ui';
import { BankImport, CatSelect, RecordAll } from '@/components/BankBits';
import { ConfirmDelete } from '@/components/client';
import { gbp } from '@/lib/money';
import { fmtDate, fmtMonth, addMonths } from '@/lib/dates';
import { EXPENSE_CATEGORIES } from '@/lib/categories';
import { importBank, setCategory, recordTxn, recordAll, undoTxn, deleteAllBank, fixMisread, addExpected, removeExpected, markExpectedReceived } from './actions';
import { Field } from '@/components/ui';
import { Submit, ConfirmDelete as Del } from '@/components/client';
import { MISREAD } from '@/lib/bankRules';
import { FixMisread } from '@/components/BankBits';

export const dynamic = 'force-dynamic';

const SIMPLE: Record<string, string> = { tiktok: 'TikTok payout', whatnot: 'Whatnot payout', wnew: 'Wholesale sale (new customer)', tax: 'HMRC / tax', transfer: 'Transfer between my accounts', director: 'Director money in/out', personal: 'Personal (food, drink, own use)', cash: 'Cash withdrawal', stockpay: 'Stock payment (invoice not in HQ yet)', teamnew: 'Team pay (new person)', refund: 'Refund', other_in: 'Other money in', ignore: 'Ignore' };

export default async function Bank({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  await requireUser('owner');
  const show = (await searchParams).show || 'new';
  const sql = db();
  const [sum] = await sql`select count(*)::int n, min(date) first, max(date) last,
    coalesce(sum(amount_pence) filter (where amount_pence > 0),0)::bigint inn, coalesce(-sum(amount_pence) filter (where amount_pence < 0),0)::bigint out,
    count(*) filter (where status = 'new')::int todo, count(*) filter (where status = 'new' and category <> '')::int ready from bank_txns`;
  const [mis] = await sql.unsafe(`select count(*)::int n from bank_txns where ${MISREAD}`);
  const noinv = await sql`select min(trim(substring(description from '^To ([^•]+)'))) sup, sum(substring(note from 'noinvoice:([0-9]+)')::bigint)::bigint t from bank_txns where note like '%noinvoice:%' group by substring(note from 'sup:([a-z0-9]+);')`;
  const expected = await sql`select * from expected_receipts where status = 'expected' or date > current_date - 14 order by status, date`;
  const [bal] = await sql`select date, balance_pence from bank_txns where balance_pence is not null order by date desc, id desc limit 1`;
  const months = await sql`select to_char(date,'YYYY-MM') m, coalesce(sum(amount_pence) filter (where amount_pence > 0),0)::bigint inn, coalesce(-sum(amount_pence) filter (where amount_pence < 0),0)::bigint out, count(*)::int n from bank_txns group by 1 order by 1`;
  const cats = await sql`select category, sum(amount_pence)::bigint t, count(*)::int n from bank_txns where category <> '' group by 1 order by abs(sum(amount_pence)) desc`;
  const rows = await sql`select * from bank_txns ${show === 'all' ? sql`` : sql`where status = ${show}`} order by date desc, id desc limit 400`;
  const suppliers = await sql`select id, supplier, order_date date, invoice_no from stock_invoices order by order_date desc limit 200`;
  const customers = await sql`select id, name from customers order by name`;
  const people = await sql`select id, name from people order by name`;
  const overheads = await sql`select id, name from overheads where active order by name`;

  const otherGroup = { group: 'Other', items: [{ value: 'tax', label: SIMPLE.tax }, { value: 'director', label: SIMPLE.director }, { value: 'personal', label: SIMPLE.personal }, { value: 'cash', label: SIMPLE.cash }, { value: 'transfer', label: SIMPLE.transfer }, { value: 'ignore', label: SIMPLE.ignore }] };
  const kids = ACADEMY ? await sql`select p.id, p.first_name, p.last_name, p.parent_name from players p where p.status <> 'left' or exists (select 1 from player_fees f where f.player_id = p.id and f.paid_pence < f.amount_pence) order by p.first_name, p.last_name` : [];
  const academyOptions = [
    { group: 'Fees paid (money in)', items: kids.map((k: any) => ({ value: `fee:${k.id}`, label: `Fees: ${k.first_name} ${k.last_name || ''}${k.parent_name ? ` (${k.parent_name})` : ''}`.replace(/\s+\(/, ' (') })) },
    { group: 'Regular costs', items: overheads.map((o: any) => ({ value: `oh:${o.id}`, label: o.name })) },
    { group: 'Coach pay', items: [...people.map((p: any) => ({ value: `team:${p.id}`, label: p.name })), { value: 'teamnew', label: SIMPLE.teamnew }] },
    { group: 'Expenses', items: EXPENSE_CATEGORIES.map(c => ({ value: `exp:${c}`, label: c })) },
  ];
  const options = ACADEMY ? [...academyOptions, otherGroup] : [
    { group: 'Money in', items: [{ value: 'tiktok', label: SIMPLE.tiktok }, { value: 'whatnot', label: SIMPLE.whatnot }, { value: 'wnew', label: SIMPLE.wnew }, ...customers.map((c: any) => ({ value: `cust:${c.id}`, label: `Wholesale: ${c.name}` })), { value: 'refund', label: SIMPLE.refund }, { value: 'other_in', label: SIMPLE.other_in }] },
    { group: 'Stock (paying an invoice)', items: [{ value: 'stockpay', label: SIMPLE.stockpay }, ...suppliers.map((s: any) => ({ value: `stock:${s.id}`, label: `${s.supplier} ${s.invoice_no ? '#' + s.invoice_no : ''} (${fmtDate(s.date)})` }))] },
    { group: 'Regular costs', items: overheads.map((o: any) => ({ value: `oh:${o.id}`, label: o.name })) },
    { group: 'Team pay', items: [...people.map((p: any) => ({ value: `team:${p.id}`, label: p.name })), { value: 'teamnew', label: SIMPLE.teamnew }] },
    { group: 'Expenses', items: EXPENSE_CATEGORIES.map(c => ({ value: `exp:${c}`, label: c })) },
    otherGroup,
  ];
  const labels = new Map(options.flatMap(g => g.items.map(i => [i.value, i.label] as const)));
  const label = (c: string) => labels.get(c) || (c.startsWith('exp:') ? c.slice(4) : c ? c : 'Not sorted');

  // months with no lines between the first and last statement date = probably a missing statement
  const gaps: string[] = [];
  if (sum.first) { const have = new Set(months.map((m: any) => m.m)); for (let m = sum.first.slice(0, 7) + '-01'; m <= sum.last; m = addMonths(m, 1)) if (!have.has(m.slice(0, 7))) gaps.push(m); }

  return (
    <>
      <PageHeader title="Bank" sub="Bring in every business bank statement since the account opened. Each line is sorted for you (stock, costs, payouts, team pay) and, once you record it, it feeds the profit numbers without double counting what's already here." />
      <Card title="Add a statement"><BankImport save={importBank} /></Card>

      <Card className="mt-6" title="Money expected in">
        {expected.length > 0 && <ul className="mb-4 divide-y divide-line rounded-xl border border-line">{expected.map((e: any) => (
          <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
            <span><b>{fmtDate(e.date)}</b> · {e.source || 'Payment'}{e.note && <span className="text-taupe"> · {e.note}</span>}</span>
            <span className="flex items-center gap-3"><b className="num">{gbp(e.amount_pence)}</b>{e.status === 'received' ? <Badge tone="good">Arrived</Badge> : <><form action={markExpectedReceived.bind(null, e.id)}><button className="text-[12px] font-bold underline">Arrived</button></form><Del label="×" message="Remove this?" action={removeExpected.bind(null, e.id)} /></>}</span></li>))}</ul>}
        <form action={addExpected} className="grid gap-3 sm:grid-cols-[150px_120px_1fr_1fr_auto] sm:items-end">
          <Field label="Date"><input type="date" name="date" required /></Field>
          <Field label="£"><input name="amount" inputMode="decimal" required /></Field>
          <Field label="From"><input name="source" placeholder="e.g. TikTok payout" /></Field>
          <Field label="Note"><input name="note" /></Field>
          <Submit variant="light">Add</Submit>
        </form>
        <p className="mt-2 text-[13px] text-taupe">Shows on the dashboard until it lands. When you import a statement with a matching amount, it's ticked off automatically.</p>
      </Card>

      {mis.n > 0 && <div className="mt-6 rounded-2xl border-2 border-red bg-red/5 p-5"><div className="text-[17px] font-bold">{mis.n} lines from an earlier PDF upload were misread</div>
        <p className="mt-1 text-[15px] text-ink2">Amounts over £1,000 lost their first digit and fees came in as separate lines. Fixing removes those lines and anything they recorded, keeps your choices (team, regular costs, wholesale customers) on the correct lines, and leaves the correct lines ready to record.</p>
        <div className="mt-3"><FixMisread action={fixMisread} /></div></div>}
      {sum.n > 0 ? <>
        <div className="mt-6"><Grid>
          <Stat label="Statements cover" value={<span className="text-[22px]">{fmtDate(sum.first)} – {fmtDate(sum.last)}</span>} sub={`${sum.n} transactions`} />
          <Stat label="Money in" value={gbp(sum.inn, { dp: false })} tone="good" />
          <Stat label="Money out" value={gbp(sum.out, { dp: false })} />
          <Stat label="Bank balance" value={bal ? gbp(bal.balance_pence, { dp: false }) : '—'} sub={bal ? `on ${fmtDate(bal.date)}` : 'no balance column in the statement'} tone="dark" />
        </Grid></div>
        {noinv.length > 0 && <div className="mt-4 rounded-2xl border-2 border-gold bg-gold/10 p-4 text-[15px]"><b>Stock paid with no invoice in the HQ:</b> {noinv.map((n: any) => `${n.sup} ${gbp(n.t)}`).join(' · ')}. Upload those invoices in Stock & invoices so the units and cost are counted.</div>}
        {gaps.length > 0 && <div className="mt-4 rounded-2xl border-2 border-gold bg-gold/10 p-4 text-[15px]"><b>Missing months?</b> No transactions for {gaps.map(g => fmtMonth(g)).join(', ')}. If the account was used then, add that statement too.</div>}

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <Card title="Where the money went (sorted lines)">
            {cats.length ? <table className="t w-full"><tbody>{cats.map((c: any) => <tr key={c.category}><td>{label(c.category)}</td><td className="text-taupe">{c.n}</td><td className={`num text-right ${c.t > 0 ? 'text-good' : ''}`}>{gbp(c.t)}</td></tr>)}</tbody></table> : <Empty>Nothing sorted yet.</Empty>}
          </Card>
          <Card title="Month by month">
            <div className="max-h-96 overflow-auto"><table className="t w-full"><thead><tr><th>Month</th><th className="text-right">In</th><th className="text-right">Out</th><th className="text-right">Net</th></tr></thead><tbody>
              {months.map((m: any) => <tr key={m.m}><td>{fmtMonth(m.m + '-01')}</td><td className="num text-right text-good">{gbp(m.inn, { dp: false })}</td><td className="num text-right">{gbp(m.out, { dp: false })}</td><td className={`num text-right font-bold ${m.inn - m.out < 0 ? 'text-red' : ''}`}>{gbp(m.inn - m.out, { dp: false })}</td></tr>)}
            </tbody></table></div>
          </Card>
        </div>

        <Card className="mt-6" title="Transactions" actions={<RecordAll action={recordAll} count={show === 'new' ? sum.ready : 0} />}>
          <div className="mb-4 flex flex-wrap gap-2 text-[14px] font-semibold">
            {[['new', `To sort (${sum.todo})`], ['recorded', 'Recorded'], ['ignored', 'Ignored'], ['all', 'All']].map(([k, l]) =>
              <Link key={k} href={`/bank?show=${k}`} className={`rounded-full px-3 py-1.5 ${show === k ? 'bg-ink text-white' : 'bg-paper text-ink2'}`}>{l}</Link>)}
          </div>
          {show === 'new' && sum.todo > 0 && <p className="mb-3 text-[14px] text-taupe">Lines already sorted by a guess are ready to record. Pick a category for the gold ones, then press Record (or Record all). If an expense or payment is already in the HQ with the same amount and date, it is linked instead of added again.</p>}
          {rows.length ? <div className="overflow-x-auto"><table className="t w-full min-w-[720px]"><thead><tr><th>Date</th><th>Description</th><th className="text-right">Amount</th><th>What it is</th><th></th></tr></thead><tbody>
            {rows.map((r: any) => <tr key={r.id}>
              <td className="whitespace-nowrap">{fmtDate(r.date)}</td>
              <td className="text-[14px]">{r.description}{r.note && r.status === 'new' && <div className="text-[12px] text-taupe">Guess: {r.note}</div>}</td>
              <td className={`num whitespace-nowrap text-right font-semibold ${r.amount_pence > 0 ? 'text-good' : ''}`}>{gbp(r.amount_pence)}</td>
              <td>{r.status === 'new' ? <CatSelect id={r.id} value={r.category} options={options} action={setCategory} /> : <span className="text-[14px]">{label(r.category)} {r.status === 'ignored' ? <Badge>ignored</Badge> : <Badge tone="good">{r.link_id ? 'recorded' : 'sorted'}</Badge>}</span>}</td>
              <td className="whitespace-nowrap text-right">{r.status === 'new'
                ? (r.category ? <form action={recordTxn.bind(null, r.id)}><button className="rounded-lg bg-ink px-3 py-1.5 text-[13px] font-bold text-white">Record</button></form> : null)
                : <form action={undoTxn.bind(null, r.id)}><button className="text-[13px] font-semibold text-taupe underline">Undo</button></form>}</td>
            </tr>)}
          </tbody></table></div> : <Empty>{show === 'new' ? 'Everything is sorted.' : 'Nothing here.'}</Empty>}
          {rows.length === 400 && <p className="mt-2 text-[13px] text-taupe">Showing the latest 400.</p>}
        </Card>
        {sum.n > 0 && sum.todo === sum.n && <div className="mt-4"><ConfirmDelete action={deleteAllBank} label="Clear all imported bank lines" message="Remove every imported bank line so you can import again? Nothing has been recorded yet." /></div>}
      </> : <div className="mt-6"><Empty>No statements yet. Download a CSV from your business banking app (usually under Statements or Export) for the whole period since the account opened, and upload it above.</Empty></div>}
    </>
  );
}
