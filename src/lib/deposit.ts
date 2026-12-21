import { gbp } from './money';
import { fmtDate } from './dates';

/** Pre-order payment schedule: a deposit owed now and the balance owed by a later date. Payments go against the deposit first. */
export function schedule(d: { deposit_pence?: any; deposit_due?: any; due_date?: any; net: number; paid: number; status?: string }) {
  const deposit = Math.min(Number(d.deposit_pence) || 0, d.net);
  if (!deposit || d.status === 'cancelled') return null;
  const paid = Number(d.paid) || 0;
  const depositPaid = Math.min(paid, deposit), depositOwed = deposit - depositPaid;
  const balance = d.net - deposit, balancePaid = Math.max(0, paid - deposit), balanceOwed = Math.max(0, balance - balancePaid);
  const nowDue = depositOwed > 0 ? { amount: depositOwed, what: 'Deposit', by: d.deposit_due || null } : balanceOwed > 0 ? { amount: balanceOwed, what: 'Balance', by: d.due_date || null } : null;
  return { deposit, depositPaid, depositOwed, depositDue: d.deposit_due || null, balance, balanceOwed, balanceDue: d.due_date || null, nowDue, pct: Math.round((deposit / d.net) * 100) };
}

export const dueText = (by: string | null, fallback: string) => (by ? `by ${fmtDate(by)}` : fallback);
export const nowDueLine = (s: NonNullable<ReturnType<typeof schedule>>) =>
  s.nowDue ? `${s.nowDue.what} of ${gbp(s.nowDue.amount)} due ${s.nowDue.what === 'Deposit' ? dueText(s.nowDue.by, 'now') : dueText(s.nowDue.by, 'before dispatch')}` : 'Paid in full';
