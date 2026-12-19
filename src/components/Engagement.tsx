import Link from 'next/link';
import { engagementRows, averages, score, patterns, METRICS } from '@/lib/engagement';
import { Card } from './ui';

const tone = (sc: number | null) => sc == null ? 'text-ink2' : sc >= 60 ? 'text-good' : sc >= 45 ? 'text-ink' : 'text-red';

/** One stream against your usual. */
export async function StreamEngagement({ id }: { id: number }) {
  const rows = await engagementRows();
  const me = rows.find(r => r.id === id);
  if (!me || !me.views) return <Card title="How this stream did"><p className="text-sm text-ink2">Add the LIVE stats (views, likes, comments, shares, new followers) from TikTok LIVE Manager to see how this stream compares with your usual.</p></Card>;
  const a = averages(rows.filter(r => r.id !== id)), sc = score(me, a);
  return (
    <Card title="How this stream did" actions={sc != null ? <span className={`text-2xl font-extrabold ${tone(sc)}`}>{sc}<span className="text-sm font-semibold text-ink2"> / 100</span></span> : undefined}>
      <p className="mb-3 text-[13px] text-ink2">50 is a normal stream for you. Above 60 is a strong one.</p>
      <table className="t"><thead><tr><th>Measure</th><th className="r">This stream</th><th className="r">Your usual</th></tr></thead><tbody>
        {METRICS.map(m => { const v = (me as any)[m.k], base = a[m.k]; const up = v != null && base ? v >= base : null; return (
          <tr key={m.k}><td>{m.label}</td><td className={`r font-bold ${up == null ? '' : up ? 'text-good' : 'text-red'}`}>{v != null ? m.fmt(v) : '—'}</td><td className="r text-ink2">{base != null ? m.fmt(base) : '—'}</td></tr>); })}
        <tr><td>Giveaways · bundle offers</td><td className="r">{me.giveaways} · {me.bundles}</td><td className="r text-ink2">{me.lift != null ? `sales ${me.lift >= 0 ? '+' : ''}${Math.round(me.lift * 100)}% after giveaways` : ''}</td></tr>
      </tbody></table>
    </Card>
  );
}

/** Engagement across your streams, with patterns in plain English. */
export async function EngagementOverview() {
  const rows = await engagementRows();
  const withV = rows.filter(r => r.views > 0);
  const a = averages(withV), tips = patterns(rows);
  return (
    <Card title="Engagement on your streams">
      {withV.length === 0 ? <p className="text-sm text-ink2">No LIVE stats yet. Paste your LIVE history on Sales & streams (views, likes, comments, shares) and this fills in.</p> : <>
        <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">{METRICS.map(m => (
          <div key={m.k} className="rounded-xl bg-paper p-3"><div className="text-[12px] font-semibold text-ink2">{m.label}</div><div className="mt-1 text-xl font-extrabold">{a[m.k] != null ? m.fmt(a[m.k]!) : '—'}</div></div>))}</div>
        {tips.length > 0 && <ul className="mb-4 space-y-2">{tips.map((t, i) => <li key={i} className="rounded-xl border-l-4 border-gold bg-paper p-3 text-[14px]">{t}</li>)}</ul>}
        <div className="overflow-x-auto"><table className="t"><thead><tr><th>Stream</th><th className="r">Views</th><th className="r">Comments / viewer</th><th className="r">Per 1k views</th><th className="r">Bought</th><th className="r">Score</th></tr></thead><tbody>
          {withV.slice(0, 12).map(r => { const sc = score(r, a); return (
            <tr key={r.id}><td><Link href={`/sales/${r.id}`} className="font-bold underline-offset-2 hover:underline">{r.date}</Link> <span className="text-ink2">{r.title}</span></td><td className="r">{r.views.toLocaleString('en-GB')}</td>
              <td className="r">{r.commentRate != null ? (r.commentRate * 100).toFixed(1) + '%' : '—'}</td><td className="r">{r.per1k != null ? '£' + (r.per1k / 100).toFixed(0) : '—'}</td>
              <td className="r">{r.conversion != null ? (r.conversion * 100).toFixed(1) + '%' : '—'}</td><td className={`r font-extrabold ${tone(sc)}`}>{sc ?? '—'}</td></tr>); })}
        </tbody></table></div>
      </>}
    </Card>
  );
}
