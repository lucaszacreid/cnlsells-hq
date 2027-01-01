import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/finance';
import { currentSession, sessionStats, blendedCpu, autoEnd } from '@/lib/live';
import { tiktokConfigured, connectUrl, getAuth } from '@/lib/tiktokShop';
import { SITE } from '@/lib/brand';
import { gbp } from '@/lib/money';
import { fmtDate } from '@/lib/dates';
import { PageHeader, Card, Field, Badge } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { LiveBoard } from '@/components/LiveBoard';
import { PopOut, WaitForLive } from '@/components/PopOut';
import { startSession, discardSession } from '@/lib/liveActions';
import { overlayState, overlayControls } from '@/lib/overlay';
import { saveBannerTexts, newBannerLink, createSheet, duplicateSheet, deleteSheet, loadSheet } from '@/lib/overlayActions';
import { SheetEditor } from '@/components/SheetEditor';
import { BannerControls } from '@/components/BannerControls';
import { CopyLink } from '@/components/client';
import { BrandManager } from '@/components/BrandManager';

export const dynamic = 'force-dynamic';

type Tab = 'live' | 'sheets' | 'banner' | 'connect';
const TABS: [Tab, string][] = [['live', 'Live'], ['sheets', 'Run sheets'], ['banner', 'Banner & logos'], ['connect', 'TikTok connection']];

function Tabs({ tab, live }: { tab: Tab; live: boolean }) {
  return (
    <nav className="no-print -mt-2 mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {TABS.map(([k, label]) => <Link key={k} href={k === 'live' ? '/live' : `/live?tab=${k}`} className={`-mb-px whitespace-nowrap border-b-[3px] px-4 py-2.5 text-[15px] font-bold ${tab === k ? 'border-ink text-ink' : 'border-transparent text-ink2 hover:text-ink'}`}>
        {label}{k === 'live' && live && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-red align-middle" />}
      </Link>)}
      <Link href="/live/bins" className="-mb-px whitespace-nowrap border-b-[3px] border-transparent px-4 py-2.5 text-[15px] font-bold text-ink2 hover:text-ink">Buyer bins ↗</Link>
    </nav>
  );
}

export default async function Live({ searchParams }: { searchParams: Promise<{ tt?: string; m?: string; ended?: string; tab?: string; sheet?: string }> }) {
  await requireUser('owner');
  const sp = await searchParams;
  const tab: Tab = (['sheets', 'banner', 'connect'] as const).includes(sp.tab as any) ? (sp.tab as Tab) : 'live';
  await autoEnd();
  const s = await currentSession();
  const head = <><PageHeader title="Live profit" sub={tab === 'sheets' ? 'Plan each live’s lineup here, then press Next during the live.' : tab === 'banner' ? 'What viewers see on your stream, and the logos it uses.' : 'Every sale as it lands, with what you actually keep.'} actions={<PopOut />} /><Tabs tab={tab} live={!!s} /></>;

  if (tab === 'sheets') return <>{head}<Sheets sheetId={sp.sheet ? Number(sp.sheet) : null} /></>;
  if (tab === 'banner') return <>{head}<BannerSetup /></>;
  if (tab === 'connect') return <>{head}<Connection sp={sp} /></>;
  if (s) return (<>{head}<LiveBoard initial={{ ...(await sessionStats(s)), overlay: await overlayControls() }} /></>);

  const [st, cpu, auth, past, ctl] = await Promise.all([getSettings(), blendedCpu(), getAuth().catch(() => null),
    db()`select ls.*, (select count(*) from live_orders lo where lo.session_id = ls.id)::int orders, (select coalesce(sum(subtotal_pence),0) from live_orders lo where lo.session_id = ls.id)::bigint gross from live_sessions ls order by started_at desc limit 6`, overlayControls()]);
  const connected = !!auth?.access_token;
  const fee = Number((st as any).fee_pct) || 5.1;
  return (
    <>
      {head}
      {connected && <WaitForLive />}
      {sp.tt === 'connected' && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">TikTok Shop connected{auth?.shop_name ? `: ${auth.shop_name}` : ''}.</p>}
      {sp.ended && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Live ended.</p>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <section className="rounded-2xl bg-ink p-6 text-white">
            <div className="text-[13px] font-bold uppercase tracking-wide text-white/60">{connected ? 'Ready' : 'Not connected yet'}</div>
            <h2 className="mt-1 text-2xl font-extrabold">{connected ? 'Just go live on TikTok.' : 'Connect TikTok Shop to track lives automatically.'}</h2>
            <p className="mt-1 max-w-xl text-[15px] text-white/70">{connected ? 'This page switches to the live board by itself on your first order, and the live ends after 20 quiet minutes, saving into Sales.' : <>Go to the <Link href="/live?tab=connect" className="underline">TikTok connection</Link> tab. You can still try everything with a practice run.</>}</p>
            <form action={startSession} className="mt-4 flex flex-wrap gap-2">
              <input type="hidden" name="cpu" value={(cpu / 100).toFixed(2)} /><input type="hidden" name="fee" value={fee} />
              <button name="practice" value="1" className="rounded-lg bg-[#c9a227] px-5 py-2.5 font-extrabold text-[#17130a]">Practice run with pretend sales</button>
              <button className="rounded-lg bg-white/10 px-5 py-2.5 font-bold">Start a live now</button>
            </form>
          </section>
          <details className="rounded-2xl border border-line bg-white p-5">
            <summary className="cursor-pointer font-extrabold">Costs for this live (optional)</summary>
            <form action={startSession} className="mt-4 grid gap-4 sm:grid-cols-3">
              <Field label="Name" className="sm:col-span-3"><input name="title" placeholder="e.g. Sunday hoodie drop" /></Field>
              <Field label="Default cost per item £"><input name="cpu" inputMode="decimal" defaultValue={(cpu / 100).toFixed(2)} /></Field>
              <Field label="TikTok fees %"><input name="fee" inputMode="decimal" defaultValue={fee} /></Field>
              <div className="flex items-end"><span className="text-[13px] text-ink2">Break-even per item: <b>{gbp(Math.ceil(cpu / (1 - fee / 100)))}</b></span></div>
              <Field label="Lot ranges: one per line" className="sm:col-span-3"><textarea name="lots" rows={3} placeholder={'1-150 9.00 Tommy polos\n151-400 5.40 hoodies'} className="font-mono text-[13px]" /></Field>
              <div className="flex flex-wrap gap-2 sm:col-span-3"><Submit>Start with these costs</Submit><button name="practice" value="1" className="rounded-lg border border-line px-4 py-2 text-sm font-bold">Practice with these costs</button></div>
              <p className="text-[13px] text-ink2 sm:col-span-3">Sales are costed from your <Link href="/costs" className="underline">item cost list</Link> first, then lot ranges, keyword rules, then this default.</p>
            </form>
          </details>
          {past.length > 0 && <Card title="Recent lives">
            <table className="t"><thead><tr><th>Started</th><th>Name</th><th className="r">Orders</th><th className="r">Sales</th><th></th></tr></thead><tbody>
              {past.map((p: any) => <tr key={p.id}><td>{fmtDate(new Date(p.started_at).toISOString().slice(0, 10))}</td><td>{p.title} {p.practice && <Badge>practice</Badge>}</td><td className="r">{p.orders}</td><td className="r">{gbp(Number(p.gross))}</td>
                <td className="r">{p.stream_id ? <Link href={`/sales/${p.stream_id}`} className="font-bold underline">in Sales</Link> : <ConfirmDelete label="×" message="Remove this live?" action={discardSession.bind(null, p.id)} />}</td></tr>)}
            </tbody></table>
          </Card>}
        </div>
        <div><BannerControls o={ctl} /></div>
      </div>
    </>
  );
}

async function Sheets({ sheetId }: { sheetId: number | null }) {
  const [sheets, ctl] = await Promise.all([db()`select id, name, jsonb_array_length(items)::int n, updated_at from run_sheets order by updated_at desc`, overlayControls()]);
  const cur = sheetId ? (await db()`select * from run_sheets where id = ${sheetId}`)[0] : null;
  return (
    <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="space-y-3">
        <form action={createSheet} className="flex gap-2"><input name="name" placeholder="New sheet name" className="min-w-0 flex-1" /><Submit>New</Submit></form>
        <ul className="space-y-1.5">
          {sheets.map((x: any) => <li key={x.id}><Link href={`/live?tab=sheets&sheet=${x.id}`} className={`block rounded-xl border px-3 py-2.5 ${cur?.id === x.id ? 'border-ink bg-white' : 'border-line bg-white/60 hover:bg-white'}`}>
            <div className="flex items-center justify-between gap-2"><b className="truncate">{x.name}</b>{ctl?.sheetId === x.id && <Badge tone="good">on banner</Badge>}</div>
            <div className="text-[12px] text-ink2">{x.n} item{x.n === 1 ? '' : 's'} · edited {new Date(x.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</div>
          </Link></li>)}
          {!sheets.length && <li className="text-[14px] text-ink2">No sheets yet. Make one for your next live: name it and press New.</li>}
        </ul>
      </aside>
      <div>
        {cur ? <div className="rounded-2xl border border-line bg-white p-5">
            <div className="mb-3 flex justify-end gap-3 text-[13px]"><form action={duplicateSheet.bind(null, cur.id)}><button className="rounded-lg border border-line px-3 py-1.5 font-bold">Duplicate</button></form><ConfirmDelete label="Delete sheet" message={`Delete “${cur.name}”?`} action={deleteSheet.bind(null, cur.id)} /></div>
            <SheetEditor id={cur.id} name={cur.name} items={Array.isArray(cur.items) ? cur.items : []} brands={ctl?.brands || []} loaded={ctl?.sheetId === cur.id} />
          </div>
          : <div className="rounded-2xl border-2 border-dashed border-line p-10 text-center text-ink2"><p className="text-lg font-bold text-ink">Pick a sheet, or make a new one</p><p className="mt-1 text-[14px]">One row per item you’ll sell: brand, type of top, RRP and sizes. Press <b>Put on banner</b> before you go live, then <b>Next</b> (or →) during the live.</p></div>}
      </div>
    </div>
  );
}

async function Connection({ sp }: { sp: { tt?: string; m?: string } }) {
  const auth = await getAuth().catch(() => null);
  const configured = tiktokConfigured(), connected = !!auth?.access_token, link = connectUrl();
  return (
    <div className="max-w-2xl">
      {sp.tt === 'error' && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">Couldn't connect: {sp.m}</p>}
      <Card title="TikTok Shop connection" actions={connected ? <Badge tone="good">connected</Badge> : <Badge tone="warn">not connected</Badge>}>
        {connected ? <div className="space-y-1 text-[14px]">
            <div><b>{auth.shop_name || auth.seller_name || 'Your shop'}</b></div>
            <div className="text-ink2">Last check {auth.last_sync ? new Date(auth.last_sync).toLocaleString('en-GB') : 'not yet'}</div>
            {auth.last_error && <div className="text-red">{auth.last_error}</div>}
            {link && <a href={link} className="mt-2 inline-block text-[13px] font-bold underline">Reconnect</a>}
            <p className="pt-3 text-ink2">Phone scoreboard: open <b>{SITE.replace('https://', '')}/mini</b> and add it to your home screen.</p>
          </div>
        : configured && link ? <div className="space-y-3 text-[14px]"><p>Your app keys are in. Connect the shop to start getting sales live.</p><a href={link} className="inline-block rounded-lg bg-ink px-4 py-2 font-bold text-white">Connect TikTok Shop</a></div>
        : <ol className="list-decimal space-y-2 pl-5 text-[14px]">
            <li>Sign up at <b>partner.tiktokshop.com</b> as a developer for your shop.</li>
            <li>Create a Custom app with <b>Order information</b> and <b>Shop authorised information</b>.</li>
            <li>Redirect URL: <code className="break-all">{SITE}/api/tiktok/callback</code></li>
            <li>Webhook URL: <code className="break-all">{SITE}/api/tiktok/webhook</code>, event <b>Order status change</b>.</li>
            <li>Add the App key, App secret and Service ID to Vercel. Then a Connect button appears here.</li>
          </ol>}
      </Card>
    </div>
  );
}

async function BannerSetup() {
  const o = await overlayState();
  if (!o) return null;
  const screen = `${SITE}/overlay/${o.token}`, strip = `${screen}?look=banner`;
  const ctl = await overlayControls();
  const Row = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
    <div className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-bold text-white">{n}</span><div className="min-w-0 flex-1"><b>{title}</b><div className="mt-0.5 text-[14px] text-ink2">{children}</div></div></div>);
  const LinkBox = ({ url }: { url: string }) => <div className="mt-1.5 flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded bg-paper px-2 py-1.5 text-[12px] text-ink">{url}</code><CopyLink url={url} label="Copy" /></div>;
  return (
    <div className="space-y-6">
      <Card title="Brands & logos">
        <BrandManager brands={ctl?.brands || []} shopLogo={ctl?.shopLogo} logoMono={ctl?.logoMono} />
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Put the banner on your stream" actions={<a href={`${strip}&demo=1`} target="_blank" className="text-[13px] font-bold underline">Preview</a>}>
          <div className="space-y-4">
            <Row n={1} title="OBS on your Mac (recommended)">Add a <b>Browser</b> source over your iPhone camera, 1080 × 1920. Add <code>&amp;pos=mid</code> or <code>&amp;pos=bottom</code> to the end to move it down.<LinkBox url={strip} /></Row>
            <Row n={2} title="Start Virtual Camera in OBS">Then in LIVE Manager pick <b>OBS Virtual Camera</b>. Your scheduled event, auctions and temporary listings work as normal.</Row>
            <Row n={3} title="No OBS? Use a TV in the shot">Open this full screen on a TV or iPad behind you.<LinkBox url={screen} /></Row>
            <div className="text-[13px] text-ink2">Keep these links private. If one gets out, <form action={newBannerLink} className="inline"><button className="font-bold underline">make a new link</button></form> (then paste the new one into OBS).</div>
          </div>
        </Card>
        <Card title="Wording on the banner">
          <form action={saveBannerTexts} className="space-y-3">
            <Field label="Custom bid reminder (every couple of minutes)"><textarea name="tip_custom" rows={2} defaultValue={o.tip_custom} /></Field>
            <Field label="Sudden death explanation (when you switch it on)"><textarea name="tip_sudden" rows={2} defaultValue={o.tip_sudden} /></Field>
            <input type="hidden" name="tip_regular" value={o.tip_regular} />
            <Submit variant="light">Save wording</Submit>
          </form>
        </Card>
      </div>
    </div>
  );
}
