export interface SeatPosition {
  id: string;
  row: number;
  number: number;
}

/** Neighbours in one row if possible, otherwise the first seats of the section (R7). Expects at least `count` seats. */
export function pickSeats(available: SeatPosition[], count: number): string[] {
  const seats = [...available].sort((a, b) => a.row - b.row || a.number - b.number);
  for (let start = 0; start + count <= seats.length; start++) {
    const first = seats[start]!;
    const last = seats[start + count - 1]!;
    // Sorted and without repeats: if the last one is exactly count - 1 further, there is no gap in between.
    if (last.row === first.row && last.number === first.number + count - 1) return ids(seats, start, count);
  }
  return ids(seats, 0, count);
}

const ids = (seats: SeatPosition[], start: number, count: number) =>
  seats.slice(start, start + count).map((seat) => seat.id);
