/** FulfylLive wordmark: "FULFYL" with a hivis "LIVE" tag and a recording dot. */
export function Logo({ size = 22, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 leading-none" style={{ fontSize: size }}>
      <span className={`display ${dark ? 'text-ink' : 'text-white'}`}>Fulfyl</span>
      <span className="display inline-flex items-center gap-1 rounded-md bg-hivis px-1.5 py-0.5 text-ink" style={{ fontSize: size * 0.8 }}>
        <span className="inline-block h-[0.4em] w-[0.4em] animate-pulse rounded-full bg-[#e8352b]" />Live
      </span>
    </span>
  );
}
