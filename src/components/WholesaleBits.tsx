import { Badge } from './ui';
import { today } from '@/lib/dates';

export function payBadge(d: { status: string; owed: number; paid: number; due_date: string | null }) {
  if (d.status === 'cancelled') return <Badge>Cancelled</Badge>;
  if (d.owed === 0) return <Badge tone="good">Paid</Badge>;
  if (d.due_date && d.due_date < today()) return <Badge tone="bad">Overdue</Badge>;
  return d.paid > 0 ? <Badge tone="warn">Part paid</Badge> : <Badge tone="warn">Unpaid</Badge>;
}

