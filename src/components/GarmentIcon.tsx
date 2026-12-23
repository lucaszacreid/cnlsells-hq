/** Simple line drawing of the garment type on the stream banner. Picks a shape from the "type of top" text. */
const TEE = 'M22 8 L12 12 L4 22 L11 28 L16 24 L16 56 L48 56 L48 24 L53 28 L60 22 L52 12 L42 8 Q32 16 22 8 Z';
const LONG = 'M22 8 L12 11 L6 20 L3 50 L11 51 L15.5 28 L16 56 L48 56 L48.5 28 L53 51 L61 50 L58 20 L52 11 L42 8 Q32 15 22 8 Z';

export type Garment = 'tee' | 'polo' | 'hoodie' | 'sweat' | 'qzip' | 'shirt' | 'rugby' | 'jacket' | 'fleece' | 'knit';

export function garmentOf(label: string): Garment | null {
  const s = (label || '').toLowerCase();
  if (!s) return null;
  if (/polo/.test(s)) return 'polo';
  if (/hood/.test(s)) return 'hoodie';
  if (/quarter|1\/4|half zip|1\/2/.test(s)) return 'qzip';
  if (/rugby/.test(s)) return 'rugby';
  if (/jacket|coat|gilet|windbreaker|track top/.test(s)) return 'jacket';
  if (/fleece/.test(s)) return 'fleece';
  if (/knit|jumper|sweater|cardigan/.test(s)) return 'knit';
  if (/sweat|crew/.test(s)) return 'sweat';
  if (/shirt/.test(s) && !/t-?shirt|tee/.test(s)) return 'shirt';
  return 'tee';
}

export function GarmentIcon({ kind, className }: { kind: Garment; className?: string }) {
  const long = kind !== 'tee' && kind !== 'polo';
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d={long ? LONG : TEE} {...p} fill="currentColor" fillOpacity={0.14} />
      {kind === 'polo' && <><path d="M25 9 L32 17 L39 9" {...p} /><path d="M32 17 V28" {...p} /><circle cx="32" cy="21" r="1.1" fill="currentColor" /><circle cx="32" cy="25" r="1.1" fill="currentColor" /></>}
      {kind === 'hoodie' && <><path d="M22 8 Q23 1.5 32 1.5 Q41 1.5 42 8" {...p} /><path d="M29 14 V22 M35 14 V22" {...p} /><path d="M22 40 H42 L45 50 H19 Z" {...p} /></>}
      {kind === 'sweat' && <><path d="M17 52 H47 M4 46 L11.5 47 M52.5 47 L60 46" {...p} /><path d="M26 10 Q32 14 38 10" {...p} /></>}
      {kind === 'qzip' && <><path d="M24 9 V5 H40 V9" {...p} /><path d="M32 5 V27" {...p} /><circle cx="32" cy="27" r="1.4" fill="currentColor" /></>}
      {kind === 'shirt' && <><path d="M24 8 L29 17 L32 12 L35 17 L40 8" {...p} /><path d="M32 12 V56" {...p} /><circle cx="34.5" cy="24" r="1" fill="currentColor" /><circle cx="34.5" cy="33" r="1" fill="currentColor" /><circle cx="34.5" cy="42" r="1" fill="currentColor" /></>}
      {kind === 'rugby' && <><path d="M25 9 L32 17 L39 9" {...p} /><path d="M16 32 H48 M16 42 H48" {...p} strokeWidth={4} strokeOpacity={0.55} /></>}
      {kind === 'jacket' && <><path d="M32 12 V56" {...p} /><path d="M24 8 L32 14 L40 8" {...p} /><path d="M20 40 H27 M37 40 H44" {...p} /></>}
      {kind === 'fleece' && <><path d="M24 9 V5 H40 V9" {...p} /><path d="M32 5 V56" {...p} />{[24, 34, 44].map(y => [22, 42].map(x => <circle key={`${x}${y}`} cx={x} cy={y} r="1" fill="currentColor" />))}</>}
      {kind === 'knit' && <><path d="M26 10 Q32 14 38 10" {...p} /><path d="M24 22 l3 4 l-3 4 l3 4 l-3 4 l3 4 l-3 4 M40 22 l-3 4 l3 4 l-3 4 l3 4 l-3 4 l3 4" {...p} strokeWidth={1.6} /><path d="M17 52 H47" {...p} /></>}
    </svg>
  );
}
