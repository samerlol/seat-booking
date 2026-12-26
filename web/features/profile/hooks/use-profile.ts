import { useEffect, useState } from 'react';
import { texts } from '../../../shared/texts.ts';
import type { Language } from '../../../shared/time.ts';

export interface Profile {
  name: string;
  language: Language;
}

/** Keeps the name and the language in local storage, which only exists in the browser. `profile` is null until it is read. */
export function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    const language = localStorage.getItem('language') === 'ar' ? 'ar' : 'en';
    setProfile({ name: localStorage.getItem('name') ?? '', language });
  }, []);
  useEffect(() => {
    if (!profile) return;
    localStorage.setItem('name', profile.name);
    localStorage.setItem('language', profile.language);
    document.documentElement.lang = profile.language;
    document.documentElement.dir = profile.language === 'ar' ? 'rtl' : 'ltr';
    document.title = texts[profile.language].title;
  }, [profile]);
  return { profile, setProfile };
}
