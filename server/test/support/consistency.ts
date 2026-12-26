import type { Pool } from 'pg';

/**
 * Looks at a whole event and describes everything that breaks a rule. An empty list means all is well.
 * It trusts the status of each hold and compares everything else with it.
 */
export async function findProblems(db: Pool, eventId: string): Promise<string[]> {
  const { rows } = await db.query(
    `WITH event_holds AS (SELECT * FROM holds WHERE event_id = $1),
          taken AS (
            SELECT hs.seat_id, h.id AS hold_id, h.status
            FROM event_holds h JOIN hold_seats hs ON hs.hold_id = h.id
            WHERE h.status IN ('active', 'confirmed'))

     SELECT format('seat %s belongs to %s holds', seat_id, count(*)) AS problem
     FROM taken GROUP BY seat_id HAVING count(*) > 1

     UNION ALL
     SELECT format('seat %s is %s, but its hold is %s', s.id, s.status, coalesce(t.status, 'missing'))
     FROM seats s LEFT JOIN taken t ON t.seat_id = s.id
     WHERE s.event_id = $1 AND CASE t.status
       WHEN 'active' THEN s.status <> 'held'
       WHEN 'confirmed' THEN s.status <> 'booked'
       ELSE s.status IN ('held', 'booked') END

     UNION ALL
     SELECT format('seat %s of hold %s has live = %s, but the hold is %s', hs.seat_id, h.id, hs.live, h.status)
     FROM event_holds h JOIN hold_seats hs ON hs.hold_id = h.id
     WHERE hs.live <> (h.status IN ('active', 'confirmed'))

     UNION ALL
     SELECT format('hold %s has no seats', id) FROM event_holds h
     WHERE NOT EXISTS (SELECT 1 FROM hold_seats WHERE hold_id = h.id)

     UNION ALL
     SELECT format('user %s has %s active holds', user_id, count(*))
     FROM event_holds WHERE status = 'active' GROUP BY user_id HAVING count(*) > 1

     UNION ALL
     SELECT format('hold %s is %s and has %s bookings', h.id, h.status, count(b.id))
     FROM event_holds h LEFT JOIN bookings b ON b.hold_id = h.id
     GROUP BY h.id, h.status HAVING count(b.id) <> (h.status = 'confirmed')::int

     UNION ALL
     SELECT format('section %s has seats waiting to be released, but nobody will check it', c.section)
     FROM sections c WHERE c.event_id = $1 AND NOT c.needs_check
       AND EXISTS (SELECT 1 FROM seats s WHERE s.event_id = $1 AND s.section = c.section AND s.status = 'releasing')

     UNION ALL
     SELECT format('waitlist entry %s is %s and has %s offers', e.id, e.status, count(h.id))
     FROM waitlist_entries e LEFT JOIN holds h ON h.waitlist_entry_id = e.id
     WHERE e.event_id = $1
     GROUP BY e.id, e.status HAVING count(h.id) <> (e.status = 'offered')::int`,
    [eventId],
  );
  return rows.map((row) => row.problem);
}
