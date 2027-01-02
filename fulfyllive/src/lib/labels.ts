import 'server-only';
import { binBoard, isCancelled, type Bin } from '@/lib/live';
import { call, tiktokConfigured, getAuth } from '@/lib/tiktok';

/** Read-only check of how TikTok's shipping labels line up with the day's buyer bins.
 *  It never combines, ships or changes anything on TikTok: it only reads orders, packages and label links. */

export type LabelPkg = { id: string; orderIds: string[]; label: 'ready' | 'not_yet' | 'blocked' | 'unknown'; url?: string; note?: string };
export type LabelBin = {
  no: number; buyer: string; lots: string[]; orders: number; packages: LabelPkg[];
  combinable: boolean; verdict: 'one' | 'combine' | 'several' | 'waiting' | 'practice';
};
export type LabelCheck = {
  day: string; example: boolean; connected: boolean; bins: LabelBin[];
  checks: { orders: Step; combine: Step; labels: Step };
  summary: { bins: number; one: number; combine: number; several: number; waiting: number; labelsReady: number; labelsTotal: number };
};
type Step = { ok: boolean | null; text: string };

const plain = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  if (/scope|permission|authori[sz]|access denied|not allowed|36009003|105005/i.test(m)) return 'Your TikTok connection isn’t allowed to do this yet';
  return m.replace(/^TikTok:\s*/, '').slice(0, 140);
};
const lotsOf = (b: Bin) => b.items.filter(i => !isCancelled(i.status)).map(i => (i.lot != null ? `#${i.lot}` : (i.label || 'Lot ?').slice(0, 18)));
const live = (b: Bin) => b.items.filter(i => !isCancelled(i.status));

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>) {
  const out: R[] = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

function summarise(day: string, bins: LabelBin[], example: boolean, connected: boolean, checks: LabelCheck['checks']): LabelCheck {
  const pk = bins.flatMap(b => b.packages);
  return {
    day, example, connected, bins, checks,
    summary: {
      bins: bins.length,
      one: bins.filter(b => b.verdict === 'one').length,
      combine: bins.filter(b => b.verdict === 'combine').length,
      several: bins.filter(b => b.verdict === 'several').length,
      waiting: bins.filter(b => b.verdict === 'waiting').length,
      labelsReady: pk.filter(p => p.label === 'ready').length, labelsTotal: pk.length,
    },
  };
}

/** What the screen looks like on a connected shop, built from the day's bins. Used on the demo and before TikTok is connected. */
function example(day: string, board: Awaited<ReturnType<typeof binBoard>>): LabelCheck {
  const bins: LabelBin[] = board.bins.filter(b => live(b).length).map(b => {
    const items = live(b), many = items.length > 1;
    const packages: LabelPkg[] = many && b.no % 4 === 0
      ? items.map((it, k) => ({ id: `example-${b.no}-${k}`, orderIds: [it.orderId], label: 'ready' }))
      : [{ id: `example-${b.no}`, orderIds: items.map(i => i.orderId), label: b.no % 7 === 0 ? 'not_yet' : 'ready' }];
    const verdict: LabelBin['verdict'] = packages.some(p => p.label === 'not_yet') ? 'waiting' : packages.length === 1 ? 'one' : 'combine';
    return { no: b.no, buyer: b.buyer, lots: lotsOf(b), orders: items.length, packages, combinable: verdict === 'combine', verdict };
  });
  return summarise(day, bins, true, false, {
    orders: { ok: true, text: 'Example: orders read from TikTok' },
    combine: { ok: true, text: 'Example: TikTok says which orders can share a parcel' },
    labels: { ok: true, text: 'Example: label PDFs downloaded' },
  });
}

export async function labelCheck(day?: string): Promise<LabelCheck> {
  const board = await binBoard(day);
  if (!tiktokConfigured() || !(await getAuth())?.access_token) return example(board.day, board);

  const checks: LabelCheck['checks'] = {
    orders: { ok: null, text: 'Not checked' }, combine: { ok: null, text: 'Not checked' }, labels: { ok: null, text: 'Not checked' },
  };
  const real = board.bins.map(b => ({ b, items: live(b).filter(i => !i.orderId.startsWith('practice-')) }));
  const ids = [...new Set(real.flatMap(r => r.items.map(i => i.orderId)))];

  // 1. Which TikTok package is each order in?
  const pkgOf = new Map<string, string[]>(); // order id -> package ids
  try {
    for (let i = 0; i < ids.length; i += 50) {
      const d = await call('GET', '/order/202309/orders', { ids: ids.slice(i, i + 50).join(',') });
      for (const o of d?.orders || []) {
        const p = new Set<string>();
        for (const x of o.packages || []) if (x?.id) p.add(String(x.id));
        for (const l of o.line_items || []) if (l?.package_id) p.add(String(l.package_id));
        pkgOf.set(String(o.id), [...p]);
      }
    }
    checks.orders = { ok: true, text: `Read ${pkgOf.size} of ${ids.length} orders from TikTok` };
  } catch (e) { checks.orders = { ok: false, text: plain(e) }; }

  // 2. Which packages does TikTok say can be combined into one parcel?
  const combinable = new Set<string>(); // order ids TikTok would let us combine
  try {
    let token = '';
    for (let n = 0; n < 10; n++) {
      const q: Record<string, string> = { page_size: '50' }; if (token) q.page_token = token;
      const d = await call('GET', '/fulfillment/202309/combinable_packages/search', q);
      for (const g of d?.combinable_packages || d?.packages || []) for (const oid of g?.order_ids || (g?.orders || []).map((o: any) => o?.id) || []) combinable.add(String(oid));
      token = d?.next_page_token || ''; if (!token) break;
    }
    checks.combine = { ok: true, text: combinable.size ? `TikTok would let ${combinable.size} orders share a parcel` : 'TikTok isn’t offering to combine any orders right now' };
  } catch (e) { checks.combine = { ok: false, text: plain(e) }; }

  // 3. Is a label ready for each package?
  const allPkgs = new Map<string, string[]>(); // package id -> order ids
  for (const [oid, ps] of pkgOf) for (const p of ps) allPkgs.set(p, [...(allPkgs.get(p) || []), oid]);
  const label = new Map<string, Pick<LabelPkg, 'label' | 'url' | 'note'>>();
  if (allPkgs.size) {
    let blocked = 0, ready = 0;
    await pool([...allPkgs.keys()].slice(0, 300), 5, async id => {
      try {
        const d = await call('GET', `/fulfillment/202309/packages/${id}/shipping_documents`, { document_type: 'SHIPPING_LABEL' });
        if (d?.doc_url) { ready++; label.set(id, { label: 'ready', url: String(d.doc_url) }); } else label.set(id, { label: 'not_yet' });
      } catch (e) {
        const note = plain(e);
        if (note.startsWith('Your TikTok connection')) blocked++;
        label.set(id, { label: note.startsWith('Your TikTok connection') ? 'blocked' : 'not_yet', note });
      }
    });
    checks.labels = blocked && !ready ? { ok: false, text: 'Your TikTok connection isn’t allowed to download labels yet' }
      : { ok: true, text: `${ready} of ${allPkgs.size} labels ready to download` };
  } else if (checks.orders.ok) checks.labels = { ok: null, text: 'No TikTok packages yet. Labels appear once TikTok makes the parcels' };

  const bins: LabelBin[] = real.filter(r => live(r.b).length).map(({ b, items }) => {
    if (!items.length) return { no: b.no, buyer: b.buyer, lots: lotsOf(b), orders: live(b).length, packages: [], combinable: false, verdict: 'practice' as const };
    const pids = [...new Set(items.flatMap(i => pkgOf.get(i.orderId) || []))];
    const packages: LabelPkg[] = pids.map(id => ({ id, orderIds: allPkgs.get(id) || [], ...(label.get(id) || { label: 'unknown' as const }) }));
    const canCombine = pids.length > 1 && items.filter(i => combinable.has(i.orderId)).length > 1;
    const verdict: LabelBin['verdict'] = !packages.length || packages.some(p => p.label !== 'ready') ? 'waiting' : packages.length === 1 ? 'one' : canCombine ? 'combine' : 'several';
    return { no: b.no, buyer: b.buyer, lots: lotsOf(b), orders: items.length, packages, combinable: canCombine, verdict };
  });
  return summarise(board.day, bins, false, true, checks);
}
