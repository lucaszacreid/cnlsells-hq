// Which kind of business this HQ runs: the stock reseller (default) or a sports academy.
export const ACADEMY = process.env.NEXT_PUBLIC_MODE === 'academy';
/** Public demo with made-up data: shows the demo login and blocks password and account changes. */
export const DEMO = process.env.NEXT_PUBLIC_DEMO === '1';
