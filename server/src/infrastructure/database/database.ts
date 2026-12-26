import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** Anything that can run SQL: a transaction, the database itself for a single statement, or a connection of the tests. */
export interface Tx {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows have no type
  query(sql: string, values?: unknown[]): Promise<any[]>;
}

/** The use cases open transactions here and pass them to the repositories, which never open their own. */
@Injectable()
export class Database implements Tx {
  constructor(@Inject(DataSource) private readonly source: DataSource) {}

  query(sql: string, values?: unknown[]): ReturnType<Tx['query']> {
    return this.source.query(sql, values);
  }

  /** Commits when `work` is done, and rolls everything back when it throws. */
  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.source.transaction(work);
  }

  /** All queries in here see the database as it was at one moment. */
  snapshot<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    return this.source.transaction('REPEATABLE READ', work);
  }
}
