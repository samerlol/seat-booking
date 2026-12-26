import { useState, type FormEvent } from 'react';
import { MAX_NAME_LENGTH } from '../../../shared/rules.ts';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';

export function NameForm({ language, name, onSave }: { language: Language; name: string; onSave: (name: string) => void }) {
  const t = texts[language];
  const [draft, setDraft] = useState(name);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (draft.trim()) onSave(draft.trim());
  }
  return (
    <form onSubmit={submit} className="line">
      <label>
        {t.name} <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={MAX_NAME_LENGTH} dir="auto" required />
      </label>
      <button disabled={!draft.trim() || draft.trim() === name}>{t.saveName}</button>
    </form>
  );
}
