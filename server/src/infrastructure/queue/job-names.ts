/** The BullMQ queue. A job only carries an id. What has to happen is decided from Postgres. */
export const QUEUE = 'seats';
export const EXPIRE_HOLD = 'expire-hold';
export const CHECK_WAITLIST = 'check-waitlist';

/** What each job carries. The worker must have a handler for every name in here. */
export interface JobData {
  [EXPIRE_HOLD]: { holdId: string };
  [CHECK_WAITLIST]: { eventId: string; section: string };
}
