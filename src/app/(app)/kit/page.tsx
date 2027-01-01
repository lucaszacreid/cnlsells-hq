import { requireUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { PageHeader, Card, Field, Empty } from '@/components/ui';
import { Submit } from '@/components/client';
import { addKitItem, deleteKitItem } from './actions';

export const dynamic = 'force-dynamic';

const shop = (u: string) => { try { const h = new URL(u).hostname.replace(/^www\./, ''); return h.includes('amazon') ? 'Amazon' : h; } catch { return 'link'; } };

export default async function Kit() {
  const me = await requireUser();
  const owner = me.role === 'owner';
  const rows: any[] = await db()`select * from kit_items order by section, sort, id`;
  const groups = new Map<string, any[]>();
  for (const r of rows) { const k = r.section || 'Equipment & supplies'; groups.set(k, [...(groups.get(k) || []), r]); }
  return (
    <>
      <PageHeader title="Setup kit" sub="The equipment and supplies we use, with where to buy them. Reorder from here when you run low." />
      {!rows.length && <Empty>Nothing on the list yet.{owner ? ' Add your first item below.' : ''}</Empty>}
      {[...groups].map(([section, items]) => (
        <Card key={section} title={section} className="mb-6">
          <ul className="divide-y divide-line">
            {items.map(r => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <div className="font-extrabold">{r.name}</div>
                  {r.note && <div className="text-[14px] text-ink2">{r.note}</div>}
                </div>
                {r.url && <a href={r.url} target="_blank" rel="noopener noreferrer" className="rounded-full bg-ink px-4 py-2 text-sm font-bold text-white">Buy on {shop(r.url)} ↗</a>}
                {owner && <form action={deleteKitItem.bind(null, r.id)}><button className="text-sm font-bold text-red underline" title="Remove from the list">Remove</button></form>}
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {owner && (
        <Card title="Add an item">
          <form action={addKitItem} className="grid gap-3 sm:grid-cols-2">
            <Field label="Item"><input name="name" required placeholder="e.g. Label printer (4x6)" /></Field>
            <Field label="Section"><input name="section" placeholder="e.g. Packing" defaultValue={rows[0]?.section || ''} /></Field>
            <Field label="Link (where to buy)"><input name="url" type="url" placeholder="https://…" /></Field>
            <Field label="Note"><input name="note" placeholder="Why this one, size, how many to keep…" /></Field>
            <div className="sm:col-span-2"><Submit>Add to kit</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
