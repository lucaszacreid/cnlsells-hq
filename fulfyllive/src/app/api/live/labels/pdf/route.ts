import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { requireUser } from '@/lib/auth';
import { labelCheck } from '@/lib/labels';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const W = 288, H = 432; // 4x6 inches in points

/** Every ready label for the day, merged into one PDF in bin order (bin 1 first).
 *  With ?slips=1, a small bin slip goes before each bin's label(s). */
export async function GET(req: Request) {
  await requireUser('owner');
  const u = new URL(req.url), day = u.searchParams.get('day'), slips = u.searchParams.get('slips') === '1';
  const data = await labelCheck(day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined);
  const out = await PDFDocument.create();
  const bold = await out.embedFont(StandardFonts.HelveticaBold), reg = await out.embedFont(StandardFonts.Helvetica);

  const slip = (no: number, buyer: string, lots: string[], labels: number) => {
    const p = out.addPage([W, H]);
    p.drawText('BIN', { x: 24, y: H - 60, size: 22, font: bold });
    p.drawText(String(no), { x: 24, y: H - 190, size: 130, font: bold });
    p.drawText(`@${buyer}`.slice(0, 30), { x: 24, y: H - 230, size: 18, font: bold });
    p.drawText(`${lots.length} item${lots.length === 1 ? '' : 's'}${labels > 1 ? ` · ${labels} labels` : ''}`, { x: 24, y: H - 254, size: 13, font: reg });
    let y = H - 285, line = '';
    for (const l of lots) { if ((line + ' ' + l).length > 34) { p.drawText(line.trim(), { x: 24, y, size: 13, font: reg }); y -= 18; line = ''; } line += ' ' + l; }
    if (line) p.drawText(line.trim(), { x: 24, y, size: 13, font: reg });
  };
  const exampleLabel = (no: number, buyer: string, k: number, of: number) => {
    const p = out.addPage([W, H]);
    p.drawRectangle({ x: 10, y: 10, width: W - 20, height: H - 20, borderColor: rgb(0, 0, 0), borderWidth: 2 });
    p.drawText('EXAMPLE LABEL', { x: 24, y: H - 44, size: 16, font: bold });
    p.drawText('Your real TikTok label prints here', { x: 24, y: H - 64, size: 10, font: reg });
    p.drawText(`@${buyer}`.slice(0, 30), { x: 24, y: H - 110, size: 16, font: bold });
    for (let i = 0; i < 38; i++) p.drawRectangle({ x: 24 + i * 6.3, y: 150, width: i % 3 ? 2 : 4, height: 80, color: rgb(0, 0, 0) });
    p.drawText(`Bin ${no}${of > 1 ? ` · label ${k + 1} of ${of}` : ''}`, { x: 24, y: 40, size: 14, font: bold });
  };

  let added = 0, skipped = 0;
  for (const b of data.bins) {
    const ready = b.packages.filter(p => p.label === 'ready');
    if (!ready.length) { skipped++; continue; }
    if (slips) slip(b.no, b.buyer, b.lots, ready.length);
    for (const [k, p] of ready.entries()) {
      if (data.example) { exampleLabel(b.no, b.buyer, k, ready.length); added++; continue; }
      try {
        const r = await fetch(p.url!, { cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        const src = await PDFDocument.load(await r.arrayBuffer());
        for (const pg of await out.copyPages(src, src.getPageIndices())) out.addPage(pg);
        added++;
      } catch { skipped++; }
    }
  }
  if (!added) {
    const p = out.addPage([W, H]);
    p.drawText('No labels ready yet', { x: 24, y: H - 60, size: 18, font: bold });
    p.drawText('TikTok makes labels about an hour after the live.', { x: 24, y: H - 84, size: 10, font: reg });
  }
  const bytes = await out.save();
  return new Response(Buffer.from(bytes), { headers: {
    'content-type': 'application/pdf', 'cache-control': 'no-store, private',
    'content-disposition': `inline; filename="labels-${data.day}${slips ? '-with-slips' : ''}.pdf"`, 'x-skipped': String(skipped),
  } });
}
