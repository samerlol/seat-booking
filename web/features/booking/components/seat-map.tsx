import { MAX_SEATS } from '../../../shared/rules.ts';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';
import type { Seat } from '../api/booking-api.ts';

interface SeatMapProps {
  language: Language;
  seats: Seat[];
  selected: string[];
  /** False while the user has a hold, because a user can only have one (R2). */
  canSelect: boolean;
  onToggle: (seatId: string) => void;
}

/** The seats of one section: 10 rows of 10. */
export function SeatMap({ language, seats, selected, canSelect, onToggle }: SeatMapProps) {
  const t = texts[language];
  const rows = Map.groupBy(seats, (seat) => seat.row);
  return [...rows].map(([row, rowSeats]) => (
    <div key={row} className="row">
      <span className="row-name">
        {t.row} {row}
      </span>
      {rowSeats.map(({ seatId, number, status }) => {
        const isSelected = selected.includes(seatId);
        const look = isSelected ? 'selected' : status;
        return (
          <button
            key={seatId}
            className={`seat ${look}`}
            aria-pressed={isSelected}
            aria-label={`${seatId} ${t[look]}`}
            title={seatId}
            disabled={!canSelect || status !== 'free' || (!isSelected && selected.length >= MAX_SEATS)}
            onClick={() => onToggle(seatId)}
          >
            {number}
          </button>
        );
      })}
    </div>
  ));
}
