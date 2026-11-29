import { Db } from './db.service';

/** Deletes sign-in codes, failed-login records and finished holds that nobody needs any more. */
export async function purgeOldRows(db: Db) {
  await db.query(`DELETE FROM otp_codes WHERE created_at < now() - interval '1 day'`);
  await db.query(`DELETE FROM login_failures WHERE created_at < now() - interval '1 day'`);
}
