import type { MigrationInterface, QueryRunner } from 'typeorm';

/** GET /me looks up holds by user, and every open page asks for it once a second. */
export class IndexHoldsByUser1798329600000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`CREATE INDEX holds_by_user ON holds (user_id)`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP INDEX holds_by_user`);
  }
}
