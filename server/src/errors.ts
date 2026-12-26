import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';

/** A refusal that the client should see. `details` adds fields next to code and message. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
  }

  get body() {
    return { error: { code: this.code, message: this.message, ...this.details } };
  }
}

export const invalidRequest = (message: string) => new ApiError(400, 'INVALID_REQUEST', message);
export const eventNotFound = () => new ApiError(404, 'EVENT_NOT_FOUND', 'This event does not exist');

/** Gives every error the same shape, including the framework's own. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost): void {
    const answer = toApiError(error);
    if (answer.status >= 500) new Logger('Api').error(error);
    host.switchToHttp().getResponse<Response>().status(answer.status).set(answer.headers).json(answer.body);
  }
}

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof HttpException && error.getStatus() < 500) {
    return error.getStatus() === 404
      ? new ApiError(404, 'NOT_FOUND', 'This address does not exist')
      : new ApiError(error.getStatus(), 'INVALID_REQUEST', error.message);
  }
  return new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again');
}
