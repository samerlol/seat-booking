import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countdown, eventTime } from '../shared/time.ts';

const START = '2027-06-20T17:00:00.000Z';

test('shows the start in the time of the viewer, with the time at the event in brackets', () => {
  // The example from the task. Its viewer is one hour ahead of Amman.
  assert.equal(eventTime(START, 'Asia/Amman', 'Asia/Dubai', 'en'), 'Sun 20 June, 21:00 (Asia/Amman 20:00)');
  assert.equal(eventTime(START, 'Asia/Amman', 'America/New_York', 'en'), 'Sun 20 June, 13:00 (Asia/Amman 20:00)');
});

test('the date is also the date of the viewer, and midnight is 00:00', () => {
  assert.equal(eventTime(START, 'Asia/Amman', 'Asia/Tokyo', 'en'), 'Mon 21 June, 02:00 (Asia/Amman 20:00)');
  assert.equal(eventTime(START, 'Asia/Amman', 'Asia/Bangkok', 'en'), 'Mon 21 June, 00:00 (Asia/Amman 20:00)');
});

test('in Arabic, with the digits 0-9', () => {
  assert.equal(eventTime(START, 'Asia/Amman', 'Asia/Dubai', 'ar'), 'الأحد 20 حزيران، 21:00 (Asia/Amman 20:00)');
});

test('the countdown shows minutes and seconds, and 0:00 only when the time is over', () => {
  const shown = [600_000, 599_001, 599_000, 61_000, 60_000, 9_000, 1, 0, -5_000].map(countdown);
  assert.deepEqual(shown, ['10:00', '10:00', '9:59', '1:01', '1:00', '0:09', '0:01', '0:00', '0:00']);
});
