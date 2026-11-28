import { Db } from '../db/db.service';

/** Credit each side gets when a referred person finishes their first visit. 0 (the default) switches referral credit off. */
export const referralCreditPiasters = () => Math.max(0, Math.floor(Number(process.env.REFERRAL_CREDIT_PIASTERS ?? 0)));

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

export function randomCode(len = 8) {
  let s = '';
  for (let i = 0; i < len; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

/** Gives both people their credit once, the first time the referred person has a visit completed. */
export async function awardReferral(db: Db, referredId: number) {
  const amount = referralCreditPiasters();
  if (amount <= 0) return;
  await db.tx(async (c) => {
    const r = (await c.query(`UPDATE referrals SET awarded_at=now() WHERE referred_id=$1 AND awarded_at IS NULL RETURNING id, referrer_id`, [referredId])).rows[0];
    if (!r) return;
    await c.query(`INSERT INTO credit_ledger(user_id, amount_piasters, reason, referral_id) VALUES ($1,$3,'referral_given',$2), ($4,$3,'referral_received',$2)`, [r.referrer_id, r.id, amount, referredId]);
  });
}
