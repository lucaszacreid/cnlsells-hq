'use client';
export function PrintButton({ label = 'Print / save as PDF' }: { label?: string }) {
  return <button type="button" onClick={() => window.print()} className="inline-flex min-h-11 items-center rounded-xl bg-ink px-4 text-[15px] font-bold text-white">{label}</button>;
}
