// The life of a wholesale / brokered deal, in order. Safe to import anywhere (no server code).
export const STAGES = [
  { key: 'offered', label: 'Offered', buyer: 'Stock offered', hint: 'Supplier has offered stock; you have priced it for the buyer.' },
  { key: 'agreed', label: 'Agreed', buyer: 'Order confirmed', hint: 'Buyer has said yes to the price.' },
  { key: 'buyer_paid', label: 'Buyer paid', buyer: 'Payment received', hint: "Buyer's money is in." },
  { key: 'supplier_paid', label: 'Supplier paid', buyer: 'Ordered from supplier', hint: 'You have paid the supplier.' },
  { key: 'stock_in', label: 'Stock in', buyer: 'Stock arrived with us', hint: 'Stock has arrived with you.' },
  { key: 'delivered', label: 'Delivered', buyer: 'Delivered / collected', hint: 'Buyer has the stock.' },
  { key: 'closed', label: 'Closed', buyer: 'Complete', hint: 'All paid, all delivered, profit locked in.' },
] as const;
export type StageKey = (typeof STAGES)[number]['key'] | 'cancelled';
export const stageIndex = (k: string) => STAGES.findIndex(s => s.key === k);
export const stageLabel = (k: string) => (k === 'cancelled' ? 'Cancelled' : STAGES.find(s => s.key === k)?.label ?? k);
export const nextStage = (k: string) => { const i = stageIndex(k); return i >= 0 && i < STAGES.length - 1 ? STAGES[i + 1] : null; };
/** Keeps the older status field (used by reports) in step with the stage. */
export const statusFor = (k: string) => (k === 'cancelled' ? 'cancelled' : stageIndex(k) >= stageIndex('delivered') ? 'delivered' : 'agreed');
