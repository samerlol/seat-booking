import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The API and the workers connect as seats_app. It can read and write rows, but not change tables.
 * It can't log in until main.migrate.ts gives it a password.
 */
export class CreateAppUser1798502400000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      -- A role belongs to the whole server, so another database may already have made it.
      DO $$ BEGIN
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'seats_app') THEN
          CREATE ROLE seats_app LOGIN;
        END IF;
      END $$;

      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO seats_app;
      REVOKE ALL ON migrations FROM seats_app;

      -- The same for the tables that later migrations create.
      ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO seats_app;
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM seats_app;
      REVOKE ALL ON ALL TABLES IN SCHEMA public FROM seats_app;

      DO $$ BEGIN
        DROP ROLE seats_app;
      EXCEPTION WHEN dependent_objects_still_exist THEN
        RAISE NOTICE 'seats_app stays, because another database still uses it';
      END $$;
    `);
  }
}
