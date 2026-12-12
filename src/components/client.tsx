'use client';
import { useState, useTransition, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { useRouter } from 'next/navigation';

export function Submit({ children, className = '', variant = 'dark' }: { children: ReactNode; className?: string; variant?: 'dark' | 'light' }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className={`inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-[15px] font-bold disabled:opacity-50 ${variant === 'dark' ? 'bg-ink text-white hover:bg-ink2' : 'border-2 border-ink bg-white text-ink'} ${className}`}>
      {pending ? 'Saving…' : children}
    </button>
  );
}

export function ConfirmDelete({ action, label = 'Delete', message = 'Delete this? This cannot be undone.' }: { action: () => Promise<void>; label?: string; message?: string }) {
  const [p, start] = useTransition();
  return (
    <button type="button" disabled={p} onClick={() => { if (confirm(message)) start(() => action()); }}
      className="inline-flex min-h-9 items-center rounded-lg border-2 border-red px-3 text-[13px] font-bold text-red hover:bg-red hover:text-white disabled:opacity-50">
      {p ? '…' : label}
    </button>
  );
}

/** Shrinks phone photos so uploads stay small and fast (keeps PDFs and other files as they are). */
export async function shrink(f: File): Promise<File> {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(f.type) || f.size < 900_000) return f;
  try {
    const bmp = await createImageBitmap(f);
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    return blob ? new File([blob], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f;
  } catch { return f; }
}

/** File input for plain forms: shrinks photos before the form is submitted. */
export function ReceiptInput({ name = 'receipt' }: { name?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <input type="file" name={name} accept="image/*,application/pdf" multiple disabled={busy}
        className="block w-full rounded-xl border-2 border-dashed border-taupe-l p-3 text-sm"
        onChange={async e => {
          const el = e.currentTarget; const files = Array.from(el.files || []);
          if (!files.length) return;
          setBusy(true);
          const dt = new DataTransfer();
          for (const f of files) dt.items.add(await shrink(f));
          el.files = dt.files; setBusy(false);
        }} />
      {busy && <p className="mt-1 text-[12px] text-taupe">Preparing photo…</p>}
    </div>
  );
}

export function Uploader({ entity, entityId, enabled }: { entity: string; entityId: number; enabled: boolean }) {
  const [busy, setBusy] = useState('');
  const [hot, setHot] = useState(false);
  const router = useRouter();
  async function go(files: FileList | null) {
    if (!files?.length) return;
    for (const raw of Array.from(files)) {
      try {
        setBusy(`Uploading ${raw.name}…`);
        const f = await shrink(raw);
        if (f.size > 4_300_000) { alert(`${raw.name} is too big (max about 4 MB).`); continue; }
        const fd = new FormData(); fd.append('entity', entity); fd.append('id', String(entityId)); fd.append('file', f);
        const r = await fetch('/api/files', { method: 'POST', body: fd });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
      } catch (e: any) { alert('Upload failed: ' + (e?.message || e)); }
    }
    setBusy(''); router.refresh();
  }
  if (!enabled) return <p className="text-[13px] text-taupe">File uploads switch on once Vercel Blob storage is connected (see README).</p>;
  return (
    <label onDragOver={e => { e.preventDefault(); setHot(true); }} onDragLeave={() => setHot(false)}
      onDrop={e => { e.preventDefault(); setHot(false); go(e.dataTransfer.files); }}
      className={`flex min-h-20 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 text-center text-[14px] font-semibold ${hot ? 'border-ink bg-paper' : 'border-taupe-l'}`}>
      <input type="file" multiple className="hidden" accept="image/*,application/pdf,.csv,.xlsx,.xls,.doc,.docx" onChange={e => go(e.target.files)} />
      {busy || 'Drop invoices, receipts or photos here, or tap to choose'}
      <span className="mt-1 text-[12px] font-normal text-taupe">PDF, photos, spreadsheets</span>
    </label>
  );
}

export function CopyLink({ url, label = 'Copy link' }: { url: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(url); } catch { window.prompt('Copy this link', url); } setDone(true); setTimeout(() => setDone(false), 2000); }}
    className="rounded-lg border border-line px-3 py-1.5 text-[13px] font-bold">{done ? 'Copied ✓' : label}</button>;
}
