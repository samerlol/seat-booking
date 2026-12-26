import type { MigrationInterface, QueryRunner } from 'typeorm';

/** GET /me looks up waitlist entries by user. */
export class IndexWaitlistByUser1798416000000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`CREATE INDEX waitlist_entries_by_user ON waitlist_entries (user_id)`);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`DROP INDEX waitlist_entries_by_user`);
  }
}
