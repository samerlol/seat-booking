import { MAX_SEATS } from '../../../shared/rules.ts';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';
import { SeatIds } from './seat-ids.tsx';

interface SelectionPanelProps {
  language: Language;
  selected: string[];
  busy: boolean;
  onHold: () => void;
}

/** Shows the chosen seats and the Hold button, while the user has no hold. */
export function SelectionPanel({ language, selected, busy, onHold }: SelectionPanelProps) {
  const t = texts[language];
  return (
    <section className="panel">
      {selected.length === 0 ? (
        t.choose
      ) : (
        <>
          {t.selected} ({selected.length}/{MAX_SEATS}): <SeatIds ids={selected} />
        </>
      )}{' '}
      <button onClick={onHold} disabled={busy || selected.length === 0}>
        {t.hold}
      </button>
    </section>
  );
}
