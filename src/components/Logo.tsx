import { BRAND } from '@/lib/brand';
export function Logo({ size = 56 }: { size?: number }) {
  if (BRAND.logo) return (
    <div className="grid shrink-0 place-items-center rounded-full bg-paper ring-2 ring-taupe" style={{ width: size, height: size }} aria-label={BRAND.name}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={BRAND.logo} alt={BRAND.name} style={{ width: size * 0.62, height: size * 0.62, objectFit: 'contain' }} />
    </div>
  );
  return (
    <div className="grid shrink-0 place-items-center rounded-full bg-ink text-white ring-2 ring-taupe" style={{ width: size, height: size }} aria-label={BRAND.name}>
      <div className="text-center leading-none">
        <div className="display" style={{ fontSize: size * 0.42 }}>{BRAND.mark}</div>
        <div className="display" style={{ fontSize: size * 0.105, marginTop: size * 0.02, letterSpacing: '.02em' }}>{BRAND.markSub}</div>
      </div>
    </div>
  );
}
