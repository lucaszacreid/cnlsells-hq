import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { getSettings } from '@/lib/finance';
import { fees, fullName } from '@/lib/academy';
import { gbp } from '@/lib/money';
import { fmtDate, today, addMonths, parse } from '@/lib/dates';
import { PageHeader, Card, Grid, Stat, Field, Badge, Empty } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { CopyText } from '@/components/CopyText';
import { chargeMonth, payFee, unpayFee, deleteFee } from '@/lib/academyActions';

export const dynamic = 'force-dynamic';
const monthName = (m: string) => parse(`${m}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function Fees({ searchParams }: { searchParams: Promise<{ m?: string; f?: string; charged?: string }> }) {
  await requireUser('owner');
  const sp = await searchParams;
  const t = today(), m = sp.m || t.slice(0, 7);
  const s: any = await getSettings();
  const [month, owedAll] = await Promise.all([fees(`f.date between '${m}-01' and ('${m}-01'::date + interval '1 month - 1 day')`), fees(`f.paid_pence < f.amount_pence`)]);
  const charged = month.reduce((a, f) => a + f.amount_pence, 0), collected = month.reduce((a, f) => a + f.paid_pence, 0);
  const overdue = owedAll.filter(f => f.due_date && f.due_date < t), arrears = owedAll.reduce((a, f) => a + f.owed, 0);
  // one reminder per family (grouped by parent contact)
  const fam = new Map<string, { parent: string; phone: string; email: string; items: typeof owedAll }>();
  for (const f of owedAll) { const k = f.parent_phone || f.parent_email || f.parent_name || `p${f.player_id}`; const e = fam.get(k) ?? { parent: f.parent_name, phone: f.parent_phone, email: f.parent_email, items: [] as any }; e.items.push(f); fam.set(k, e); }
  const pay = s.pay_account_no ? `\n\nPlease pay by bank transfer to ${s.pay_account_name || s.legal_name}, sort code ${s.pay_sort_code}, account ${s.pay_account_no}, using your child's name as the reference.` : '';
  const reminder = (e: { parent: string; items: any[] }) => `Hi ${(e.parent || '').split(' ')[0] || 'there'}, just a friendly reminder from ${s.business_name || s.legal_name} that the following is still outstanding:\n\n${e.items.map((f: any) => `• ${fullName(f)}: ${f.description} ${gbp(f.owed)}`).join('\n')}\n\nTotal: ${gbp(e.items.reduce((a: number, f: any) => a + f.owed, 0))}${pay}\n\nThank you!`;
  const list = sp.f === 'owed' ? owedAll : month;
  const prev = addMonths(`${m}-01`, -1).slice(0, 7), next = addMonths(`${m}-01`, 1).slice(0, 7);
  return (
    <>
      <PageHeader title="Fees" sub="Monthly fees and one-off charges (camps, kit), who has paid, and who owes." />
      {sp.charged != null && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">{sp.charged === '0' ? `Everyone already had a fee for ${monthName(m)}, so nothing new was added.` : `Added ${sp.charged} monthly fee${sp.charged === '1' ? '' : 's'} for ${monthName(m)}.`}</p>}
      <Grid>
        <Stat tone="dark" label={`Charged in ${monthName(m)}`} value={gbp(charged, { dp: false })} sub={`${month.length} fees`} />
        <Stat label="Collected" value={gbp(collected, { dp: false })} tone="good" sub={charged ? `${Math.round(collected / charged * 100)}% of the month` : ''} />
        <Stat label="Owed (all months)" value={gbp(arrears, { dp: false })} tone={arrears ? 'warn' : 'good'} sub={`${fam.size} famil${fam.size === 1 ? 'y' : 'ies'}`} />
        <Stat label="Overdue" value={overdue.length} tone={overdue.length ? 'bad' : 'good'} sub={gbp(overdue.reduce((a, f) => a + f.owed, 0), { dp: false })} />
      </Grid>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card title={<div className="flex flex-wrap items-center gap-2">
            {sp.f === 'owed' ? 'Everything still owed' : <><Link href={`/fees?m=${prev}`} className="rounded-lg border border-line px-2">‹</Link> {monthName(m)} <Link href={`/fees?m=${next}`} className="rounded-lg border border-line px-2">›</Link></>}
            <span className="flex-1" /><Link href={sp.f === 'owed' ? `/fees?m=${m}` : `/fees?f=owed`} className="text-[13px] font-bold underline">{sp.f === 'owed' ? 'Show by month' : 'Show everything owed'}</Link></div>}>
          {list.length === 0 ? <Empty>{sp.f === 'owed' ? 'Nobody owes anything. 🎉' : `No fees for ${monthName(m)} yet. Use “Charge the month” to add everyone's monthly fee.`}</Empty> : (
            <div className="overflow-x-auto"><table className="t"><thead><tr><th>Player</th><th>What</th><th>Due</th><th className="r">Amount</th><th className="r">Owes</th><th></th></tr></thead><tbody>
              {list.map(f => <tr key={f.id}><td><Link href={`/players/${f.player_id}`} className="font-bold underline-offset-2 hover:underline">{fullName(f)}</Link><div className="text-[12px] text-taupe">{f.group_name ?? ''}</div></td>
                <td>{f.description}{f.paid_date && <div className="text-[12px] text-taupe">paid {fmtDate(f.paid_date)} · {f.method}</div>}</td>
                <td>{f.due_date ? <span className={f.owed && f.due_date < t ? 'font-bold text-red' : ''}>{fmtDate(f.due_date)}</span> : '—'}</td>
                <td className="r">{gbp(f.amount_pence)}</td><td className="r">{f.owed ? <b className="text-red">{gbp(f.owed)}</b> : <Badge tone="good">paid</Badge>}</td>
                <td className="r whitespace-nowrap">{f.owed ? <form action={payFee.bind(null, f.id)} className="inline-flex gap-1"><select name="method" className="!w-20 !px-1.5 !py-1 text-[12px]"><option>Bank</option><option>Cash</option><option>Card</option></select><button className="rounded-lg bg-ink px-2.5 py-1 text-[12px] font-bold text-white">Paid</button></form>
                  : <form action={unpayFee.bind(null, f.id)} className="inline"><button className="text-[12px] text-taupe underline">undo</button></form>} <ConfirmDelete label="×" message="Delete this fee?" action={deleteFee.bind(null, f.id)} /></td></tr>)}
            </tbody></table></div>)}
        </Card>
        <div className="space-y-6">
          <Card title="Charge the month">
            <p className="mb-3 text-[14px] text-ink2">Adds this month's fee for every active player (their own fee, or their group's). Safe to press twice: nobody is charged twice for the same month.</p>
            <form action={chargeMonth} className="grid gap-3"><Field label="Month"><input type="month" name="period" defaultValue={m} /></Field><Field label="Due on day"><input name="due_day" inputMode="numeric" defaultValue="1" /></Field><Submit>Charge {monthName(m)}</Submit></form>
          </Card>
          <Card title="Reminders">
            {fam.size === 0 ? <p className="text-ink2">Nobody owes anything.</p> : <ul className="divide-y divide-line">{[...fam.values()].map((e, i) => (
              <li key={i} className="flex items-center gap-2 py-2.5"><div className="flex-1"><div className="font-bold">{e.parent || fullName(e.items[0])}</div><div className="text-[12px] text-taupe">{gbp(e.items.reduce((a, f) => a + f.owed, 0))} · {e.items.length} item{e.items.length === 1 ? '' : 's'}</div></div>
                <CopyText text={reminder(e)} label="Copy message" />{e.phone && <a href={`https://wa.me/${e.phone.replace(/\D/g, '').replace(/^0/, '44')}?text=${encodeURIComponent(reminder(e))}`} target="_blank" className="rounded-lg bg-[#25d366] px-2.5 py-1 text-[12px] font-bold text-white">WhatsApp</a>}</li>))}</ul>}
          </Card>
        </div>
      </div>
    </>
  );
}
