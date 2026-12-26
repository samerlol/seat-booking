import type { Language } from './time.ts';
export interface Problem {
  code: string;
  unavailable?: string[];
  waitSeconds?: number;
}
export const texts: Record<Language, Record<string, unknown>> = { en: {}, ar: {} };
export function explain(_language: Language, _problem: Problem): string {
  throw new Error('Not written yet');
}
