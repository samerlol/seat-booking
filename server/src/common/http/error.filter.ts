import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { isDatabaseBusy } from '../../infrastructure/database/is-database-busy';
import { DomainError } from '../domain-error';
import { errorBody, refusalAnswer, type ErrorAnswer } from './error-answer';

/** Gives every error the same shape, including the framework's own. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const answer = toAnswer(error);
    if (answer.status >= 500) new Logger('Api').error(error);
    host.switchToHttp().getResponse<Response>().status(answer.status).set(answer.headers).json(answer.body);
  }
}

const RETRY_AFTER_SECONDS = 2;

function toAnswer(error: unknown): ErrorAnswer {
  if (error instanceof DomainError) return refusalAnswer(error);
  const answer = (status: number, code: string, message: string) => ({ status, headers: {}, body: errorBody(code, message) });
  if (error instanceof HttpException && error.getStatus() < 500) {
    return error.getStatus() === 404
      ? answer(404, 'NOT_FOUND', 'This address does not exist')
      : answer(error.getStatus(), 'INVALID_REQUEST', error.message);
  }
  // Not a DomainError, so it can never be saved under an Idempotency-Key.
  if (isDatabaseBusy(error)) {
    const busy = answer(503, 'SERVER_BUSY', 'The server is busy. Please try again');
    return { ...busy, headers: { 'Retry-After': String(RETRY_AFTER_SECONDS) } };
  }
  return answer(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again');
}
