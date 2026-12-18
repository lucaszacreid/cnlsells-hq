import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { groups, age, fullName, attendanceRates } from '@/lib/academy';
import { gbp } from '@/lib/money';
import { PageHeader, Card, Badge, Empty, Grid, Stat } from '@/components/ui';
import { Submit } from '@/components/client';
import { PlayerFields } from '@/components/PlayerFields';
import { createPlayer } from '@/lib/academyActions';

export const dynamic = 'force-dynamic';

export default async function Players({ searchParams }: { searchParams: Promise<{ g?: string; s?: string; q?: string; added?: string; err?: string }> }) {
  await requireUser('owner');
  const sp = await searchParams;
  const st = sp.s || 'active';
  const [gs, all, rates, owed] = await Promise.all([groups(),
    db()`select p.*, p.dob::text dob, p.joined::text joined, g.name group_name, coalesce(p.fee_pence, g.monthly_fee_pence) fee from players p left join academy_groups g on g.id = p.group_id order by p.first_name, p.last_name`,
    attendanceRates(), db()`select player_id, sum(amount_pence - paid_pence)::bigint owed from player_fees where paid_pence < amount_pence group by player_id`]);
  const owedBy = new Map(owed.map((r: any) => [r.player_id, Number(r.owed)]));
  const q = (sp.q || '').toLowerCase();
  const rows = all.filter((p: any) => (st === 'all' || p.status === st) && (!sp.g || String(p.group_id) === sp.g)
    && (!q || `${p.first_name} ${p.last_name} ${p.parent_name}`.toLowerCase().includes(q)));
  const active = all.filter((p: any) => p.status === 'active');
  const medical = active.filter((p: any) => p.medical).length, noConsent = active.filter((p: any) => !p.photo_consent).length;
  const totalOwed = [...owedBy.values()].reduce((a, b) => a + b, 0);
  const link = (k: string, v: string) => { const u = new URLSearchParams({ ...(sp.g ? { g: sp.g } : {}), ...(st !== 'active' ? { s: st } : {}), [k]: v }); if (!v) u.delete(k); const s = u.toString(); return `/players${s ? '?' + s : ''}`; };
  const pill = (href: string, on: boolean, l: string) => <Link href={href} className={`rounded-full px-4 py-2 text-sm font-bold ${on ? 'bg-ink text-white' : 'border border-line bg-white'}`}>{l}</Link>;
  return (
    <>
      <PageHeader title="Players" sub="Everyone at the academy: their group, parent contacts, medical notes, attendance and what's owed." />
      <Grid>
        <Stat tone="dark" label="Active players" value={active.length} sub={`${all.filter((p: any) => p.status === 'trial').length} on trial`} />
        <Stat label="Fees owed" value={gbp(totalOwed, { dp: false })} tone={totalOwed ? 'warn' : 'good'} sub={<Link href="/fees?f=owed" className="underline">see who owes</Link>} />
        <Stat label="Medical notes" value={medical} sub="active players with a medical note" />
        <Stat label="No photo consent" value={noConsent} tone={noConsent ? 'warn' : undefined} sub="keep them out of photos and videos" />
      </Grid>
      <div className="my-5 flex flex-wrap items-center gap-2">
        {pill(link('g', ''), !sp.g, 'All groups')}{gs.filter((g: any) => g.active).map((g: any) => <span key={g.id}>{pill(link('g', String(g.id)), sp.g === String(g.id), `${g.name} (${g.players})`)}</span>)}
        <span className="flex-1" />
        <form className="flex gap-2">{sp.g && <input type="hidden" name="g" value={sp.g} />}<select name="s" defaultValue={st} className="w-auto"><option value="active">Active</option><option value="trial">On trial</option><option value="paused">Paused</option><option value="left">Left</option><option value="all">Everyone</option></select><input name="q" defaultValue={sp.q} placeholder="Search name or parent" className="w-52" /><button className="rounded-lg bg-ink px-3 text-sm font-bold text-white">Go</button></form>
      </div>
      <Card>
        {rows.length === 0 ? <Empty>No players here yet. Add your first one below.</Empty> : (
          <div className="overflow-x-auto"><table className="t">
            <thead><tr><th>Player</th><th>Age</th><th>Group</th><th>Parent</th><th className="r">Fee</th><th className="r">Attendance</th><th className="r">Owes</th><th></th></tr></thead>
            <tbody>{rows.map((p: any) => { const r = rates.get(p.id); const o = owedBy.get(p.id) ?? 0; return (
              <tr key={p.id}>
                <td><Link href={`/players/${p.id}`} className="font-bold underline-offset-2 hover:underline">{fullName(p)}</Link>{p.status !== 'active' && <> <Badge tone={p.status === 'left' ? 'plain' : 'warn'}>{p.status === 'trial' ? 'trial' : p.status}</Badge></>}</td>
                <td>{age(p.dob) ?? '—'}</td><td>{p.group_name ?? <span className="text-taupe">none</span>}</td>
                <td>{p.parent_name || '—'}{p.parent_phone && <div className="text-[12px] text-taupe"><a href={`tel:${p.parent_phone}`}>{p.parent_phone}</a></div>}</td>
                <td className="r">{p.fee != null ? gbp(Number(p.fee)) : '—'}</td>
                <td className="r">{r?.n ? `${Math.round(r.present / r.n * 100)}%` : '—'}</td>
                <td className="r">{o ? <b className="text-red">{gbp(o)}</b> : '—'}</td>
                <td>{p.medical && <Badge tone="bad">medical</Badge>} {!p.photo_consent && <Badge tone="warn">no photos</Badge>}</td>
              </tr>); })}</tbody></table></div>)}
      </Card>
      <div id="add" className="mt-6">
        <Card title="Add a player">
          {sp.added && <p className="mb-3 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Player added. Add the next one.</p>}
          {sp.err && <p className="mb-3 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">A first name is needed.</p>}
          <form action={createPlayer}><PlayerFields groups={gs.filter((g: any) => g.active)} />
            <div className="mt-4 flex flex-wrap justify-end gap-2"><button name="another" value="1" className="rounded-lg border border-line px-4 py-2 text-sm font-bold">Save and add another</button><Submit>Save player</Submit></div>
          </form>
        </Card>
      </div>
    </>
  );
}
