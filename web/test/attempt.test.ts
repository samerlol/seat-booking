import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { Attempts } from '../features/booking/model/attempt.ts';

let attempts: Attempts;
beforeEach(() => {
  attempts = new Attempts();
});

test('a new attempt gets a new key, even for the same seats (decision 7)', () => {
  const first = attempts.keyFor('hold B-4-7');
  attempts.finished(409);
  assert.notEqual(attempts.keyFor('hold B-4-7'), first);
});

for (const status of [null, 500, 502, 429]) {
  test(`trying again after ${status ?? 'no answer'} uses the same key`, () => {
    const first = attempts.keyFor('hold B-4-7');
    attempts.finished(status);
    assert.equal(attempts.keyFor('hold B-4-7'), first);
  });
}

test('another request never gets the key of the one before', () => {
  const first = attempts.keyFor('hold B-4-7');
  attempts.finished(null);
  assert.notEqual(attempts.keyFor('hold B-4-8'), first);
});

test('the API accepts the key: 1 to 255 plain characters', () => {
  assert.match(attempts.keyFor('hold B-4-7'), /^[0-9a-f-]{32,36}$/);
});
