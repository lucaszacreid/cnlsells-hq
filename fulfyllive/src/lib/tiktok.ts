import 'server-only';
import { createHmac, timingSafeEqual } from 'crypto';
import { db } from './db';
import { autoStart } from './live';

// TikTok Shop Partner API (Open API v202309). Keys come from Partner Center → App & Service → your app.
const KEY = process.env.TIKTOK_APP_KEY || '', SECRET = process.env.TIKTOK_APP_SECRET || '', SERVICE = process.env.TIKTOK_SERVICE_ID || '';
const API = 'https://open-api.tiktokglobalshop.com', AUTH = 'https://auth.tiktok-shops.com';
export const tiktokConfigured = () => !!(KEY && SECRET);
// Prefer the exact authorisation link Partner Center shows for the app; fall back to building it from the service ID.
export const connectUrl = () => process.env.TIKTOK_AUTH_URL || (SERVICE ? `https://services.tiktokshop.com/open/authorize?service_id=${encodeURIComponent(SERVICE)}` : '');

/** Request signature: HMAC-SHA256(secret, secret + path + sorted params (minus sign/access_token) + body + secret). */
function sign(path: string, params: Record<string, string>, body: string) {
  const base = Object.keys(params).filter(k => k !== 'sign' && k !== 'access_token').sort().map(k => k + params[k]).join('');
  return createHmac('sha256', SECRET).update(SECRET + path + base + body + SECRET).digest('hex');
}

/** Webhook check: Authorization header = HMAC-SHA256(secret, app_key + raw body). */
export function webhookValid(raw: string, header: string | null) {
  if (!SECRET || !header) return false;
  const want = createHmac('sha256', SECRET).update(KEY + raw).digest('hex');
  const a = Buffer.from(want), b = Buffer.from(header.trim());
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function getAuth() { const [a] = await db()`select * from tiktok_auth where id = 1`; return a as any; }

async function saveTokens(d: any) {
  const sec = (n: number) => (n ? new Date(n * 1000) : null);
  await db()`insert into tiktok_auth (id, access_token, access_expires, refresh_token, refresh_expires, seller_name, updated_at)
    values (1, ${d.access_token}, ${sec(d.access_token_expire_in)}, ${d.refresh_token}, ${sec(d.refresh_token_expire_in)}, ${d.seller_name || ''}, now())
    on conflict (id) do update set access_token = excluded.access_token, access_expires = excluded.access_expires, refresh_token = excluded.refresh_token,
      refresh_expires = excluded.refresh_expires, seller_name = coalesce(nullif(excluded.seller_name, ''), tiktok_auth.seller_name), updated_at = now(), last_error = ''`;
}

export async function exchangeCode(code: string) {
  const r = await fetch(`${AUTH}/api/v2/token/get?app_key=${KEY}&app_secret=${SECRET}&auth_code=${encodeURIComponent(code)}&grant_type=authorized_code`);
  const j = await r.json();
  if (j.code !== 0) throw new Error(j.message || 'TikTok refused the connection');
  await saveTokens(j.data);
  const shops = await call('GET', '/authorization/202309/shops');
  const s = shops?.shops?.[0];
  if (s) await db()`update tiktok_auth set shop_id = ${String(s.id)}, shop_name = ${s.name || ''}, shop_cipher = ${s.cipher || ''} where id = 1`;
}

async function token() {
  const a = await getAuth();
  if (!a?.access_token) throw new Error('TikTok Shop is not connected');
  if (a.access_expires && new Date(a.access_expires).getTime() - Date.now() < 10 * 60e3) {
    const r = await fetch(`${AUTH}/api/v2/token/refresh?app_key=${KEY}&app_secret=${SECRET}&refresh_token=${encodeURIComponent(a.refresh_token)}&grant_type=refresh_token`);
    const j = await r.json();
    if (j.code !== 0) throw new Error('TikTok sign-in expired: reconnect in Settings');
    await saveTokens(j.data);
    return { tok: j.data.access_token as string, cipher: a.shop_cipher as string };
  }
  return { tok: a.access_token as string, cipher: a.shop_cipher as string };
}

export async function call(method: 'GET' | 'POST', path: string, query: Record<string, string> = {}, body?: any) {
  const { tok, cipher } = await token();
  const params: Record<string, string> = { app_key: KEY, timestamp: String(Math.floor(Date.now() / 1000)), ...query };
  if (cipher && !path.startsWith('/authorization/')) params.shop_cipher = cipher;
  const raw = body ? JSON.stringify(body) : '';
  params.sign = sign(path, params, raw);
  const r = await fetch(`${API}${path}?${new URLSearchParams(params)}`, { method, headers: { 'x-tts-access-token': tok, 'content-type': 'application/json' }, body: raw || undefined, cache: 'no-store' });
  const j = await r.json();
  if (j.code !== 0) throw new Error(`TikTok: ${j.message || 'request failed'} (${j.code})`);
  return j.data;
}

const pence = (v: any) => Math.round(Number(v || 0) * 100);
/** Store one TikTok order against the stream that was running when it was placed. */
async function upsertOrder(o: any) {
  const created = new Date(Number(o.create_time) * 1000);
  const [st] = await db()`select id from streams where started_at <= ${created} and (ended_at is null or ended_at >= ${created}) and not practice order by started_at desc limit 1`;
  const lines = o.line_items || [], pay = o.payment || {};
  const title = lines.map((l: any) => l.sku_name || l.product_name).filter(Boolean).slice(0, 3).join(', ');
  const roomOf = (x: any) => x?.live_room_id || x?.live_id || x?.room_id || x?.content_id;
  const isLive = !!(roomOf(o) || lines.some((l: any) => roomOf(l)) || /live/i.test(String(o.order_type || o.source || '')));
  const items = lines.map((l: any) => ({ name: l.sku_name || l.product_name || '', qty: Number(l.quantity) || 1, price: pence(l.sale_price ?? l.original_price) }));
  await db()`insert into orders (order_id, stream_id, created_at, status, buyer, buyer_id, items, title, lines, subtotal_pence, total_pence, is_live)
    values (${String(o.id)}, ${st?.id ?? null}, ${created}, ${o.status || ''}, ${o.buyer_nickname || ''}, ${o.user_id ? String(o.user_id) : null},
      ${items.reduce((a: number, l: any) => a + l.qty, 0) || 1}, ${title}, ${db().json(items as any)}, ${pence(pay.sub_total)}, ${pence(pay.total_amount)}, ${isLive})
    on conflict (order_id) do update set status = excluded.status, items = excluded.items, title = excluded.title, lines = excluded.lines,
      subtotal_pence = excluded.subtotal_pence, total_pence = excluded.total_pence, is_live = orders.is_live or excluded.is_live,
      buyer = coalesce(nullif(excluded.buyer, ''), orders.buyer), buyer_id = coalesce(excluded.buyer_id, orders.buyer_id), updated_at = now()`;
  if (!st) await autoStart(created, isLive);
}

export async function fetchOrders(ids: string[]) {
  for (let i = 0; i < ids.length; i += 50) {
    const d = await call('GET', '/order/202309/orders', { ids: ids.slice(i, i + 50).join(',') });
    for (const o of d?.orders || []) await upsertOrder(o);
  }
}

/** Safety net for missed webhooks: pull every order created since `since`. */
export async function syncSince(since: Date) {
  let pageToken = '';
  for (let n = 0; n < 20; n++) {
    const q: Record<string, string> = { page_size: '100', sort_field: 'create_time', sort_order: 'ASC' };
    if (pageToken) q.page_token = pageToken;
    const d = await call('POST', '/order/202309/orders/search', q, { create_time_ge: Math.floor(since.getTime() / 1000) });
    for (const o of d?.orders || []) await upsertOrder(o);
    pageToken = d?.next_page_token || '';
    if (!pageToken) break;
  }
  await db()`update tiktok_auth set last_sync = now(), last_error = '' where id = 1`;
}

/** Pull recent orders at most every 8 seconds (so the live screen works even without webhooks). */
export async function syncRecent() {
  if (!tiktokConfigured()) return;
  const a = await getAuth(); if (!a?.access_token) return;
  const [{ due }] = await db()`select coalesce(last_sync < now() - interval '8 seconds', true) due from tiktok_auth where id = 1`;
  if (!due) return;
  await db()`update tiktok_auth set last_sync = now() where id = 1`;
  try { await syncSince(new Date(Date.now() - 3 * 3600e3)); } catch (e: any) { await db()`update tiktok_auth set last_error = ${String(e?.message || e).slice(0, 200)} where id = 1`; }
}
