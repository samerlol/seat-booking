import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSchema1798243200000 implements MigrationInterface {
  async up(db: QueryRunner): Promise<void> {
    await db.query(`
      CREATE TABLE events (
        id        text PRIMARY KEY,
        name      text NOT NULL,
        starts_at timestamptz NOT NULL,
        timezone  text NOT NULL
      );

      -- One row per section. The row is also the lock for that section's waitlist.
      -- needs_check: seats were released here and the waitlist is not fully served yet.
      CREATE TABLE sections (
        event_id    text NOT NULL REFERENCES events (id),
        section     text NOT NULL,
        needs_check boolean NOT NULL DEFAULT false,
        PRIMARY KEY (event_id, section)
      );

      CREATE TABLE seats (
        event_id text NOT NULL,
        id       text NOT NULL,
        section  text NOT NULL,
        row      integer NOT NULL,
        number   integer NOT NULL,
        status   text NOT NULL DEFAULT 'free' CHECK (status IN ('free', 'held', 'releasing', 'booked')),
        PRIMARY KEY (event_id, id),
        FOREIGN KEY (event_id, section) REFERENCES sections (event_id, section)
      );

      -- seq gives the order in which people joined.
      CREATE TABLE waitlist_entries (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        seq        bigint GENERATED ALWAYS AS IDENTITY,
        event_id   text NOT NULL,
        user_id    text NOT NULL,
        section    text NOT NULL,
        count      integer NOT NULL CHECK (count > 0),
        status     text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'offered', 'cancelled')),
        FOREIGN KEY (event_id, section) REFERENCES sections (event_id, section)
      );
      CREATE UNIQUE INDEX one_waiting_entry_per_section
        ON waitlist_entries (event_id, user_id, section) WHERE status = 'waiting';
      CREATE INDEX waiting_entries_in_order
        ON waitlist_entries (event_id, section, seq) WHERE status = 'waiting';

      -- An offer is a hold with a waitlist_entry_id.
      CREATE TABLE holds (
        id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        event_id          text NOT NULL REFERENCES events (id),
        user_id           text NOT NULL,
        status            text NOT NULL CHECK (status IN ('active', 'confirmed', 'expired', 'cancelled')),
        created_at        timestamptz NOT NULL,
        expires_at        timestamptz NOT NULL,
        waitlist_entry_id uuid REFERENCES waitlist_entries (id),
        CONSTRAINT one_offer_per_entry UNIQUE (waitlist_entry_id)
      );
      CREATE UNIQUE INDEX one_active_hold_per_user ON holds (event_id, user_id) WHERE status = 'active';
      CREATE INDEX active_holds_by_expiry ON holds (expires_at) WHERE status = 'active';

      -- live is true while the hold is active or confirmed.
      CREATE TABLE hold_seats (
        hold_id  uuid NOT NULL REFERENCES holds (id),
        event_id text NOT NULL,
        seat_id  text NOT NULL,
        live     boolean NOT NULL DEFAULT true,
        PRIMARY KEY (hold_id, seat_id),
        FOREIGN KEY (event_id, seat_id) REFERENCES seats (event_id, id)
      );
      CREATE UNIQUE INDEX one_live_hold_per_seat ON hold_seats (event_id, seat_id) WHERE live;

      CREATE TABLE bookings (
        id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        hold_id    uuid NOT NULL REFERENCES holds (id),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT one_booking_per_hold UNIQUE (hold_id)
      );

      -- body is text because jsonb changes the order of the fields.
      -- status_code and body are only empty while the first request is still running.
      CREATE TABLE idempotency_keys (
        user_id     text NOT NULL,
        key         text NOT NULL,
        fingerprint text NOT NULL,
        status_code integer,
        body        text,
        created_at  timestamptz NOT NULL,
        PRIMARY KEY (user_id, key)
      );
    `);
  }

  async down(db: QueryRunner): Promise<void> {
    await db.query(`
      DROP TABLE idempotency_keys, bookings, hold_seats, holds, waitlist_entries, seats, sections, events;
    `);
  }
}
