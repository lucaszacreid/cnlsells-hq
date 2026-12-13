import { BRAND } from '@/lib/brand';
export function Logo({ size = 56 }: { size?: number }) {
  return (
    <div className="grid shrink-0 place-items-center rounded-full bg-ink text-white ring-2 ring-taupe" style={{ width: size, height: size }} aria-label={BRAND.name}>
      <div className="text-center leading-none">
        <div className="display" style={{ fontSize: size * 0.42 }}>{BRAND.mark}</div>
        <div className="display" style={{ fontSize: size * 0.105, marginTop: size * 0.02, letterSpacing: '.02em' }}>{BRAND.markSub}</div>
      </div>
    </div>
  );
}
