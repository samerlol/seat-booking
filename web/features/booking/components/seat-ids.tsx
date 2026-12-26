import { Fragment } from 'react';

/** Seat ids stay left to right in Arabic too. */
export function SeatIds({ ids }: { ids: string[] }) {
  return ids.map((id) => (
    <Fragment key={id}>
      <bdi dir="ltr" className="seat-id">
        {id}
      </bdi>{' '}
    </Fragment>
  ));
}
