import { NextResponse } from 'next/server';
import { getDocumentProxy } from 'unpdf';
import { getUser } from '@/lib/auth';
import { getSettings } from '@/lib/finance';
import { parseInvoice } from '@/lib/invoiceParse';

export const maxDuration = 30;

export async function POST(req: Request) {
  const u = await getUser();
  if (!u || u.role !== 'owner') return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  const file = (await req.formData()).get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'No file' }, { status: 400 });
  try {
    const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
    const out: string[] = [];
    for (let p = 1; p <= Math.min(pdf.numPages, 10); p++) {
      const tc = await (await pdf.getPage(p)).getTextContent();
      const items = (tc.items as any[]).filter(i => i.str && i.str.trim()).map(i => ({ s: i.str as string, x: i.transform[4] as number, y: i.transform[5] as number }));
      const L: { y: number; its: typeof items }[] = [];
      for (const it of items) { let l = L.find(l => Math.abs(l.y - it.y) < 3); if (!l) { l = { y: it.y, its: [] }; L.push(l); } l.its.push(it); }
      L.sort((a, b) => b.y - a.y);
      for (const l of L) out.push(l.its.sort((a, b) => a.x - b.x).map(i => i.s).join(' '));
    }
    if (out.join('').trim().length < 20) return NextResponse.json({ error: "This PDF has no readable text (it may be a scan or photo). Enter it by hand below and attach the PDF afterwards." }, { status: 422 });
    const s = await getSettings();
    return NextResponse.json(parseInvoice(out, [s.legal_name, s.business_name]));
  } catch (e: any) {
    return NextResponse.json({ error: "Couldn't read that PDF: " + (e?.message || 'unknown error') }, { status: 422 });
  }
}
