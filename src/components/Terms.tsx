import { termsBlocks } from '@/lib/terms';

export function Terms({ text, small }: { text: string; small?: boolean }) {
  return (
    <div className={small ? 'columns-1 gap-8 text-[11px] leading-snug sm:columns-2' : 'space-y-3 text-[14px]'}>
      {termsBlocks(text).map((b, i) => (
        <div key={i} className="break-inside-avoid pb-2">
          {b.h && <div className="font-bold">{b.h}</div>}
          {b.p.map((p, j) => <p key={j} className={small ? 'mt-0.5' : 'mt-1'}>{p}</p>)}
        </div>
      ))}
    </div>
  );
}
