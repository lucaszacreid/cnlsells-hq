'use client';
import { useState } from 'react';
export function CopyText({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(text); } catch { window.prompt('Copy this', text); } setDone(true); setTimeout(() => setDone(false), 2000); }}
    className="rounded-lg border border-line px-2.5 py-1 text-[12px] font-bold">{done ? 'Copied ✓' : label}</button>;
}
