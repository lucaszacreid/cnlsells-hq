import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { platformFees, PLATFORMS } from '@/lib/costing';
import { gbp } from '@/lib/money';
import { PageHeader, Card, Field, Grid, Stat, Empty } from '@/components/ui';
import { Submit, ConfirmDelete } from '@/components/client';
import { importCosts, clearCosts, deleteCost, addRule, deleteRule, saveCostSettings } from '@/lib/costActions';

export const dynamic = 'force-dynamic';

export default async function Costs({ searchParams }: { searchParams: Promise<{ q?: string; imported?: string; saved?: string; err?: string }> }) {
  await requireUser('owner');
  const sp = await searchParams, q = (sp.q || '').trim();
  const sql = db();
  const [[cnt], items, rules, [st], fees, invLines] = await Promise.all([
    sql`select count(*)::int n, coalesce(round(avg(cost_pence)),0)::int avg from product_costs`,
    q ? sql`select * from product_costs where sku ilike ${'%' + q + '%'} or name ilike ${'%' + q + '%'} order by name limit 100` : sql`select * from product_costs order by updated_at desc limit 50`,
    sql`select * from cost_rules order by keyword`,
    sql`select default_cost_pct from settings where id = 1`, platformFees(),
    sql`select l.description, l.unit_pence, i.supplier, i.order_date::text d, i.vat_pence > 0 vat from stock_invoice_lines l join stock_invoices i on i.id = l.invoice_id where l.unit_pence > 0 order by i.order_date desc, l.position limit 30`]);
  return (
    <>
      <PageHeader title="Item costs" sub="How each sale is costed when you have lots of products at different costs. The live screen checks, in order: this cost list (exact SKU or name), the lot ranges you set for that live, keyword rules, the live's default cost, and finally a % of the sale price." />
      {sp.imported && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Imported {sp.imported} item costs.</p>}
      {sp.saved && <p className="mb-4 rounded-lg bg-[#e3f1e8] p-3 text-sm font-semibold text-good">Saved.</p>}
      <Grid>
        <Stat tone="dark" label="Items with a cost" value={cnt.n.toLocaleString('en-GB')} sub={cnt.n ? `average ${gbp(cnt.avg)}` : 'import your list below'} />
        <Stat label="Keyword rules" value={rules.length} sub="e.g. “polo” = £9.00" />
        <Stat label="Fallback" value={Number(st?.default_cost_pct) ? `${Number(st.default_cost_pct)}% of price` : 'live default'} sub="when nothing else matches" />
      </Grid>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="1. Item cost list (best for lots of products)">
          <p className="mb-3 text-[14px] text-ink2">Paste or upload a spreadsheet with <b>SKU, name, cost</b> per item. Export it from your stock system, Shopify or a supplier sheet. The SKU should match the seller SKU on your listings. Without SKUs, the name must match the listing's item name. Costs should be what each unit really cost you (including VAT if you can't reclaim it).</p>
          <form action={importCosts} className="space-y-3">
            <textarea name="csv" rows={5} placeholder={'sku,name,cost\nTH-POLO-NVY-M,Tommy polo navy M,9.00\nHD-GRY-L,Grey hoodie L,5.40'} className="w-full font-mono text-[12px]" />
            <div className="flex flex-wrap items-center gap-3"><input type="file" name="file" accept=".csv,.txt,.tsv" className="text-[13px]" /><Submit>Import costs</Submit></div>
          </form>
          <form className="mt-4 flex gap-2"><input name="q" defaultValue={q} placeholder="Search SKU or name" /><button className="rounded-lg border border-line px-3 text-sm font-bold">Search</button></form>
          {items.length === 0 ? <div className="mt-3"><Empty>{q ? 'Nothing matches.' : 'No item costs yet.'}</Empty></div> : (
            <div className="mt-3 max-h-80 overflow-auto"><table className="t"><thead><tr><th>SKU</th><th>Name</th><th className="r">Cost</th><th></th></tr></thead><tbody>
              {items.map((i: any) => <tr key={i.id}><td className="font-mono text-[12px]">{i.sku || '—'}</td><td>{i.name || '—'}</td><td className="r">{gbp(i.cost_pence)}</td><td className="r"><ConfirmDelete label="×" message="Remove this cost?" action={deleteCost.bind(null, i.id)} /></td></tr>)}
            </tbody></table></div>)}
          {cnt.n > 0 && <div className="mt-3"><ConfirmDelete label="Clear the whole list" message={`Delete all ${cnt.n} item costs?`} action={clearCosts} /></div>}
        </Card>
        <div className="space-y-6">
          <Card title="2. Lot ranges (for auctions)">
            <p className="text-[14px] text-ink2">Auction listings are usually lot numbers ("Lot 214", "ITEM ON SCREEN 214"), so a cost list can't match them. Instead, when you start a live, or during it, say which lots are which stock: <code className="text-[13px]">1-150 9.00 Tommy polos</code>. The live screen reads the lot number from each sale.</p>
          </Card>
          <Card title="3. Keyword rules">
            <p className="mb-3 text-[14px] text-ink2">If the item name contains a word, use that cost. The longest matching keyword wins, so "tommy polo" beats "polo".</p>
            {rules.length > 0 && <table className="t mb-3"><tbody>{rules.map((r: any) => <tr key={r.id}><td>“{r.keyword}”</td><td className="r">{gbp(r.cost_pence)}</td><td className="text-ink2">{r.note}</td><td className="r"><ConfirmDelete label="×" message="Remove this rule?" action={deleteRule.bind(null, r.id)} /></td></tr>)}</tbody></table>}
            <form action={addRule} className="grid grid-cols-[1fr_100px_auto] items-end gap-2"><Field label="Name contains"><input name="keyword" placeholder="e.g. polo" required /></Field><Field label="£ each"><input name="cost" inputMode="decimal" required /></Field><Submit variant="light">Add</Submit></form>
            {invLines.length > 0 && <details className="mt-4"><summary className="cursor-pointer text-[13px] font-bold">Make rules from your stock invoices</summary>
              <ul className="mt-2 max-h-64 space-y-1 overflow-auto text-[13px]">{invLines.map((l: any, i: number) => { const each = Math.round(Number(l.unit_pence) * (l.vat ? 1.2 : 1)); const kw = String(l.description).toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w: string) => w.length > 3 && !['mens', 'ladies', 'womens', 'with'].includes(w)).slice(0, 2).join(' ');
                return <li key={i}><form action={addRule} className="flex items-center gap-2"><input type="hidden" name="cost" value={(each / 100).toFixed(2)} /><input type="hidden" name="note" value={`${l.supplier} ${l.d}`} /><input name="keyword" defaultValue={kw} className="w-36 py-1 text-[12px]" /><span className="flex-1 truncate text-ink2">{l.description}</span><span>{gbp(each)}</span><button className="rounded-md border border-line px-2 py-0.5 font-bold">Add</button></form></li>; })}</ul>
              <p className="mt-1 text-[12px] text-ink2">Costs include VAT where the invoice charged it, since you can't reclaim it.</p></details>}
          </Card>
          <Card title="4. Fallback and platform fees">
            <form action={saveCostSettings} className="space-y-3">
              <Field label="If nothing matches and the live has no default: stock cost as % of the sale price"><input name="default_cost_pct" inputMode="decimal" defaultValue={Number(st?.default_cost_pct) || ''} placeholder="e.g. 45" /></Field>
              <table className="t"><thead><tr><th>Platform</th><th className="r">Fees %</th><th className="r">+ £ per order</th></tr></thead><tbody>
                {PLATFORMS.map(([k, l]) => <tr key={k}><td>{l}</td><td className="r"><input name={`pct_${k}`} inputMode="decimal" defaultValue={fees[k]?.pct ?? 0} className="w-20 text-right" /></td><td className="r"><input name={`fixed_${k}`} inputMode="decimal" defaultValue={((fees[k]?.fixed ?? 0) / 100).toFixed(2)} className="w-20 text-right" /></td></tr>)}
              </tbody></table>
              <p className="text-[12px] text-ink2">TikTok's 5.1% is from your own settlements. The Whatnot and eBay figures are starting guesses: check them against a payout and correct them.</p>
              <Submit>Save</Submit>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
