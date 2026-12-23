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
import { saveBannerTexts, newBannerLink } from '@/lib/overlayActions';
import { CopyLink } from '@/components/client';
import { BrandManager } from '@/components/BrandManager';

export const dynamic = 'force-dynamic';

export default async function Live({ searchParams }: { searchParams: Promise<{ tt?: string; m?: string; ended?: string }> }) {
  await requireUser('owner');
  const sp = await searchParams;
  await autoEnd();
  const s = await currentSession();
  if (s) return (<><PageHeader title="Live profit" sub="Every sale as it lands, with what you actually keep." /><LiveBoard initial={{ ...(await sessionStats(s)), overlay: await overlayControls() }} /></>);

  const [st, cpu, auth, past] = await Promise.all([getSettings(), blendedCpu(), getAuth().catch(() => null),
    db()`select ls.*, (select count(*) from live_orders lo where lo.session_id = ls.id)::int orders, (select coalesce(sum(subtotal_pence),0) from live_orders lo where lo.session_id = ls.id)::bigint gross from live_sessions ls order by started_at desc limit 8`]);
  const configured = tiktokConfigured(), connected = !!auth?.access_token, link = connectUrl();
  const fee = Number((st as any).fee_pct) || 5.1;
  return (
    <>
      <PageHeader title="Live profit" sub="Each TikTok sale shows up within seconds with its fees, stock cost and profit. Once TikTok is connected, a live starts by itself on its first order and ends after 20 quiet minutes, saving into Sales." actions={<PopOut />} />
      {connected && <WaitForLive />}
      {connected && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Ready. Just go live on TikTok: this page switches over by itself when the first order comes in. On a second phone or iPad, open <b>{SITE.replace('https://', '')}/mini</b> and add it to the home screen for a scoreboard.</p>}
      {sp.tt === 'connected' && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">TikTok Shop connected{auth?.shop_name ? `: ${auth.shop_name}` : ''}.</p>}
      {sp.tt === 'error' && <p className="mb-4 rounded-lg bg-[#f9e2e0] p-3 text-sm font-semibold text-red">Couldn't connect: {sp.m}</p>}
      {sp.ended && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Live ended.</p>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Card title="Start a live">
          <form action={startSession} className="grid gap-4 sm:grid-cols-3">
            <Field label="Name" className="sm:col-span-3"><input name="title" placeholder="e.g. Sunday hoodie drop" /></Field>
            <Field label="Default cost per item £ (blank = use % of price)"><input name="cpu" inputMode="decimal" defaultValue={(cpu / 100).toFixed(2)} /></Field>
            <Field label="TikTok fees %"><input name="fee" inputMode="decimal" defaultValue={fee} /></Field>
            <div className="flex items-end"><span className="text-[13px] text-ink2">Break-even per item: <b>{gbp(Math.ceil(cpu / (1 - fee / 100)))}</b></span></div>
            <Field label="Lot ranges (optional): one per line" className="sm:col-span-3"><textarea name="lots" rows={3} placeholder={'1-150 9.00 Tommy polos\n151-400 5.40 hoodies\n401-500 1.60 beanies'} className="font-mono text-[13px]" /></Field>
            <div className="flex flex-wrap gap-2 sm:col-span-3">
              <Submit>{connected ? 'Start now (optional)' : 'Go live (connect TikTok first)'}</Submit>
              <button name="practice" value="1" className="rounded-lg border border-line px-4 py-2 text-sm font-bold">Practice run with pretend sales</button>
            </div>
            <p className="text-[13px] text-ink2 sm:col-span-3">Each sale is costed item by item: first from your <Link href="/costs" className="underline">item cost list</Link> (by SKU or name), then these lot ranges, then your keyword rules, and only then this default. The default starts at your average cost from stock invoices.</p>
          </form>
        </Card>
        <Card title="TikTok Shop connection" actions={connected ? <Badge tone="good">connected</Badge> : <Badge tone="warn">not connected</Badge>}>
          {connected ? <div className="space-y-1 text-[14px]">
              <div><b>{auth.shop_name || auth.seller_name || 'Your shop'}</b></div>
              <div className="text-ink2">Last check {auth.last_sync ? new Date(auth.last_sync).toLocaleString('en-GB') : 'not yet'}</div>
              {auth.last_error && <div className="text-red">{auth.last_error}</div>}
              {link && <a href={link} className="mt-2 inline-block text-[13px] font-bold underline">Reconnect</a>}
            </div>
          : configured && link ? <div className="space-y-3 text-[14px]"><p>Your app keys are in. Connect the shop to start getting sales live.</p><a href={link} className="inline-block rounded-lg bg-ink px-4 py-2 font-bold text-white">Connect TikTok Shop</a></div>
          : <ol className="list-decimal space-y-2 pl-5 text-[14px]">
              <li>Sign up at <b>partner.tiktokshop.com</b> and choose <b>Seller in-house developer</b>, verifying with your TikTok Shop admin email.</li>
              <li>App &amp; Service → Create app &amp; service → <b>Custom app</b>. Permissions: <b>Order information</b> and <b>Shop authorised information</b>.</li>
              <li>Redirect URL: <code className="break-all">{SITE}/api/tiktok/callback</code></li>
              <li>Webhook URL: <code className="break-all">{SITE}/api/tiktok/webhook</code>, event <b>Order status change</b>.</li>
              <li>Send me the App key, App secret and Service ID and I'll add them. Then a Connect button appears here.</li>
            </ol>}
        </Card>
      </div>
      <div className="mt-6"><BannerSetup /></div>
      {past.length > 0 && <div className="mt-6"><Card title="Recent lives">
        <table className="t"><thead><tr><th>Started</th><th>Name</th><th className="r">Orders</th><th className="r">Sales</th><th></th></tr></thead><tbody>
          {past.map((p: any) => <tr key={p.id}><td>{fmtDate(new Date(p.started_at).toISOString().slice(0, 10))}</td><td>{p.title} {p.practice && <Badge>practice</Badge>}</td><td className="r">{p.orders}</td><td className="r">{gbp(Number(p.gross))}</td>
            <td className="r">{p.stream_id ? <Link href={`/sales/${p.stream_id}`} className="font-bold underline">in Sales</Link> : <ConfirmDelete label="×" message="Remove this live?" action={discardSession.bind(null, p.id)} />}</td></tr>)}
        </tbody></table>
      </Card></div>}
    </>
  );
}

async function BannerSetup() {
  const o = await overlayState();
  if (!o) return null;
  const screen = `${SITE}/overlay/${o.token}`, overlay = `${screen}?look=overlay`, strip = `${screen}?look=banner`;
  const ctl = await overlayControls();
  return (
    <Card title="Stream banner for viewers" actions={<a href={`/overlay/${o.token}?demo=1`} target="_blank" className="text-[13px] font-bold underline">Preview with pretend sales</a>}>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3 text-[14px]">
          <p>Thanks buyers by their TikTok name, celebrates auction winners, reminds new viewers about <b>Custom Bid</b>, explains <b>sudden death</b> when you switch to it, shows the <b>sizes</b> you're selling and a <b>giveaway countdown</b>. One pop-up at a time, a few seconds each. It never shows amounts or profit.</p>
          <div><b>Streaming from your phone:</b> open this link full screen on a TV, monitor or iPad that's in the shot (Mac: AirPlay or a second screen):<div className="mt-1 flex items-center gap-2"><code className="flex-1 truncate rounded bg-paper px-2 py-1 text-[12px]">{screen}</code><CopyLink url={screen} label="Copy" /></div></div>
          <div><b>Banner on the live video:</b> one slim strip with brand, type of top, retail price and size run, plus a "won it, thank you" pop-up for each auction win. In OBS on your Mac, add it as a Browser source at 1080×1920 over your iPhone camera, turn on OBS Virtual Camera, and pick "OBS Virtual Camera" as the camera in LIVE Manager (Seller Center). Your scheduled event, auctions and temporary listings stay exactly as they are. Add <code>&amp;pos=mid</code> or <code>&amp;pos=bottom</code> to move it down. <a href={`/overlay/${o.token}?look=banner&demo=1`} target="_blank" className="font-bold underline">Preview</a><div className="mt-1 flex items-center gap-2"><code className="flex-1 truncate rounded bg-paper px-2 py-1 text-[12px]">{strip}</code><CopyLink url={strip} label="Copy" /></div></div>
          <div><b>Streaming from the Mac (OBS / LIVE Studio):</b> add this as a browser or link source, 1080×1920, transparent:<div className="mt-1 flex items-center gap-2"><code className="flex-1 truncate rounded bg-paper px-2 py-1 text-[12px]">{overlay}</code><CopyLink url={overlay} label="Copy" /></div></div>
          <div className="text-[13px] text-ink2">Control it during the live from the mini screen or the live screen: Regular / Sudden death, sizes, countdown. Keep these links private. If one gets out, <form action={newBannerLink} className="inline"><button className="underline">make a new link</button></form>.</div>
        </div>
        <form action={saveBannerTexts} className="space-y-3">
          <Field label="Custom Bid reminder (repeats every couple of minutes)"><textarea name="tip_custom" rows={2} defaultValue={o.tip_custom} /></Field>
          <Field label="Sudden death explanation"><textarea name="tip_sudden" rows={2} defaultValue={o.tip_sudden} /></Field>
          <Field label="Regular auction explanation"><textarea name="tip_regular" rows={2} defaultValue={o.tip_regular} /></Field>
          <Submit variant="light">Save wording</Submit>
        </form>
      </div>
      <div className="mt-5 border-t border-line pt-4"><h3 className="mb-1 font-extrabold">Brands for the banner</h3><p className="mb-3 text-[13px] text-ink2">Save each brand's logo once. During a live, tap the brand and the sizes you've got; the banner shows the logo and the size run, never quantities.</p><BrandManager brands={ctl?.brands || []} shopLogo={ctl?.shopLogo} logoMono={ctl?.logoMono} /></div>
    </Card>
  );
}
