'use client';
import { useState } from 'react';
import { addBrand, deleteBrand, setShopLogo, setLogoMono } from '@/lib/overlayActions';

/** Save brand logos once; pick them during a live. Logos are shrunk in the browser before upload. */
/** Shrinks the logo and makes a plain white background see-through, so it sits cleanly on the dark banner. */
async function shrink(file: File, knockout = true): Promise<string> {
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const scale = Math.min(1, 480 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  const x = c.getContext('2d')!; x.drawImage(img, 0, 0, c.width, c.height);
  if (knockout) {
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
    const corner = (i: number) => p[i] > 230 && p[i + 1] > 230 && p[i + 2] > 230 && p[i + 3] > 200;
    const w = c.width, hgt = c.height;
    if ([0, (w - 1) * 4, (hgt - 1) * w * 4, (hgt * w - 1) * 4].every(corner)) // only when the background really is white
      for (let i = 0; i < p.length; i += 4) { const m = Math.min(p[i], p[i + 1], p[i + 2]); if (m > 235) p[i + 3] = 0; else if (m > 205) p[i + 3] = Math.round(p[i + 3] * (235 - m) / 30); }
    x.putImageData(d, 0, 0);
  }
  return c.toDataURL('image/png');
}

export function BrandManager({ brands, shopLogo, logoMono }: { brands: { id: number; name: string; logo: string | null }[]; shopLogo?: string | null; logoMono?: boolean }) {
  const [mono, setMono] = useState(logoMono !== false); const [shop, setShop] = useState(shopLogo || ''); const [shopMsg, setShopMsg] = useState('');
  const [name, setName] = useState(''); const [logo, setLogo] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const tile = (src: string, h = 'h-7') => mono
    ? <span className="inline-flex items-center rounded-md bg-[#17130a] px-2 py-1"><img src={src} alt="" className={`${h} max-w-[90px] object-contain`} style={{ filter: 'brightness(0) invert(1)' }} /></span>
    : <img src={src} alt="" className={`${h} max-w-[90px] rounded bg-white object-contain p-0.5`} />;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 rounded-lg bg-paper p-3">
        <div><div className="text-[13px] font-bold">Your shop logo</div><div className="text-[12px] text-ink2">Shown on the banner instead of your name when no brand is picked.</div></div>
        {shop ? tile(shop, 'h-9') : <span className="text-[12px] text-ink2">none yet</span>}
        <input type="file" accept="image/png,image/jpeg,image/webp" className="text-[12px]" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; const d = await shrink(f); const r = await setShopLogo(d); if (r?.error) setShopMsg(r.error); else { setShop(d); setShopMsg('Saved ✓'); } }} />
        {shop && <button type="button" onClick={async () => { await setShopLogo(''); setShop(''); }} className="text-[12px] underline">remove</button>}
        {shopMsg && <span className="text-[12px] font-semibold">{shopMsg}</span>}
      </div>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={mono} onChange={e => { setMono(e.target.checked); setLogoMono(e.target.checked); }} /> Show logos uncoloured (white on the dark banner). Works best with logos on a see-through or white background.</label>
      <div className="flex flex-wrap gap-2">
        {brands.map(b => <div key={b.id} className="flex items-center gap-2 rounded-lg border border-line bg-white px-2 py-1.5">
          {b.logo ? tile(b.logo) : <span className="text-[11px] text-ink2">no logo</span>}
          <span className="text-[13px] font-bold">{b.name}</span>
          <button type="button" onClick={() => deleteBrand(b.id)} className="text-[12px] text-bad" aria-label={`Remove ${b.name}`}>×</button>
        </div>)}
        {!brands.length && <p className="text-[13px] text-ink2">No brands yet.</p>}
      </div>
      <form className="flex flex-wrap items-end gap-2" onSubmit={async e => { e.preventDefault(); setBusy(true); const r = await addBrand(name, logo); setBusy(false); if (r?.error) setMsg(r.error); else { setName(''); setLogo(''); setMsg('Added ✓'); (e.target as HTMLFormElement).reset(); } }}>
        <label className="text-[13px]"><span className="mb-1 block font-semibold">Brand</span><input value={name} onChange={e => setName(e.target.value)} placeholder="Tommy Hilfiger" className="w-44" /></label>
        <label className="text-[13px]"><span className="mb-1 block font-semibold">Logo (PNG with see-through background works best)</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e => { const f = e.target.files?.[0]; if (f) setLogo(await shrink(f)); }} className="text-[12px]" /></label>
        {logo && tile(logo, 'h-9')}
        <button disabled={busy || !name.trim()} className="rounded-lg bg-ink px-4 py-2 text-sm font-bold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Add brand'}</button>
        {msg && <span className="text-[13px] font-semibold">{msg}</span>}
      </form>
    </div>
  );
}
