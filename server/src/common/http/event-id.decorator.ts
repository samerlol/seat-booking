import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { eventNotFound } from '../domain-error';

/** The event id from the address. Postgres refuses text with a NUL character, so no event can have such an id. */
export const EventId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const { eventId } = context.switchToHttp().getRequest<Request<{ eventId: string }>>().params;
  if (eventId.includes('\0')) throw eventNotFound();
  return eventId;
});
