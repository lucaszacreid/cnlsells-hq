export function Logo({ size = 56 }: { size?: number }) {
  return (
    <div className="grid shrink-0 place-items-center rounded-full bg-ink text-white ring-2 ring-taupe" style={{ width: size, height: size }} aria-label="CNL Sells">
      <div className="text-center leading-none">
        <div className="display" style={{ fontSize: size * 0.4 }}>CNL</div>
        <div className="display" style={{ fontSize: size * 0.13, marginTop: size * 0.02 }}>SELLS</div>
      </div>
    </div>
  );
}
