// Default Conditions of Sale for wholesale / brokered stock. Editable in Settings.
// Plain text: a line starting "1." etc. is a heading, other lines are paragraphs. {company} is replaced with the registered name.
export const DEFAULT_TERMS = `1. These conditions
These conditions apply to every sale of goods by {company} ("we", "us") to the buyer named on the invoice ("you"). We sell to trade buyers only, for resale, and not to consumers. By placing an order you confirm that you are buying in the course of your business and not as a consumer. We show you these conditions before you order (on our quote, pre-order invoice or customer link). They apply instead of any terms you send us, and can only be changed in writing by one of our directors. A contract is made when we accept your order in writing or send our invoice and you pay or confirm it. Paying, confirming, or collecting or accepting the goods confirms you accept these conditions.

2. The goods
Our stock is clearance, end-of-line and surplus stock bought from third parties. The goods will match the description on our invoice in all material respects, but sizes, colours, mixes and quantities are approximate and are as supplied unless we agree otherwise in writing. The goods are sold for resale, not as new retail stock, at a price that reflects this, and may have minor marks, missing tags or no original packaging.

3. Availability and short supply
All orders depend on stock being available from our supplier. If we can only supply part of an order, you pay only for what we supply and we will refund or credit, within 14 days, anything you have paid for the rest (including any deposit for it). A short supply does not entitle you to cancel the rest of the order or to claim any other loss.

4. Price and payment
Prices are in pounds sterling and are as shown on our invoice. Delivery or carriage is extra unless the invoice says it is included. While we are not registered for VAT, no VAT is charged; if we become VAT registered, VAT will be added at the applicable rate. Unless the invoice shows a pre-order deposit (section 5) or we agree otherwise in writing, you must pay in full, in cleared funds, before the goods are dispatched or collected. You must pay without any deduction, set-off or withholding. If you pay late we may charge statutory interest and fixed compensation under the Late Payment of Commercial Debts (Interest) Act 1998 (currently interest at 8% a year above the Bank of England base rate, plus £40, £70 or £100 depending on the size of the debt), and our reasonable costs of recovering the debt.

5. Pre-orders and deposits
5.1 For stock we order in for you, our invoice shows a deposit owed now and the balance owed by a stated date. We place your order with our supplier only when the deposit reaches us in cleared funds. Until then we do not hold the stock or the price for you.
5.2 The deposit is part of the price and is credited against it. It is a deposit, not just a part-payment: it is paid to secure your order and to cover the commitments we make to our supplier for it, and it is set at a level that reflects those commitments.
5.3 The balance must be paid in cleared funds by the date on the invoice, and in any event before the goods are dispatched or collected. Stock dates are estimates.
5.4 If you cancel a pre-order after paying the deposit, or you do not pay the balance within 7 days after we remind you in writing that it is overdue, we may cancel the order, keep the deposit and resell the goods. If our actual losses caused by your cancellation or non-payment (including amounts we must pay our supplier, any shortfall on resale, storage and carriage) are more than the deposit, you must pay us the difference. We will not recover more than our actual losses in total, after crediting the deposit.
5.5 If we cancel a pre-order, or the goods are not ready within 30 days after the estimated date and you then cancel in writing before we tell you they are ready, we will refund the deposit and anything else you have paid for the goods not supplied within 14 days. That refund is your only remedy for the delay or non-supply.

6. Cancellation of other orders
Once you have confirmed an order that is not a pre-order and we have set the goods aside, placed or paid for them with our supplier, you cannot cancel it without our written agreement.

7. Delivery and collection
Delivery dates are estimates and we are not liable for delays except as set out in section 5.5. Risk in the goods passes to you when they are delivered to you, collected by you, or handed to a carrier you have arranged. If you do not collect or accept delivery within 7 days of being told the goods are ready, we may charge you a reasonable storage fee and, after telling you in writing, resell them. We may set the resale proceeds and any payment you have made against the price, our losses and costs, and will account to you for any surplus.

8. Ownership
The goods remain our property until we have received payment in full of all sums you owe us on any account. Until then you must not sell, transfer or dispose of them, must keep them separate and identifiable as ours, and must keep them insured. If you do not pay when due, or you become insolvent, we may recover the goods, and you allow us, and anyone we authorise, to enter any premises where they are kept for that purpose. We may still sue for the price even though we still own the goods.

9. Checking the goods and claims
You must check the goods within 48 hours of delivery or collection. Any visible shortage, damage or wrong item must be reported to us in writing, with photographs, within that 48 hours. Any other fault that could not reasonably have been seen on checking must be reported in writing within 14 days of delivery or collection. For a valid claim we will, at our choice, replace, credit or refund the affected items only, and you must keep them available for us to inspect or collect. A claim about some goods does not entitle you to withhold payment for others. Minor marks, missing tags or packaging (see section 2) are not faults.

10. Brands and trade marks
Goods may be supplied debranded or as unbranded clearance stock. You must not advertise, list, describe or sell any goods using a brand name, logo or trade mark unless you have the legal right to do so. You are solely responsible for how you resell the goods, including any marketplace rules (such as TikTok Shop, Vinted or eBay) and consumer law. You will indemnify us against any claim, loss, penalty or cost arising from your breach of this section.

11. Our suppliers
Our supply sources are confidential. To protect our business, for 12 months after your last order with us you must not contact, or buy directly or through anyone else from, any supplier you identified through us or our paperwork, for goods of the kind we supply to you.

12. Liability
Our total liability to you for any order is limited to the price you paid for the goods concerned. We are not liable for any loss of profit, loss of business, marketplace account suspension or penalty, or any indirect or consequential loss. Nothing in these conditions limits or excludes liability for death or personal injury caused by negligence, for fraud, or for anything else that cannot legally be limited or excluded.

13. Events outside our control
We are not liable for any delay or failure caused by events outside our reasonable control, including supplier failure, carrier delays, strikes or extreme weather. If such an event delays a pre-order by more than 30 days beyond the estimated date, section 5.5 applies.

14. General
Notices under these conditions may be given by email to the address on the invoice or that you last gave us. If any part of these conditions is found to be unenforceable, the rest still applies. If we do not enforce a right straight away, we can still enforce it later. Only you and we have rights under this contract; no one else has rights under the Contract (Third Party Rights) (Scotland) Act 2017. You may not transfer the contract without our written consent.

15. Law
These conditions and every sale are governed by the law of Scotland. You agree that the Scottish courts have exclusive jurisdiction over any dispute, but we may also bring a claim against you in the courts where you are based.`;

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
    if (/^\d+\.\s+\S/.test(line) && !/^\d+\.\d/.test(line) && line.length < 80) out.push({ h: line, p: [] });
    else { if (!out.length) out.push({ p: [] }); out[out.length - 1].p.push(line); }
  }
  return out;
}

// Short terms printed on the one-page invoice for ordinary (non pre-order) trade sales.
export const SHORT_TERMS = `1. Trade only
We sell to businesses for resale. By ordering, you confirm you are buying in the course of your business and not as a consumer.

2. The goods
Clearance and surplus stock, sold as described on this invoice. Sizes, colours and mixes are approximate, and items may have minor marks or no tags or packaging, as the description or grade shows.

3. Payment
Payment is due in full, in cleared funds, before dispatch or collection, unless this invoice shows another due date. Late payments may incur statutory interest and compensation under the Late Payment of Commercial Debts (Interest) Act 1998.

4. Checking your order
Report any shortage, damage or wrong item in writing, with photos, within 48 hours of receipt, and any hidden fault within 14 days. For a valid claim we will replace, credit or refund the affected items only. Otherwise goods cannot be returned.

5. Ownership and risk
The goods remain ours until everything you owe us is paid in full. Risk passes to you on dispatch or collection.

6. Resale
You are responsible for how you describe and resell the goods. You must not use a brand name or trade mark unless you have the legal right to, and you must follow any marketplace rules.

7. Liability
Our liability is limited to the value of this invoice. We are not liable for lost profit or indirect loss. Nothing in these terms limits liability that cannot legally be limited.

8. Law
These terms are governed by the law of Scotland and the Scottish courts have jurisdiction.`;

export function shortTermsText(s: { legal_name?: string }) {
  return SHORT_TERMS.replaceAll('{company}', s.legal_name || 'the seller');
}
