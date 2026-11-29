import { Db } from '../db/db.service';

const TZ = 'Africa/Cairo';

/** Free start times (15-minute grid) on a Cairo-local date. Unpaid holds block slots too. */
export async function slotsFor(db: Db, barberId: number, date: string, minutes: number): Promise<string[]> {
  const rows = await db.query(
    `WITH win AS (
       SELECT (($1::date + start_time) AT TIME ZONE $4) AS ws, (($1::date + end_time) AT TIME ZONE $4) AS we
       FROM working_hours WHERE barber_id=$2 AND weekday = extract(dow FROM $1::date)::int
     ), cand AS (
       SELECT g AS s, g + make_interval(mins => $3) AS e FROM win,
         generate_series(ws, we - make_interval(mins => $3), interval '15 minutes') g
     )
     SELECT cand.s AS starts_at FROM cand
     WHERE cand.s > now() AND NOT EXISTS (
       SELECT 1 FROM bookings bk WHERE bk.barber_id=$2 AND (bk.status IN ('booked','in_service') OR (bk.status = 'pending_payment' AND bk.hold_expires_at > now()))
         AND tstzrange(bk.starts_at, bk.ends_at) && tstzrange(cand.s, cand.e))
     ORDER BY cand.s`, [date, barberId, minutes, TZ]);
  return rows.map((r) => r.starts_at);
}
