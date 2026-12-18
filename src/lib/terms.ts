// Default Conditions of Sale for wholesale / brokered stock. Editable in Settings.
// Plain text: a line starting "1." etc. is a heading, other lines are paragraphs. {company} is replaced with the registered name.
export const DEFAULT_TERMS = `1. These conditions
These conditions apply to every sale of goods by {company} ("we", "us") to the buyer named on the invoice ("you"). They apply instead of any terms you send us. They can only be changed in writing by one of our directors. Paying our invoice, or collecting or accepting the goods, confirms you accept them.

2. The goods
Our stock is clearance, end-of-line and surplus stock bought from third parties. Descriptions, sizes, colours and quantities are a guide, and size and colour mixes are as supplied unless we agree otherwise in writing. Goods are sold for resale, not as new retail stock, and may have minor marks, missing tags or no original packaging.

3. Availability and short supply
All orders depend on stock being available from our supplier. If we can only supply part of an order, you pay only for what we supply and we will refund or credit anything you have paid for the rest. A short supply does not entitle you to cancel the rest of the order or to claim any other loss.

4. Price and payment
Prices are in pounds sterling and are as shown on our invoice. Delivery or carriage is extra unless the invoice says it is included. While we are not registered for VAT, no VAT is charged; if we become VAT registered, VAT will be added at the applicable rate. Unless we agree otherwise in writing, you must pay in full, in cleared funds, before the goods are dispatched or collected. We may charge interest and compensation on late payments under the Late Payment of Commercial Debts (Interest) Act 1998.

5. Cancellation
Once you have confirmed an order and we have placed or paid for it with our supplier, you cannot cancel it. Any deposit is non-refundable unless we fail to supply the goods.

6. Delivery and collection
Delivery and stock dates are estimates and we are not liable for delays. Risk in the goods passes to you when they are delivered to you, collected by you, or handed to a carrier you have arranged. If you do not collect or accept delivery within 7 days of being told the goods are ready, we may charge for storage or resell them and keep any payment against our losses.

7. Ownership
The goods remain our property until we have received payment in full of all sums you owe us. Until then you must not sell, transfer or dispose of them, and you must keep them separate and identifiable as ours. If you do not pay when due, we may recover the goods and you allow us access to do so.

8. Checking the goods and claims
You must check the goods within 48 hours of delivery or collection. Any shortage, damage or incorrect item must be reported to us in writing, with photographs, within that 48 hours. After that the goods are treated as accepted and no claim will be considered. For a valid claim we will, at our choice, replace, credit or refund the affected items only. We do not accept claims for minor marks, missing tags or packaging (see section 2).

9. Brands and trade marks
Goods may be supplied debranded or as unbranded clearance stock. You must not advertise, list, describe or sell any goods using a brand name, logo or trade mark unless you have the legal right to do so. You are solely responsible for how you resell the goods, including any marketplace rules (such as TikTok Shop, Vinted or eBay) and consumer law. You will indemnify us against any claim, loss, penalty or cost arising from your breach of this section.

10. Our suppliers
Our supply sources are confidential. For 12 months after any order, you must not contact, or buy directly or through anyone else from, any supplier you identified through us or our paperwork.

11. Liability
Our total liability to you for any order is limited to the price you paid for the goods concerned. We are not liable for any loss of profit, loss of business, marketplace account suspension or penalty, or any indirect or consequential loss. Nothing in these conditions limits liability for death or personal injury caused by negligence, for fraud, or for anything else that cannot legally be limited.

12. Events outside our control
We are not liable for any delay or failure caused by events outside our reasonable control, including supplier failure, carrier delays, strikes or extreme weather.

13. Law
These conditions and every sale are governed by the law of Scotland, and the Scottish courts have exclusive jurisdiction.`;

export function termsText(s: { sale_terms?: string | null; legal_name?: string }) {
  const t = (s.sale_terms || '').trim() || DEFAULT_TERMS;
  return t.replaceAll('{company}', s.legal_name || 'the seller');
}

export type TermsBlock = { h?: string; p: string[] };
export function termsBlocks(text: string): TermsBlock[] {
  const out: TermsBlock[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (/^\d+\.\s+\S/.test(line) && line.length < 80) out.push({ h: line, p: [] });
    else { if (!out.length) out.push({ p: [] }); out[out.length - 1].p.push(line); }
  }
  return out;
}
