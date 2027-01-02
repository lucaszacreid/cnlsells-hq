'use client';
import { useState } from 'react';
import type { LabelCheck, LabelBin } from '@/lib/labels';

const VERDICT: Record<LabelBin['verdict'], { text: (b: LabelBin) => string; tone: string }> = {
  one: { text: () => '1 label ✓', tone: 'bg-[#1f6b3a] text-white' },
  combine: { text: b => `${b.packages.length} labels · can combine`, tone: 'bg-hivis text-ink' },
  several: { text: b => `${b.packages.length} labels · pack together`, tone: 'bg-amber-400 text-ink' },
  waiting: { text: () => 'Label not ready yet', tone: 'bg-white/15 text-white' },
  practice: { text: () => 'Practice sale · no label', tone: 'bg-white/10 text-white/60' },
};

function Tick({ s }: { s: { ok: boolean | null; text: string } }) {
  return <li className="flex items-start gap-2"><span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[12px] font-black ${s.ok === true ? 'bg-[#7ee0a1] text-ink' : s.ok === false ? 'bg-[#ff8a80] text-ink' : 'bg-white/20'}`}>{s.ok === true ? '✓' : s.ok === false ? '!' : '–'}</span><span>{s.text}</span></li>;
}

/** Third tab of Buyer bins: check TikTok's labels against the bins and print them in bin order. Read-only on TikTok. */
export function LabelPanel({ day }: { day: string }) {
  const [d, setD] = useState<LabelCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const check = async () => {
    setBusy(true); setErr('');
    try { const r = await fetch(`/api/live/labels?day=${day}`, { cache: 'no-store' }); if (!r.ok) throw new Error(); setD(await r.json()); }
    catch { setErr('Couldn’t check labels just now. Try again in a minute.'); }
    setBusy(false);
  };
  const s = d?.summary;

  return (
    <div className="mt-5 space-y-5">
      <div className="card p-5 sm:p-6">
        <div className="display text-3xl leading-none">Labels in bin order</div>
        <ol className="mt-4 grid gap-3 text-[15px] sm:grid-cols-3">
          {[['1', 'Finish your live', 'Every sale already has a bin.'], ['2', 'Wait about an hour', 'TikTok holds new orders, then makes the labels.'], ['3', 'Check, then print', 'Label 1 is bin 1, label 2 is bin 2…']].map(([n, t, x]) => (
            <li key={n} className="flex gap-3 rounded-2xl bg-white/5 p-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-hivis font-black text-ink">{n}</span><span><b>{t}</b><br /><span className="text-white/60">{x}</span></span></li>))}
        </ol>
        <div className="mt-5 flex flex-wrap gap-2">
          <button onClick={check} disabled={busy} className="rounded-full bg-hivis px-6 py-3 text-lg font-extrabold text-ink disabled:opacity-60">{busy ? 'Checking…' : d ? 'Check again' : 'Check labels'}</button>
          {d && s!.labelsReady > 0 && <>
            <a href={`/api/live/labels/pdf?day=${day}`} target="_blank" rel="noreferrer" className="rounded-full bg-white px-6 py-3 text-lg font-extrabold text-ink">Print labels ({s!.labelsReady})</a>
            <a href={`/api/live/labels/pdf?day=${day}&slips=1`} target="_blank" rel="noreferrer" className="rounded-full border border-white/30 px-5 py-3 font-bold">Print with bin slips</a>
          </>}
        </div>
        <p className="mt-3 text-[13px] text-white/50">This only reads from TikTok. It doesn’t combine, ship or change any order.</p>
        {err && <p className="mt-3 rounded-xl bg-red-900/50 p-3 text-sm font-semibold">{err}</p>}
      </div>

      {d && <>
        {d.example && <div className="rounded-2xl bg-hivis/15 p-4 text-[14px]"><b>Example.</b> {d.connected ? '' : 'TikTok isn’t connected here, so this shows what a connected shop would see, using today’s bins. The printed labels are placeholders.'}</div>}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[[s!.one, 'bins with 1 label', 'text-[#7ee0a1]'], [s!.combine, 'can be combined', 'text-hivis'], [s!.several, 'need 2+ labels', 'text-amber-300'], [s!.waiting, 'not ready yet', 'text-white/70']].map(([n, l, c]) => (
            <div key={String(l)} className="rounded-2xl bg-white/[0.06] p-4"><div className={`text-4xl font-black tabular-nums ${c}`}>{n}</div><div className="text-sm text-white/60">{l}</div></div>))}
        </div>

        {(s!.combine > 0 || s!.several > 0) && <div className="rounded-2xl bg-white/[0.06] p-4 text-[14px]">
          {s!.combine > 0 && <p><b className="text-hivis">Can combine:</b> this buyer has more than one TikTok parcel. Combine them into one parcel in Seller Center, then press <b>Check again</b> to get one label.</p>}
          {s!.several > 0 && <p className="mt-2"><b className="text-amber-300">Pack together:</b> TikTok won’t combine these. Their labels print one after another, so put every label on the right parcel, or ship the bin in separate bags.</p>}
        </div>}

        <ul className="space-y-2">{d.bins.map(b => {
          const v = VERDICT[b.verdict];
          return (
            <li key={b.no} className="flex items-center gap-4 rounded-2xl bg-white/[0.06] p-3 sm:p-4">
              <div className="display w-14 shrink-0 text-center text-4xl">{b.no}</div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">@{b.buyer} <span className="font-normal text-white/50">· {b.lots.length} item{b.lots.length === 1 ? '' : 's'}</span></div>
                <div className="mt-1 flex flex-wrap gap-1">{b.lots.slice(0, 12).map((l, i) => <span key={i} className="rounded-md bg-white/10 px-1.5 text-[12px] font-bold">{l}</span>)}</div>
              </div>
              <span className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-extrabold ${v.tone}`}>{v.text(b)}</span>
              {!d.example && b.packages.filter(p => p.url).map((p, i) => <a key={p.id} href={p.url} target="_blank" rel="noreferrer" className="hidden shrink-0 text-[13px] underline sm:inline">Label{b.packages.length > 1 ? ` ${i + 1}` : ''}</a>)}
            </li>
          );
        })}</ul>
        {!d.bins.length && <p className="text-white/60">No bins for this day yet.</p>}

        <details className="rounded-2xl bg-white/[0.04] p-4 text-[14px]">
          <summary className="cursor-pointer font-bold">Connection check</summary>
          <ul className="mt-3 space-y-2"><Tick s={d.checks.orders} /><Tick s={d.checks.combine} /><Tick s={d.checks.labels} /></ul>
          {[d.checks.combine, d.checks.labels].some(c => c.ok === false) && <p className="mt-3 text-white/60">If something’s blocked, the TikTok app behind FulfylLive needs the fulfilment permission turned on in TikTok’s Partner Center, then reconnect in Settings.</p>}
        </details>
      </>}
    </div>
  );
}
