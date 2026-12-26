import { pickSeats } from '../src/modules/waitlist/domain/pick-seats';

const seats = (...ids: string[]) =>
  ids.map((id) => {
    const [, row, number] = id.split('-');
    return { id, row: Number(row), number: Number(number) };
  });

describe('choosing the seats for an offer', () => {
  test('takes neighbours in one row, even when single seats come first', () => {
    expect(pickSeats(seats('B-1-1', 'B-1-3', 'B-2-5', 'B-2-6'), 2)).toEqual(['B-2-5', 'B-2-6']);
  });

  test('does not treat the end of one row and the start of the next as neighbours', () => {
    expect(pickSeats(seats('B-1-9', 'B-2-10', 'B-3-4', 'B-3-5'), 2)).toEqual(['B-3-4', 'B-3-5']);
  });

  test('knows that seat 10 comes after seat 9', () => {
    expect(pickSeats(seats('B-1-10', 'B-1-8', 'B-1-9'), 3)).toEqual(['B-1-8', 'B-1-9', 'B-1-10']);
  });

  test('takes the first free seats when there are not enough neighbours', () => {
    expect(pickSeats(seats('B-3-1', 'B-1-1', 'B-1-3', 'B-2-7'), 3)).toEqual(['B-1-1', 'B-1-3', 'B-2-7']);
  });
});
