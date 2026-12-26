import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../common/domain-error';
import type { Tx } from '../../../infrastructure/database/database';
import { IdempotencyRepository } from '../infrastructure/idempotency.repository';

/** `body` is the exact text to send, so that a repeated answer is the same in every byte. */
export interface Answer {
  status: number;
  body: string;
}

/** Turns a result or a refusal into the answer. Comes from the controller, because only that knows HTTP. */
export type ToAnswer = (outcome: object | DomainError) => Answer;

interface Work {
  userId: string;
  key: string | undefined;
  /** What makes two requests "the same": the action, its target and the body. */
  request: unknown[];
  toAnswer: ToAnswer;
  /**
   * Counts a request with a key for the rate limit, but not if it gets a saved answer. It refuses by throwing.
   * A request without a key was already counted before the transaction.
   */
  countRequest?: () => Promise<void>;
  run: () => Promise<object>;
}

@Injectable()
export class IdempotencyService {
  constructor(@Inject(IdempotencyRepository) private readonly keys: IdempotencyRepository) {}

  /**
   * Does the work once for each key and gives the first answer again after that (R9).
   * Claiming the key, the work and saving the answer must be one transaction, so that a crash can't separate
   * them. The caller opens it, and `run` uses the same one.
   */
  async answerOnce(tx: Tx, work: Work): Promise<Answer> {
    const { userId, key } = work;
    const fingerprint = createHash('sha256').update(JSON.stringify(work.request)).digest('hex');

    const saved = key === undefined ? null : await this.keys.claim(tx, userId, key, fingerprint);
    if (saved?.fingerprint === fingerprint) return { status: saved.status, body: saved.body };

    // Throwing rolls everything back. So a 429 or a crash is never saved, and the key stays free.
    if (key !== undefined) await work.countRequest?.();
    if (saved) throw new DomainError('IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for another request');

    const answer = await run(work);
    if (key !== undefined) await this.keys.saveAnswer(tx, userId, key, answer);
    return answer;
  }

  /** Doesn't see a request that is still running. */
  hasSavedAnswer(tx: Tx, userId: string, key: string): Promise<boolean> {
    return this.keys.exists(tx, userId, key);
  }
}

/** A refusal, like 409, is an answer too. It is saved and committed, so the work must refuse before it writes. */
async function run({ run, toAnswer }: Work): Promise<Answer> {
  try {
    return toAnswer(await run());
  } catch (error) {
    if (error instanceof DomainError) return toAnswer(error);
    throw error;
  }
}
