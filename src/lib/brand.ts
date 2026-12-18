// Branding comes from env so the same code can run for more than one company (set per Vercel project).
const e = (k: string, d: string) => (process.env[k] && process.env[k]!.trim()) || d;
export const BRAND = {
  name: e('NEXT_PUBLIC_BRAND_NAME', 'Butterflybrands'),
  mark: e('NEXT_PUBLIC_BRAND_MARK', 'BB'),
  markSub: e('NEXT_PUBLIC_BRAND_MARK_SUB', 'BUTTERFLY'),
};
/** This deployment's own address (Vercel sets VERCEL_PROJECT_PRODUCTION_URL). */
export const SITE = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'https://cnlsells-hq.vercel.app');
/** Accountant's name for help text; the original HQ keeps its own accountant. */
export const ACCOUNTANT = process.env.NEXT_PUBLIC_ACCOUNTANT || (process.env.NEXT_PUBLIC_BRAND_NAME ? 'your accountant' : 'Burgoyne Carey');
