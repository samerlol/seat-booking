import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';
import { SeatIds } from './seat-ids.tsx';

interface SelectionPanelProps {
  language: Language;
  selected: string[];
  maxSeats: number;
  busy: boolean;
  onHold: () => void;
}

/** Shows the chosen seats and the Hold button, while the user has no hold. */
export function SelectionPanel({ language, selected, maxSeats, busy, onHold }: SelectionPanelProps) {
  const t = texts[language];
  return (
    <section className="panel">
      {selected.length === 0 ? (
        t.choose(maxSeats)
      ) : (
        <>
          {t.selected} ({selected.length}/{maxSeats}): <SeatIds ids={selected} />
        </>
      )}{' '}
      <button onClick={onHold} disabled={busy || selected.length === 0}>
        {t.hold}
      </button>
    </section>
  );
}
