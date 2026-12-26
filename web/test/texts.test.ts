import assert from 'node:assert/strict';
import { test } from 'node:test';
import { explain } from '../shared/problems.ts';
import { texts } from '../shared/texts.ts';

const ARABIC = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;

// Every code in the API section of the task, and the ones we added.
const CODES = [
  'INVALID_REQUEST',
  'SEAT_UNAVAILABLE',
  'ACTIVE_HOLD_EXISTS',
  'IDEMPOTENCY_KEY_REUSED',
  'RATE_LIMITED',
  'HOLD_NOT_FOUND',
  'HOLD_EXPIRED',
  'HOLD_NOT_ACTIVE',
  'ALREADY_ON_WAITLIST',
  'EVENT_NOT_FOUND',
  'ENTRY_NOT_FOUND',
  'ENTRY_NOT_WAITING',
  'SERVER_BUSY',
  'INTERNAL_ERROR',
  'NO_ANSWER',
];

test('every error code has its own message in both languages', () => {
  for (const language of ['en', 'ar'] as const) {
    const messages = CODES.map((code) => explain(language, { code, unavailable: ['B-4-7'], waitSeconds: 5 }));
    assert.equal(new Set(messages).size, CODES.length);
    for (const message of messages) assert.match(message, language === 'ar' ? ARABIC : LATIN);
  }
});

test('names the seats that are not free, each one kept left to right', () => {
  for (const language of ['en', 'ar'] as const) {
    const message = explain(language, { code: 'SEAT_UNAVAILABLE', unavailable: ['B-4-7', 'B-4-8'] });
    assert.ok(message.includes('\u2066B-4-7\u2069') && message.includes('\u2066B-4-8\u2069'), message);
  }
});

test('says how long to wait after a 429, with the right word for the number', () => {
  const wait = (language: 'en' | 'ar', waitSeconds: number) => explain(language, { code: 'RATE_LIMITED', waitSeconds });
  assert.match(wait('en', 57), /57 seconds/);
  assert.match(wait('en', 1), /1 second\b/);
  assert.match(wait('ar', 57), /57 ثانية/);
  assert.match(wait('ar', 5), /5 ثوان/);
});

test('an unknown code still gives a message', () => {
  assert.ok(explain('en', { code: 'SOMETHING_NEW' }).length > 0);
  assert.match(explain('ar', { code: 'SOMETHING_NEW' }), ARABIC);
});

test('every label is translated', () => {
  const show = (label: unknown): string => (typeof label === 'function' ? label('B', 2) : String(label));
  assert.ok(Object.keys(texts.en).length > 20);
  assert.deepEqual(Object.keys(texts.ar), Object.keys(texts.en));
  for (const [name, label] of Object.entries(texts.ar)) {
    // The button that switches to English is the only one in English.
    if (name !== 'otherLanguage') assert.match(show(label), ARABIC, name);
  }
});

test('the seat limit in the text comes from the API, with the right words for the number', () => {
  assert.equal(texts.en.choose(6), 'Choose up to 6 free seats.');
  assert.equal(texts.en.choose(1), 'Choose one free seat.');
  assert.equal(texts.ar.choose(6), 'اختر حتى 6 مقاعد متاحة.');
  assert.equal(texts.ar.choose(1), 'اختر مقعدًا واحدًا متاحًا.');
  assert.equal(texts.ar.choose(2), 'اختر حتى مقعدين متاحين.');
  assert.equal(texts.ar.choose(12), 'اختر حتى 12 مقعدًا متاحًا.');
});

test('the hold time in the text comes from the API too, and is left out if it is not known', () => {
  const expired = (language: 'en' | 'ar', holdMinutes?: number) => explain(language, { code: 'HOLD_EXPIRED' }, holdMinutes);
  assert.match(expired('en', 10), /A hold lasts 10 minutes\.$/);
  assert.match(expired('en', 1), /A hold lasts 1 minute\.$/);
  assert.match(expired('ar', 10), /مدة الحجز المؤقت 10 دقائق\.$/);
  assert.match(expired('ar', 15), /مدة الحجز المؤقت 15 دقيقة\.$/);
  assert.match(expired('ar', 2), /مدة الحجز المؤقت دقيقتان\.$/);
  for (const language of ['en', 'ar'] as const) assert.doesNotMatch(expired(language), /\d|undefined/);
});

test('no text has a number of its own, so a changed rule can never be shown wrong', () => {
  for (const language of ['en', 'ar'] as const) {
    for (const [name, label] of Object.entries(texts[language])) {
      if (typeof label === 'string') assert.doesNotMatch(label, /\d/, name);
    }
    const withoutNumbers = CODES.filter((code) => code !== 'RATE_LIMITED');
    for (const code of withoutNumbers) assert.doesNotMatch(explain(language, { code }), /\d/, code);
  }
});
