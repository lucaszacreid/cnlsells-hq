import { NextResponse } from 'next/server';
import { getDocumentProxy } from 'unpdf';
import { getUser } from '@/lib/auth';
import { parseBankLines, parseColumnStatement, type PdfItem } from '@/lib/bankImport';

export const maxDuration = 60;

// Reads a PDF bank statement into transactions (statements from any UK bank with date / description / amount / balance columns).
export async function POST(req: Request) {
  const u = await getUser();
  if (!u || u.role !== 'owner') return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  const file = (await req.formData()).get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'No file' }, { status: 400 });
  try {
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const out: string[] = [];
    const pages: PdfItem[][] = [];
    for (let p = 1; p <= Math.min(pdf.numPages, 120); p++) {
      const tc = await (await pdf.getPage(p)).getTextContent();
      const items = (tc.items as any[]).filter(i => i.str && i.str.trim()).map(i => ({ s: (i.str as string).trim(), x: i.transform[4] as number, x1: (i.transform[4] as number) + (i.width as number), y: i.transform[5] as number }));
      pages.push(items);
      const L: { y: number; its: typeof items }[] = [];
      for (const it of items) { let l = L.find(l => Math.abs(l.y - it.y) < 3); if (!l) { l = { y: it.y, its: [] }; L.push(l); } l.its.push(it); }
      L.sort((a, b) => b.y - a.y);
      for (const l of L) out.push(l.its.sort((a, b) => a.x - b.x).map(i => i.s).join(' '));
    }
    if (out.join('').trim().length < 20) return NextResponse.json({ error: 'This PDF has no readable text (it may be a scan). Download the statement as CSV from your banking app instead.' }, { status: 422 });
    const col = parseColumnStatement(pages);
    if (col && col.rows.length) return NextResponse.json(col);
    return NextResponse.json(parseBankLines(out));
  } catch (e: any) {
    return NextResponse.json({ error: "Couldn't read that PDF: " + (e?.message || 'unknown error') }, { status: 422 });
  }
}
