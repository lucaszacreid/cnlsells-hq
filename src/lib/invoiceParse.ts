import { ACCOUNTANT } from './brand';
// Reads a supplier invoice from its text lines (in reading order) into a draft the user checks before saving.

export type DraftLine = { sku: string; description: string; qty: number; unit_pence: number; net_pence: number; vat_pence: number; is_charge: boolean };
export type InvoiceDraft = {
  supplier: string; invoice_no: string; date: string; due_date: string; billed_to: string;
  lines: DraftLine[]; doc_net: number | null; doc_vat: number | null; doc_total: number | null; warnings: string[];
};

const NUM = /^£?-?\d[\d,]*(\.\d+)?%?$/;
const val = (t: string) => Number(t.replace(/[£,%]/g, ''));
const pence = (n: number) => Math.round(n * 100);
const ukDate = (s: string) => { const m = s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/); if (!m) return ''; const y = m[3].length === 2 ? '20' + m[3] : m[3]; return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; };
const CHARGE = /carriage|delivery|shipping|postage|freight|courier|transport|handling/i;

/** Tries to read one text line as an invoice line: description … qty unit-price net [vat]. */
export function parseLine(line: string): DraftLine | null {
  const toks = line.trim().split(/\s+/);
  let k = toks.length; while (k > 0 && NUM.test(toks[k - 1])) k--;
  const tail = toks.slice(k);
  if (tail.length < 3 || k === 0) return null;
  const nums = tail.map(t => ({ t, v: val(t), pct: t.endsWith('%') }));
  for (let a = 0; a < nums.length; a++) for (let b = a + 1; b < nums.length; b++) for (let c = b + 1; c < nums.length; c++) {
    const q = nums[a], u = nums[b], n = nums[c];
    if (q.pct || u.pct || n.pct || q.v <= 0 || n.v <= 0) continue;
    if (Math.abs(q.v * u.v - n.v) <= Math.max(0.02, n.v * 0.005)) {
      const after = nums.slice(c + 1).filter(x => !x.pct);
      const vat = after.length && after[0].v <= n.v * 0.25 + 0.01 ? after[0].v : 0;
      let desc = toks.slice(0, k).concat(tail.slice(0, a).filter(t => !NUM.test(t))).join(' ');
      let sku = '';
      const first = toks[0];
      if (k > 1 && /\d/.test(first) && !/[a-z]/.test(first) && first.length >= 3) { sku = first; desc = toks.slice(1, k).join(' '); }
      if (!/[a-z]/i.test(desc)) return null;
      return { sku, description: desc, qty: q.v, unit_pence: pence(u.v), net_pence: pence(n.v), vat_pence: pence(vat), is_charge: CHARGE.test(desc) };
    }
  }
  return null;
}

export function parseInvoice(lines: string[], ourNames: string[] = []): InvoiceDraft {
  const text = lines.join('\n');
  const warnings: string[] = [];
  const items: DraftLine[] = [];
  let last: DraftLine | null = null, lastIdx = -1;
  lines.forEach((l, i) => {
    const d = parseLine(l);
    if (d) { items.push(d); last = d; lastIdx = i; return; }
    // a description that wraps onto the next line (all words, no figures)
    if (last && i <= lastIdx + 2 && /^[A-Z][A-Z0-9 &'\-\/.,()]{2,60}$/.test(l.trim()) && !/\d{3,}/.test(l) && !/total|vat|page|invoice/i.test(l)) { (last as DraftLine).description += ' ' + l.trim(); lastIdx = i; }
  });
  const grab = (re: RegExp) => { for (const l of lines) { const m = l.match(re); if (m) return m[1]; } return ''; };
  const money = (re: RegExp) => { const v = grab(re); return v ? pence(val(v)) : null; };
  const invoice_no = grab(/invoice\s*(?:no\.?|number|#|num)\s*[:\-]?\s*([A-Z]*\d[\w\-\/]*)/i) || grab(/\b((?:SIN|INV|IN)[-\/]?\d{3,})\b/i);
  const date = ukDate(grab(/(?:invoice|tax point)\s*date\s*[:\-]?\s*(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})/i) || grab(/(\d{1,2}\/\d{1,2}\/\d{4})/));
  const due_date = ukDate(grab(/due[^\d\n]{0,40}(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})/i));
  const doc_total = money(/total\s*(?:due|payable|amount|inc\.?\s*vat)?\s*(?:GBP|£)?\s*[:\-]?\s*£?\s*([\d,]+\.\d{2})/i);
  const doc_vat = money(/\bVAT\b(?:\s*(?:total|GBP|amount))?\s*[:\-]?\s*£?\s*([\d,]+\.\d{2})/);
  const doc_net = money(/\b(?:net|sub\s*-?total)\b(?:\s*(?:GBP|total|amount))?\s*[:\-]?\s*£?\s*([\d,]+\.\d{2})/i);
  const lower = ourNames.map(n => n.toLowerCase()).filter(Boolean);
  const companies = [...text.matchAll(/([A-Z][A-Za-z0-9&.,' ]{1,40}?\s(?:Ltd|LTD|Limited|LIMITED|LLP|PLC|plc))\b/g)].map(m => m[1].replace(/^[\s,.]+/, '').trim());
  const billed_to = grab(/(?:account name|invoice to|bill(?:ed)? to|sold to|customer(?: name)?)\s*[:\-]?\s*([A-Z][\w&.,' ]{2,50})/i).split(/\s+(?:your ref|invoice|date|account|total|a\/c|vat|order)\b/i)[0].trim();
  const supplier = companies.find(c => !lower.some(n => c.toLowerCase().includes(n)) && c.toLowerCase() !== billed_to.toLowerCase()) || '';

  if (!items.length) warnings.push("Couldn't find the line items. Add them below, or enter the totals by hand.");
  const net = items.reduce((a, l) => a + l.net_pence, 0), vat = items.reduce((a, l) => a + l.vat_pence, 0);
  if (doc_total != null && items.length && Math.abs(net + vat - doc_total) > 1) warnings.push(`The lines add up to £${((net + vat) / 100).toFixed(2)} but the invoice total says £${(doc_total / 100).toFixed(2)}. Check for missing lines (e.g. on another page).`);
  if (billed_to && lower.length && !lower.some(n => billed_to.toLowerCase().includes(n.replace(/\s*ltd$/, '')))) warnings.push(`This invoice is addressed to "${billed_to}", not your company. Stock bought in another company's name normally can't go in your company's accounts. Check with ${ACCOUNTANT} or ask the supplier to re-issue it.`);
  return { supplier, invoice_no, date, due_date, billed_to, lines: items, doc_net, doc_vat, doc_total, warnings };
}
