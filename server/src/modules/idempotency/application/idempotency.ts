import { createHash } from 'node:crypto';
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { DataSource, EntityManager } from 'typeorm';
import { DomainError, invalidRequest } from '../../../common/domain-error';
import { IDEMPOTENCY_KEY_HOURS, MAX_IDEMPOTENCY_KEY_LENGTH } from '../../../config/rules';

/** The Idempotency-Key header, or undefined if the client didn't send one. */
export const IdempotencyKey = createParamDecorator((_: unknown, context: ExecutionContext): string | undefined => {
  const key = context.switchToHttp().getRequest<Request>().header('idempotency-key');
  if (key !== undefined && (key.length === 0 || key.length > MAX_IDEMPOTENCY_KEY_LENGTH)) {
    throw invalidRequest(`An Idempotency-Key has 1 to ${MAX_IDEMPOTENCY_KEY_LENGTH} characters`);
  }
  return key;
});

/** `body` is the exact text to send, so that a repeated answer is the same in every byte. */
export interface Answer {
  status: number;
  body: string;
}

interface Work {
  userId: string;
  key: string | undefined;
  /** What makes two requests "the same": the action, its target and the body. */
  request: unknown[];
  /** Turns a result or a refusal into the answer. Comes from the controller, because only that knows HTTP. */
  toAnswer: (outcome: object | DomainError) => Answer;
  /** Runs before new work, but not before a saved answer. It refuses by throwing. */
  checkLimit?: () => Promise<void>;
  run: (tx: EntityManager) => Promise<object>;
}

/**
 * Does the work once for each key and gives the first answer again after that (R9).
 * Claiming the key, the work and saving the answer are one transaction, so a crash can't separate them.
 */
export function answerOnce(db: DataSource, work: Work): Promise<Answer> {
  return db.transaction(async (tx) => {
    const { userId, key } = work;
    const fingerprint = createHash('sha256').update(JSON.stringify(work.request)).digest('hex');

    const saved = key === undefined ? null : await claim(tx, userId, key, fingerprint);
    if (saved?.fingerprint === fingerprint) return { status: saved.status_code, body: saved.body };

    // Throwing rolls everything back. So a 429 or a crash is never saved, and the key stays free.
    await work.checkLimit?.();
    if (saved) throw new DomainError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for another request');

    const answer = await run(tx, work);
    if (key !== undefined) {
      await tx.query(`UPDATE idempotency_keys SET status_code = $3, body = $4 WHERE user_id = $1 AND key = $2`, [
        userId,
        key,
        answer.status,
        answer.body,
      ]);
    }
    return answer;
  });
}

/** A refusal, like 409, is an answer too. It is saved and committed, so the work must refuse before it writes. */
async function run(tx: EntityManager, { run, toAnswer }: Work): Promise<Answer> {
  try {
    return toAnswer(await run(tx));
  } catch (error) {
    if (error instanceof DomainError) return toAnswer(error);
    throw error;
  }
}

/**
 * Claims the key and returns null, or returns what is saved under it.
 * If the same key is being used at this moment, the INSERT waits until that request is finished.
 * It must stay one statement: with "look first, then insert", two requests could both claim the key.
 */
async function claim(tx: EntityManager, userId: string, key: string, fingerprint: string) {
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
  const [saved]: { fingerprint: string; status_code: number; body: string }[] = await tx.query(
    `SELECT fingerprint, status_code, body FROM idempotency_keys WHERE user_id = $1 AND key = $2`,
    [userId, key],
  );
  return saved!;
}
