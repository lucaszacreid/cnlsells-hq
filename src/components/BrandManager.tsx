'use client';
import { useState } from 'react';
import { addBrand, deleteBrand } from '@/lib/overlayActions';

/** Save brand logos once; pick them during a live. Logos are shrunk in the browser before upload. */
async function shrink(file: File): Promise<string> {
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const scale = Math.min(1, 480 / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

export function BrandManager({ brands }: { brands: { id: number; name: string; logo: string | null }[] }) {
  const [name, setName] = useState(''); const [logo, setLogo] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {brands.map(b => <div key={b.id} className="flex items-center gap-2 rounded-lg border border-line bg-white px-2 py-1.5">
          {b.logo ? <img src={b.logo} alt="" className="h-7 max-w-[80px] object-contain" /> : <span className="text-[11px] text-ink2">no logo</span>}
          <span className="text-[13px] font-bold">{b.name}</span>
          <button type="button" onClick={() => deleteBrand(b.id)} className="text-[12px] text-bad" aria-label={`Remove ${b.name}`}>×</button>
        </div>)}
        {!brands.length && <p className="text-[13px] text-ink2">No brands yet.</p>}
      </div>
      <form className="flex flex-wrap items-end gap-2" onSubmit={async e => { e.preventDefault(); setBusy(true); const r = await addBrand(name, logo); setBusy(false); if (r?.error) setMsg(r.error); else { setName(''); setLogo(''); setMsg('Added ✓'); (e.target as HTMLFormElement).reset(); } }}>
        <label className="text-[13px]"><span className="mb-1 block font-semibold">Brand</span><input value={name} onChange={e => setName(e.target.value)} placeholder="Tommy Hilfiger" className="w-44" /></label>
        <label className="text-[13px]"><span className="mb-1 block font-semibold">Logo (PNG with see-through background works best)</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e => { const f = e.target.files?.[0]; if (f) setLogo(await shrink(f)); }} className="text-[12px]" /></label>
        {logo && <img src={logo} alt="" className="h-9 rounded bg-white object-contain p-1 ring-1 ring-line" />}
        <button disabled={busy || !name.trim()} className="rounded-lg bg-ink px-4 py-2 text-sm font-bold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Add brand'}</button>
        {msg && <span className="text-[13px] font-semibold">{msg}</span>}
      </form>
    </div>
  );
}
