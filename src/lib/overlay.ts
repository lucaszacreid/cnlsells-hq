import 'server-only';
import { db } from './db';

export async function overlayState() {
  const [o] = await db()`select * from overlay_state where id = 1`;
  return o as any;
}

/** What the stream banner needs: settings plus orders from the last few minutes (public handles only, never amounts). */
export async function overlayFeed(since: Date) {
  const o = await overlayState();
  const orders = await db()`select lo.order_id, lo.created_at, lo.buyer, lo.title, lo.items, lo.is_live, lo.status
    from live_orders lo join live_sessions s on s.id = lo.session_id
    where lo.created_at > ${since} and s.ended_at is null and upper(lo.status) not in ('CANCELLED','CANCEL') order by lo.created_at asc limit 30`;
  const counts = await db()`select buyer, sum(items)::int n from live_orders lo join live_sessions s on s.id = lo.session_id where s.ended_at is null and upper(lo.status) not in ('CANCELLED','CANCEL') and buyer <> '' group by buyer`;
  const total = new Map(counts.map((c: any) => [c.buyer, c.n]));
  const [br] = o.brand_id ? await db()`select id, name, (logo <> '') has_logo, extract(epoch from created_at)::bigint v from overlay_brands where id = ${o.brand_id}` : [];
  let goalNow = 0;
  if (o.goal_target > 0 && o.goal_start) {
    const [g] = await db()`select coalesce(sum(lo.items),0)::int n from live_orders lo join live_sessions s on s.id = lo.session_id
      where s.ended_at is null and lo.created_at >= ${o.goal_start} and upper(lo.status) not in ('CANCELLED','CANCEL')`;
    goalNow = g?.n || 0;
  }
  return {
    state: { shopLogo: o.shop_logo ? `/api/overlay/${o.token}/logo/shop?v=${o.shop_logo_v}` : null, logoMono: o.logo_mono !== false,
      nextUp: o.next_up || '', goal: o.goal_target > 0 ? { target: o.goal_target, now: goalNow, label: o.goal_label || 'Giveaway unlocks' } : null,
      flash: o.flash_until && new Date(o.flash_until).getTime() > Date.now() - 30e3 ? { until: new Date(o.flash_until).toISOString(), label: o.flash_label || 'Flash deal' } : null,
      brand: br ? { id: br.id, name: br.name, logo: br.has_logo ? `/api/overlay/${o.token}/logo/${br.id}?v=${br.v}` : null } : null,
      sizeRun: String(o.size_run || '').split(',').map((x: string) => x.trim()).filter(Boolean), itemLabel: o.item_label || '', rrp: o.rrp || '',
      sizes: o.sizes, mode: o.auction_mode, modeChangedAt: new Date(o.mode_changed_at).toISOString(), countdownUntil: o.countdown_until ? new Date(o.countdown_until).toISOString() : null,
      countdownLabel: o.countdown_label, tipsOn: o.tips_on, popupsOn: o.popups_on, tips: { custom: o.tip_custom, sudden: o.tip_sudden, regular: o.tip_regular } },
    events: orders.map((r: any) => {
      const m = /\blot\s*#?\s*(\d{1,5})\b/i.exec(String(r.title || '')); // only real "Lot 214" names, not "#1 ITEM ON SCREEN"
      const lot = m ? Number(m[1]) : null;
      return { id: r.order_id, at: new Date(r.created_at).toISOString(), buyer: String(r.buyer || '').replace(/^@/, ''), kind: lot != null ? 'win' : 'buy', lot, item: lot != null ? null : String(r.title || '').slice(0, 40), total: total.get(r.buyer) || 1 };
    }),
    now: new Date().toISOString(),
  };
}

export async function overlayControls() {
  const o = await overlayState();
  const brands = await db()`select id, name, (logo <> '') has_logo, extract(epoch from created_at)::bigint v from overlay_brands order by name`;
  const sheets = await db()`select id, name, jsonb_array_length(items)::int n from run_sheets order by updated_at desc limit 30`;
  return o ? { token: o.token, shopLogo: o.shop_logo ? `/api/overlay/${o.token}/logo/shop?v=${o.shop_logo_v}` : null, logoMono: o.logo_mono !== false, lineup: Array.isArray(o.lineup) ? o.lineup : [], lineupIdx: o.lineup_idx ?? -1, sheetId: o.sheet_id ?? null, sheets: sheets.map((x: any) => ({ id: x.id, name: x.name, n: x.n })), nextUp: o.next_up || '', goalTarget: o.goal_target || 0, goalLabel: o.goal_label || '', flashUntil: o.flash_until ? new Date(o.flash_until).toISOString() : null, flashLabel: o.flash_label || '', brandId: o.brand_id, sizeRun: String(o.size_run || ''), itemLabel: o.item_label || '', rrp: o.rrp || '',
    brands: brands.map((b: any) => ({ id: b.id, name: b.name, logo: b.has_logo ? `/api/overlay/${o.token}/logo/${b.id}?v=${b.v}` : null })), sizes: o.sizes, mode: o.auction_mode, countdownUntil: o.countdown_until ? new Date(o.countdown_until).toISOString() : null, popupsOn: o.popups_on, tipsOn: o.tips_on } : null;
}
