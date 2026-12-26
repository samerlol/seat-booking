import type { MigrationInterface, QueryRunner } from 'typeorm';

/** The workers look for keys that are more than 24 hours old, every second. */
export class IndexIdempotencyKeysByAge1798588800000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`CREATE INDEX idempotency_keys_by_age ON idempotency_keys (created_at)`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP INDEX idempotency_keys_by_age`);
  }
}
