export const toPence = (v: FormDataEntryValue | string | null | undefined): number => {
  const s = String(v ?? '').replace(/[£,\s]/g, '');
  if (!s) return 0;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
export const gbp = (p: number | null | undefined, opts: { dp?: boolean } = {}) => {
  const v = (p ?? 0) / 100;
  return v.toLocaleString('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: opts.dp === false ? 0 : 2, maximumFractionDigits: opts.dp === false ? 0 : 2 });
};
export const pounds = (p: number | null | undefined) => ((p ?? 0) / 100).toFixed(2);
export const pct = (n: number, d: number) => (d ? ((n / d) * 100).toFixed(1) + '%' : '—');
