import 'server-only';
import { ACCOUNTANT } from '@/lib/brand';
import { ACADEMY } from './mode';
import { db } from './db';
import { addDays, addMonths, monthEnd, monthStart, fmtMonth, fmtDate, today } from './dates';
import { financialYear, vatStatus, type Settings } from './finance';

export type Deadline = { key: string; title: string; date: string; detail: string; who: string; kind: 'hmrc' | 'ch' | 'internal' | 'vat' | 'custom'; done?: boolean; id?: number };

export async function deadlines(s: Settings): Promise<Deadline[]> {
  const t = today();
  const out: Deadline[] = [];
  const cur = financialYear(s, t);
  const prevEnd = addDays(cur.start, -1);
  const inc = s.incorporation_date;

  // first accounting reference date: last day of the month of the first anniversary of incorporation (or the set year end in that year)
  const firstEnd = inc ? financialYear(s, addMonths(inc, 12)).end : null;
  for (const E of [prevEnd, cur.end]) {
    if (firstEnd && E < firstEnd) continue;
    const first = !!inc && E === firstEnd;
    const longFirst = first && !!inc && addMonths(inc, 12) < E;
    const accountsDue = longFirst && inc ? addMonths(inc, 21) : addMonths(E, 9);
    if (!ACADEMY) out.push({ key: `stockcount-${E}`, title: 'Year-end stock count', date: E, kind: 'internal', who: 'You',
      detail: 'Count and value all stock on hand (at cost) on the last day of the financial year. Your accountant needs this figure for the accounts.' });
    out.push({ key: `accounts-${E}`, title: `Annual accounts to Companies House (year to ${fmtDate(E)})`, date: accountsDue, kind: 'ch', who: '' + ACCOUNTANT + '',
      detail: `${longFirst ? 'First accounts covering more than 12 months: due 21 months after incorporation. ' : 'Due 9 months after the year end. '} Late filing penalties start at £150 (doubled if late two years running).` });
    out.push({ key: `ctpay-${E}`, title: `Pay Corporation Tax (year to ${fmtDate(E)})`, date: addDays(addMonths(E, 9), 1), kind: 'hmrc', who: 'You (amount from accountant)',
      detail: 'Due 9 months and 1 day after the year end, before the return is filed. HMRC charges interest from the day after.' });
    out.push({ key: `ct600-${E}`, title: `Company Tax Return CT600 (year to ${fmtDate(E)})`, date: addMonths(E, 12), kind: 'hmrc', who: '' + ACCOUNTANT + '',
      detail: 'Due 12 months after the year end, even if no tax is owed. Must be filed with software since the HMRC/Companies House joint service closed on 31 March 2026.' });
  }

  if (s.confirmation_date) {
    let review = s.confirmation_date;
    while (addDays(review, 14) < addDays(t, -30)) review = addMonths(review, 12);
    for (const r of [review, addMonths(review, 12)]) out.push({ key: `confirm-${r}`, title: 'Confirmation statement', date: addDays(r, 14), kind: 'ch', who: 'You or ' + ACCOUNTANT + '',
      detail: `Review date ${r}. File within 14 days of the review date (£50 fee). Directors must have verified their identity with Companies House.` });
  }

  for (let i = -1; i <= 1; i++) {
    const m = addMonths(monthStart(t), i);
    out.push({ key: `close-${m.slice(0, 7)}`, title: `Close ${fmtMonth(m)}: month-end statement`, date: addDays(monthEnd(m), 7), kind: 'internal', who: 'You',
      detail: 'Check every stream, stock invoice, expense and shift for the month is entered with its receipt, then generate the month-end statement in Reports and send it to ' + ACCOUNTANT + '.' });
  }

  const v = await vatStatus(t);
  if (!s.vat_registered) {
    if (v.crossed) out.push({ key: `vat-register-${t.slice(0, 7)}`, title: 'Register for VAT now', date: addDays(monthEnd(t), 30), kind: 'vat', who: 'You / ' + ACCOUNTANT + '',
      detail: 'Rolling 12-month sales are over £90,000. You must tell HMRC within 30 days of the end of the month you went over. Registration takes effect from the first day of the second month after.' });
    else if (v.projected) out.push({ key: `vat-watch-${v.projected}`, title: 'VAT threshold projected to be reached', date: v.projected, kind: 'vat', who: 'You',
      detail: `At recent sales rates, your rolling 12-month sales would pass £90,000 around this month. Talk to ${ACCOUNTANT} about VAT before then. Also register within 30 days if you expect sales in the next 30 days alone to exceed £90,000.` });
  }

  const y = Number(t.slice(0, 4));
  const jan31 = `${t.slice(5) > '01-31' ? y + 1 : y}-01-31`;
  out.push({ key: `sa-${jan31}`, title: "Directors' personal Self Assessment and payment", date: jan31, kind: 'hmrc', who: 'Each director',
    detail: 'Only if a director takes dividends or other untaxed income from the company. Online return and any balance due by 31 January.' });
  const apr5 = `${t.slice(5) > '04-05' ? y + 1 : y}-04-05`;
  out.push({ key: `taxyear-${apr5}`, title: 'End of the personal tax year', date: apr5, kind: 'internal', who: 'Directors',
    detail: 'Plan director salary and dividends with your accountant before 5 April. Review freelancer arrangements: if anyone works set hours under your direction they may count as employees (check with HMRC\'s CEST tool).' });

  const custom = await db()<{ id: number; title: string; date: string; notes: string; done: boolean }[]>`select * from custom_deadlines order by date`;
  for (const c of custom) out.push({ key: `custom-${c.id}`, id: c.id, title: c.title, date: c.date, kind: 'custom', who: '', detail: c.notes, done: c.done });

  const done = new Set((await db()<{ key: string }[]>`select key from deadlines_done`).map(r => r.key));
  return out.map(d => ({ ...d, done: d.done ?? done.has(d.key) })).sort((a, b) => a.date.localeCompare(b.date));
}
