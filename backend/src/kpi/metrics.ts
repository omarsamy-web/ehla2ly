export const METRICS = ['completed_visits', 'avg_rating', 'on_time_rate', 'no_show_rate', 'repeat_client_rate', 'revenue'] as const;
export type Metric = (typeof METRICS)[number];
export const ON_TIME_GRACE_MIN = 10;

/**
 * One query per metric. $1 = barber id, $2 = period start (Cairo date), $3 = period end (Cairo date, inclusive).
 * Rates are 0 to 100. Money metrics are in piasters. Returns a single column "v" (null when there is no data).
 */
const WIN = `bk.starts_at >= ($2::date::timestamp AT TIME ZONE 'Africa/Cairo') AND bk.starts_at < (($3::date + 1)::timestamp AT TIME ZONE 'Africa/Cairo')`;
export const METRIC_SQL: Record<Metric, string> = {
  completed_visits: `SELECT count(*)::float AS v FROM bookings bk WHERE bk.barber_id=$1 AND bk.status='completed' AND ${WIN}`,
  revenue: `SELECT COALESCE(sum(bk.total_piasters),0)::float AS v FROM bookings bk WHERE bk.barber_id=$1 AND bk.status='completed' AND ${WIN}`,
  avg_rating: `SELECT avg(r.stars)::float AS v FROM reviews r JOIN bookings bk ON bk.id=r.booking_id WHERE r.barber_id=$1 AND r.status='visible' AND ${WIN}`,
  on_time_rate: `SELECT (100.0 * count(*) FILTER (WHERE bk.started_at <= bk.starts_at + make_interval(mins => ${ON_TIME_GRACE_MIN})) / NULLIF(count(*),0))::float AS v
                 FROM bookings bk WHERE bk.barber_id=$1 AND bk.started_at IS NOT NULL AND ${WIN}`,
  no_show_rate: `SELECT (100.0 * count(*) FILTER (WHERE bk.status='no_show') / NULLIF(count(*),0))::float AS v
                 FROM bookings bk WHERE bk.barber_id=$1 AND bk.status IN ('completed','no_show') AND ${WIN}`,
  repeat_client_rate: `SELECT (100.0 * count(*) FILTER (WHERE n >= 2) / NULLIF(count(*),0))::float AS v FROM (
                         SELECT count(*) n FROM bookings bk WHERE bk.barber_id=$1 AND bk.status='completed' AND ${WIN} GROUP BY bk.client_id) x`,
};

export function isMet(comparison: string, value: number | null, target: number): boolean {
  if (value === null) return false;
  return comparison === 'at_most' ? value <= target : value >= target;
}
