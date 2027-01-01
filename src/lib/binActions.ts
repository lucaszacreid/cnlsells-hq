'use server';
import { db } from '@/lib/db';
import { requireUser } from '@/lib/auth';

export async function setBinPacked(day: string, binNo: number, packed: boolean) {
  await requireUser('owner');
  await db()`update live_bins set packed_at = ${packed ? new Date() : null} where day = ${day} and bin_no = ${binNo}`;
}
/** Fix a lot number by hand (e.g. the banner had already moved on when the win came in). */
export async function setOrderLot(orderId: string, lot: number | null) {
  await requireUser('owner');
  const n = lot == null || isNaN(lot) ? null : Math.max(0, Math.min(9999, Math.round(lot)));
  await db()`update live_orders set lot_no = ${n}, lot_set = true where order_id = ${orderId}`;
}
