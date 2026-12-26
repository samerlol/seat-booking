import { DomainError } from '../../../common/domain-error';

export const activeHoldExists = () =>
  new DomainError('ACTIVE_HOLD_EXISTS', 'You already have an active hold. Confirm or cancel it first');

export function seatUnavailable(seatIds: string[]): DomainError {
  const message =
    seatIds.length === 1
      ? `Seat ${seatIds[0]} is not free`
      : `Seats ${seatIds.slice(0, -1).join(', ')} and ${seatIds.at(-1)} are not free`;
  return new DomainError('SEAT_UNAVAILABLE', message, { unavailable: seatIds });
}

export const holdNotFound = () => new DomainError('HOLD_NOT_FOUND', 'This hold does not exist');
export const holdExpired = () => new DomainError('HOLD_EXPIRED', 'This hold has expired and its seats were released');
export const holdNotActive = () => new DomainError('HOLD_NOT_ACTIVE', 'This hold has already ended');
