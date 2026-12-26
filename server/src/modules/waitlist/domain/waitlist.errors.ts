import { DomainError } from '../../../common/domain-error';

export const alreadyOnWaitlist = (section: string) =>
  new DomainError('ALREADY_ON_WAITLIST', `You are already on the waitlist for section ${section}`);
export const entryNotFound = () => new DomainError('ENTRY_NOT_FOUND', 'This waitlist entry does not exist');
export const entryNotWaiting = () => new DomainError('ENTRY_NOT_WAITING', 'You already got an offer for this entry');
