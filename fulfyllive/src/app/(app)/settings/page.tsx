import { headers } from 'next/headers';
import { requireUser } from '@/lib/auth';
import { settings } from '@/lib/live';
import { saveSettings } from '@/lib/actions';
import { tiktokConfigured, connectUrl, getAuth } from '@/lib/tiktok';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Settings' };

export default async function Settings({ searchParams }: { searchParams: Promise<{ saved?: string; tt?: string; m?: string }> }) {
  await requireUser('owner');
  const [s, a, q, h] = await Promise.all([settings(), getAuth(), searchParams, headers()]);
  const origin = `${h.get('x-forwarded-proto') || 'https'}://${h.get('host')}`;
  const link = connectUrl();
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <h1 className="display text-5xl">Settings</h1>
      {q.saved && <p className="rounded-xl bg-good/15 p-3 font-bold text-good">Saved.</p>}
      {q.tt === 'connected' && <p className="rounded-xl bg-good/15 p-3 font-bold text-good">TikTok Shop connected.</p>}
      {q.tt === 'error' && <p className="rounded-xl bg-red/15 p-3 font-bold text-red">TikTok didn’t connect: {q.m}</p>}

      <form action={saveSettings} className="card space-y-4 p-6">
        <div className="text-lg font-black">Your shop</div>
        <div><label className="f" htmlFor="shop">Shop name</label><input id="shop" name="shop" defaultValue={s.shop_name} className="fld" /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="f" htmlFor="fee">TikTok fees (% of each sale)</label><input id="fee" name="fee" inputMode="decimal" defaultValue={Number(s.fee_pct)} className="fld" /></div>
          <div><label className="f" htmlFor="cpu">Starting cost per item for new streams (£)</label><input id="cpu" name="cpu" inputMode="decimal" defaultValue={s.default_cpu_pence ? (s.default_cpu_pence / 100).toFixed(2) : ''} className="fld" /></div>
        </div>
        <p className="text-sm text-white/50">Each stream asks for its own cost. This is just the number it starts with.</p>
        <button className="btn btn-hivis">Save</button>
      </form>

      <div className="card space-y-3 p-6">
        <div className="text-lg font-black">TikTok Shop</div>
        {!tiktokConfigured() ? (
          <p className="text-white/70">Not set up on this site yet. Add <code>TIKTOK_APP_KEY</code>, <code>TIKTOK_APP_SECRET</code> and <code>TIKTOK_SERVICE_ID</code> (or <code>TIKTOK_AUTH_URL</code>) in the hosting settings, then come back here.</p>
        ) : a?.access_token ? (
          <p>Connected to <b>{a.shop_name || a.seller_name || 'your shop'}</b>. {a.last_error ? <span className="text-amber-300">Last problem: {a.last_error}</span> : <span className="text-white/60">Orders sync every few seconds while the Live screen is open.</span>}</p>
        ) : <p className="text-white/70">Ready to connect.</p>}
        {tiktokConfigured() && link && <a href={link} className="btn btn-hivis">{a?.access_token ? 'Reconnect TikTok Shop' : 'Connect TikTok Shop'}</a>}
        <div className="rounded-xl bg-white/5 p-3 text-sm text-white/60">
          In TikTok Partner Center, set the app’s redirect URL to <code className="text-white">{origin}/api/tiktok/callback</code> and, for instant updates, the order webhook to <code className="text-white">{origin}/api/tiktok/webhook</code>.
        </div>
      </div>
    </main>
  );
}
