// Branding comes from env so the same code can run for more than one company (set per Vercel project).
const e = (k: string, d: string) => (process.env[k] && process.env[k]!.trim()) || d;
export const BRAND = {
  name: e('NEXT_PUBLIC_BRAND_NAME', 'Butterflybrands'),
  mark: e('NEXT_PUBLIC_BRAND_MARK', 'BB'),
  markSub: e('NEXT_PUBLIC_BRAND_MARK_SUB', 'BUTTERFLY'),
  /** Optional logo image (a path in /public, e.g. /brands/labelzio-mark.png) shown in place of the text badge. */
  logo: e('NEXT_PUBLIC_BRAND_LOGO', ''),
};
/** Optional colour overrides per deployment (hex). Unset = the original HQ colours. */
export const THEME: Record<string, string> = Object.fromEntries(
  ([['--color-ink', 'NEXT_PUBLIC_BRAND_INK'], ['--color-paper', 'NEXT_PUBLIC_BRAND_PAPER'], ['--color-gold', 'NEXT_PUBLIC_BRAND_ACCENT'], ['--color-taupe', 'NEXT_PUBLIC_BRAND_MUTED']] as const)
    .map(([v, k]) => [v, (process.env[k] || '').trim()]).filter(([, x]) => /^#[0-9a-f]{3,8}$/i.test(x)));
/** This deployment's own address (Vercel sets VERCEL_PROJECT_PRODUCTION_URL). */
export const SITE = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://cnlsells-hq.vercel.app');
/** Accountant's name for help text; the original HQ keeps its own accountant. */
export const ACCOUNTANT = process.env.NEXT_PUBLIC_ACCOUNTANT || (process.env.NEXT_PUBLIC_BRAND_NAME ? 'your accountant' : 'Burgoyne Carey');
