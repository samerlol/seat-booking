'use client';

import { BookingPage } from '../features/booking/components/booking-page.tsx';
import { NameForm } from '../features/profile/components/name-form.tsx';
import { useProfile } from '../features/profile/hooks/use-profile.ts';
import { texts } from '../shared/texts.ts';

export default function Page() {
  const { profile, setProfile } = useProfile();
  if (!profile) return null;

  const { name, language } = profile;
  const t = texts[language];
  return (
    <main>
      <header className="line">
        <h1>{t.title}</h1>
        <button className="quiet" onClick={() => setProfile({ name, language: language === 'en' ? 'ar' : 'en' })}>
          {t.otherLanguage}
        </button>
      </header>
      <NameForm language={language} name={name} onSave={(newName) => setProfile({ name: newName, language })} />
      {/* The key starts everything again for another name, so nothing of the last user stays. */}
      {name ? <BookingPage key={name} user={name} language={language} /> : <p>{t.nameFirst}</p>}
    </main>
  );
}
