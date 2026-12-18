import 'server-only';
import { db } from './db';
import { today } from './dates';

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const KINDS = [['training', 'Training'], ['match', 'Match'], ['tournament', 'Tournament'], ['camp', 'Camp / holiday course'], ['trial', 'Trial']] as const;
export const kindLabel = (k: string) => KINDS.find(x => x[0] === k)?.[1] ?? k;

export function age(dob?: string | null, on = today()) {
  if (!dob) return null;
  const [y, m, d] = dob.split('-').map(Number), [ty, tm, td] = on.split('-').map(Number);
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
}
export const fullName = (p: any) => `${p.first_name}${p.last_name ? ' ' + p.last_name : ''}`;

export async function groups() {
  return db()`select g.*, (select count(*) from players p where p.group_id = g.id and p.status = 'active')::int players from academy_groups g order by g.active desc, g.name`;
}

/** Every fee line with what is still owed. */
export async function fees(where = 'true') {
  const rows = await db().unsafe(`select f.*, f.date::text date, f.due_date::text due_date, f.paid_date::text paid_date, p.first_name, p.last_name, p.parent_name, p.parent_phone, p.parent_email, p.group_id, g.name group_name
    from player_fees f join players p on p.id = f.player_id left join academy_groups g on g.id = p.group_id where ${where} order by f.date desc, p.first_name`);
  return rows.map((r: any) => ({ ...r, amount_pence: Number(r.amount_pence), paid_pence: Number(r.paid_pence), owed: Math.max(0, Number(r.amount_pence) - Number(r.paid_pence)) }));
}

/** Attendance rate per player over the last n days of sessions for their group. */
export async function attendanceRates(days = 60) {
  const rows = await db()`select a.player_id, count(*)::int n, count(*) filter (where a.present)::int present
    from attendance a join academy_sessions s on s.id = a.session_id where s.date >= current_date - ${days}::int group by a.player_id`;
  return new Map(rows.map((r: any) => [r.player_id as number, { n: r.n as number, present: r.present as number }]));
}
