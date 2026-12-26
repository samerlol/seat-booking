import { MemoryWindow } from '../src/modules/rate-limiting/infrastructure/memory-window';

describe('the limit in memory, for one minute', () => {
  const MINUTE = 60_000;
  let memory: MemoryWindow;
  beforeEach(() => {
    memory = new MemoryWindow(MINUTE);
  });

  test('allows 3 in any 60 seconds, for each name, and says exactly how long to wait', () => {
    const turn = (now: number, name = 'sara') => memory.takeTurn(name, 3, now);
    expect([turn(0), turn(10_000), turn(50_000)]).toEqual([0, 0, 0]);
    expect(turn(50_000)).toBe(10_000);
    expect(turn(50_000, 'omar')).toBe(0);
    expect(turn(59_999)).toBe(1); // being refused does not make the wait longer
    expect(turn(60_000)).toBe(0); // the first one is a minute old. A new minute would allow 3 again
    expect(turn(60_000)).toBe(10_000);
  });

  test('forgets a name after a minute without an accepted request', () => {
    for (let i = 0; i < 1_000; i++) memory.takeTurn(`user-${i}`, 3, i);
    memory.takeTurn('user-0', 3, 30_000);
    expect(memory.size).toBe(1_000);
    memory.forgetOldNames(MINUTE + 999);
    expect(memory.size).toBe(1);
    memory.takeTurn('user-1', 3, 2 * MINUTE);
    expect(memory.size).toBe(1); // user-0 is gone too
  });
});
