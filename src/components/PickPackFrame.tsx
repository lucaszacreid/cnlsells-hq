'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

type Payload = { date: string; title: string; items: number; parcels: number; grossPence: number };

export function PickPackFrame({ save, canSave }: { save: (d: Payload) => Promise<number>; canSave: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [saved, setSaved] = useState<number | null>(null);
  useEffect(() => {
    const on = async (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== 'cnl-stream') return;
      const reply = (m: object) => ref.current?.contentWindow?.postMessage({ type: 'cnl-saved', ...m }, location.origin);
      if (!canSave) return reply({ ok: false, error: 'Only an owner login can save to Sales.' });
      try {
        const { date, title, items, parcels, grossPence } = e.data;
        const id = await save({ date, title, items, parcels, grossPence });
        setSaved(id); reply({ ok: true });
      } catch (err: any) { reply({ ok: false, error: err?.message || 'Save failed' }); }
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [save, canSave]);
  return (
    <>
      {saved && <div className="mb-4 rounded-2xl border-2 border-good bg-[#e3f1e8] p-4 font-semibold text-good">Stream saved to Sales. <Link href={`/sales/${saved}`} className="underline">Open it</Link> to add TikTok fees, payout and stock cost.</div>}
      <iframe ref={ref} src="/pickpack/index.html" title="Pick and pack" className="h-[calc(100vh-180px)] min-h-[720px] w-full rounded-2xl border border-line bg-white" />
    </>
  );
}
