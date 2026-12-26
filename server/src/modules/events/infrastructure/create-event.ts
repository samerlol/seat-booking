/** Anything that can run SQL: a TypeORM transaction, or the plain connection the tests use. */
export interface Db {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows have no type
  query(sql: string, values?: unknown[]): Promise<any[]>;
}

export interface NewEvent {
  id: string;
  name: string;
  /** Local time at the venue, for example "2027-06-20 20:00". */
  localStart: string;
  timezone: string;
}

const SECTIONS = ['A', 'B', 'C', 'D', 'E'];
const ROWS = 10;
const SEATS_PER_ROW = 10;

/** Creates an event with 500 free seats. Does nothing if the event already exists. */
export async function createEvent(db: Db, event: NewEvent): Promise<void> {
  const created = await db.query(
    `INSERT INTO events (id, name, starts_at, timezone)
     VALUES ($1, $2, $3::timestamp AT TIME ZONE $4, $4)
     ON CONFLICT (id) DO NOTHING RETURNING id`,
    [event.id, event.name, event.localStart, event.timezone],
  );
  if (created.length === 0) return;

  await db.query(`INSERT INTO sections (event_id, section) SELECT $1, unnest($2::text[])`, [event.id, SECTIONS]);
  await db.query(
    `INSERT INTO seats (event_id, id, section, row, number)
     SELECT $1, s || '-' || r || '-' || n, s, r, n
     FROM unnest($2::text[]) s, generate_series(1, $3::int) r, generate_series(1, $4::int) n`,
    [event.id, SECTIONS, ROWS, SEATS_PER_ROW],
  );
}
