import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { invalidRequest } from '../domain-error';
import { MAX_USER_ID_LENGTH } from '../../config/rules';

/**
 * The user's name from the X-User-Id header. The task has no login, so anyone can send any name.
 * This is the only place that decides who the user is. A real login would go here.
 */
export const UserId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const userId = decode(context.switchToHttp().getRequest<Request>().header('x-user-id') ?? '').trim();
  // [...text] counts letters. text.length would count some of them twice.
  const length = [...userId].length;
  if (length === 0) throw invalidRequest('The X-User-Id header is required');
  if (length > MAX_USER_ID_LENGTH) throw invalidRequest(`X-User-Id can have at most ${MAX_USER_ID_LENGTH} characters`);
  if (/\p{Cc}/u.test(userId)) throw invalidRequest('X-User-Id contains a character that is not allowed');
  return userId;
});

/**
 * Browsers refuse Arabic letters in a header, so the web page percent-encodes the name.
 * curl sends the letters as plain UTF-8, which Node reads one byte at a time. Both end up as the same name.
 */
function decode(header: string): string {
  const bytes = Buffer.from(header, 'latin1');
  const text = bytes.toString('utf8');
  const typed = text.includes('\uFFFD') ? header : text;
  try {
    return decodeURIComponent(typed);
  } catch {
    return typed; // a stray %, for example "100%"
  }
}
