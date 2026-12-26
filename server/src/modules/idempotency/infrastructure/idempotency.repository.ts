import { Injectable } from '@nestjs/common';
import { IDEMPOTENCY_KEY_HOURS } from '../../../config/rules';
import type { Tx } from '../../../infrastructure/database/database';

export interface SavedAnswer {
  fingerprint: string;
  status: number;
  body: string;
}

@Injectable()
export class IdempotencyRepository {
  /**
   * Claims the key and returns null, or returns what is saved under it.
   * If the same key is being used at this moment, the INSERT waits until that request is finished.
   * It must stay one statement: with "look first, then insert", two requests could both claim the key.
   */
  async claim(tx: Tx, userId: string, key: string, fingerprint: string): Promise<SavedAnswer | null> {
    const claimed = await tx.query(
      `INSERT INTO idempotency_keys AS old (user_id, key, fingerprint, created_at)
       VALUES ($1, $2, $3, clock_timestamp())
       ON CONFLICT (user_id, key) DO UPDATE
         SET fingerprint = excluded.fingerprint, status_code = NULL, body = NULL, created_at = excluded.created_at
         WHERE old.created_at <= excluded.created_at - make_interval(hours => $4)
       RETURNING 1`,
      [userId, key, fingerprint, IDEMPOTENCY_KEY_HOURS],
    );
    if (claimed.length > 0) return null;
    const [saved] = await tx.query(
      `SELECT fingerprint, status_code, body FROM idempotency_keys WHERE user_id = $1 AND key = $2`,
      [userId, key],
    );
    return { fingerprint: saved.fingerprint, status: saved.status_code, body: saved.body };
  }

  async exists(tx: Tx, userId: string, key: string): Promise<boolean> {
    const saved = await tx.query(`SELECT 1 FROM idempotency_keys WHERE user_id = $1 AND key = $2`, [userId, key]);
    return saved.length > 0;
  }

  async saveAnswer(tx: Tx, userId: string, key: string, answer: { status: number; body: string }): Promise<void> {
    await tx.query(`UPDATE idempotency_keys SET status_code = $3, body = $4 WHERE user_id = $1 AND key = $2`, [
      userId,
      key,
      answer.status,
      answer.body,
    ]);
  }

  /**
   * Deletes up to 1,000 keys that claim() would not look at any more. SKIP LOCKED goes around a key that a request
   * is taking over right now. now() instead of clock_timestamp(), because only then Postgres can use the index.
   */
  async deleteOldKeys(tx: Tx): Promise<void> {
    await tx.query(
      `WITH old AS (
         SELECT user_id, key FROM idempotency_keys WHERE created_at <= now() - make_interval(hours => $1)
         ORDER BY created_at LIMIT 1000 FOR UPDATE SKIP LOCKED)
       DELETE FROM idempotency_keys k USING old WHERE k.user_id = old.user_id AND k.key = old.key`,
      [IDEMPOTENCY_KEY_HOURS],
    );
  }
}
