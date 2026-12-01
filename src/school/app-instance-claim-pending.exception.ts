import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Another app instance claimed this registration recently and has not sent a
 * test yet, so the backend cannot yet tell whether it is still running or was
 * lost right after an update. Answering 429 makes the app keep using the
 * registration and try the claim again on its next start. An answer, not a
 * failure, so the exception filter keeps it out of Sentry.
 */
export class AppInstanceClaimPendingException extends HttpException {
  constructor() {
    super(
      'This registration was claimed recently; try again on the next start',
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}
