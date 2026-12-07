'use client';
import { useState, useTransition, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { upload } from '@vercel/blob/client';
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

export function Uploader({ entity, entityId, save, enabled }: {
  entity: string; entityId: number; enabled: boolean;
  save: (a: { entity: string; entityId: number; url: string; filename: string; size: number }) => Promise<void>;
}) {
  const [busy, setBusy] = useState('');
  const [hot, setHot] = useState(false);
  const router = useRouter();
  async function go(files: FileList | null) {
    if (!files?.length) return;
    for (const f of Array.from(files)) {
      try {
        setBusy(`Uploading ${f.name}…`);
        const safe = f.name.replace(/[^\w.\-]+/g, '_');
        const b = await upload(`${entity}/${entityId}/${Date.now()}-${safe}`, f, { access: 'public', handleUploadUrl: '/api/upload' });
        await save({ entity, entityId, url: b.url, filename: f.name, size: f.size });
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
