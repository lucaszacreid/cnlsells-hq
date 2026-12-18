import Link from 'next/link';
import { ACCOUNTANT } from '@/lib/brand';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/finance';
import { deadlines, type Deadline } from '@/lib/deadlines';
import { daysBetween, fmtDate, today, addDays } from '@/lib/dates';
import { PageHeader, Card, Field, Badge } from '@/components/ui';
import { Submit } from '@/components/client';

export const dynamic = 'force-dynamic';

async function toggle(d: { key: string; id?: number; done: boolean }) {
  'use server';
  await requireUser('owner');
  const sql = db();
  if (d.id) await sql`update custom_deadlines set done = ${!d.done} where id = ${d.id}`;
  else if (d.done) await sql`delete from deadlines_done where key = ${d.key}`;
  else await sql`insert into deadlines_done (key) values (${d.key}) on conflict do nothing`;
  revalidatePath('/', 'layout');
}
async function addCustom(f: FormData) {
  'use server';
  await requireUser('owner');
  await db()`insert into custom_deadlines (title, date, notes) values (${String(f.get('title'))}, ${String(f.get('date'))}, ${String(f.get('notes') || '')})`;
  revalidatePath('/', 'layout');
}
const KIND: Record<string, [string, 'dark' | 'plain' | 'warn' | 'bad' | 'good']> = { hmrc: ['HMRC', 'dark'], ch: ['Companies House', 'plain'], vat: ['VAT', 'bad'], internal: ['Your books', 'good'], custom: ['Custom', 'warn'] };

export default async function Deadlines() {
  await requireUser('owner');
  const s = await getSettings();
  const all = await deadlines(s);
  const t = today();
  const groups: [string, Deadline[]][] = [
    ['Overdue', all.filter(d => !d.done && d.date < t)],
    ['Next 90 days', all.filter(d => !d.done && d.date >= t && d.date <= addDays(t, 90))],
    ['Later', all.filter(d => !d.done && d.date > addDays(t, 90))],
    ['Done', all.filter(d => d.done)],
  ];
  const missing = !s.incorporation_date || !s.confirmation_date || !s.company_number;
  return (
    <>
      <PageHeader title="Deadlines" sub={<>Every date {s.legal_name} has to hit, worked out from your company details. Year end: <b>{s.year_end_day}/{s.year_end_month}</b>.</>} />
      {missing && <div className="mb-6 rounded-2xl border-2 border-gold bg-[#fbefcf] p-4 text-[15px]"><b>Add your company details</b> (incorporation date, confirmation statement date, company number) in <Link href="/settings" className="font-bold underline">Settings</Link> so these dates are exact. You'll find them on the Companies House register.</div>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">{groups.filter(([, l]) => l.length).map(([g, list]) => (
          <Card key={g} title={g}>
            <ul className="divide-y divide-line">{list.map(d => {
              const n = daysBetween(t, d.date);
              return (
                <li key={d.key} className="flex gap-4 py-4">
                  <form action={toggle.bind(null, { key: d.key, id: d.id, done: !!d.done })}><button aria-label={d.done ? 'Mark not done' : 'Mark done'} className={`mt-1 grid h-7 w-7 place-items-center rounded-lg border-2 border-ink text-sm font-bold ${d.done ? 'bg-ink text-white' : 'bg-white'}`}>{d.done ? '✓' : ''}</button></form>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><b className={d.done ? 'line-through opacity-60' : ''}>{d.title}</b><Badge tone={KIND[d.kind][1]}>{KIND[d.kind][0]}</Badge></div>
                    <p className="mt-1 text-[14px] text-ink2">{d.detail}</p>
                    {d.who && <p className="mt-1 text-[13px] text-taupe">Who: {d.who}</p>}
                  </div>
                  <div className="shrink-0 text-right"><div className="font-extrabold">{fmtDate(d.date)}</div>
                    {!d.done && <div className={`text-[13px] font-bold ${n < 0 ? 'text-red' : n <= 14 ? 'text-[#8a6200]' : 'text-taupe'}`}>{n < 0 ? `${-n} days late` : n === 0 ? 'today' : `in ${n} days`}</div>}</div>
                </li>);
            })}</ul>
          </Card>))}
        </div>
        <div className="space-y-6">
          <Card title="Add your own reminder">
            <form action={addCustom} className="space-y-3">
              <Field label="What"><input name="title" required placeholder="e.g. Pay supplier deposit" /></Field>
              <Field label="Date"><input type="date" name="date" required /></Field>
              <Field label="Notes"><input name="notes" /></Field>
              <Submit className="w-full">Add reminder</Submit>
            </form>
          </Card>
          <Card title="Always">
            <ul className="list-disc space-y-2 pl-5 text-[14px]">
              <li>Keep all business records (invoices, receipts, bank statements, settlements) for <b>6 years</b> from the end of the financial year they relate to.</li>
              <li>Since 31 March 2026, Company Tax Returns must be filed through software. {ACCOUNTANT} handles this.</li>
              <li>From 1 April 2028, Companies House accounts must also be filed through commercial software.</li>
              <li>Paying freelancers: keep an invoice or signed record of every payment. If someone works fixed hours under your control, ask {ACCOUNTANT} whether they should go on payroll.</li>
              <li>Not VAT registered: check the VAT meter on the dashboard every month. Register within 30 days of the end of the month your rolling 12-month sales pass £90,000.</li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
