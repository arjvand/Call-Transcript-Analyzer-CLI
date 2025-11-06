/**
 * Error handler utility - Maps errors to exit codes and formats messages
 */

import { logger } from './logger';

export enum ExitCode {
  SUCCESS = 0,
  GENERAL_ERROR = 1,
  INVALID_CREDENTIALS = 2,
  RATE_LIMIT = 3,
  INVALID_CONFIG = 4,
  NO_DATA_FOUND = 5,
  VALIDATION_ERROR = 6,
}

export class AppError extends Error {
  constructor(
    message: string,
    public exitCode: ExitCode = ExitCode.GENERAL_ERROR,
    public suggestion?: string
  ) {
    super(message);
    this.name = 'AppError';
  }
}

/**
 * Handle error and exit with appropriate code
 */
export function handleError(error: unknown): never {
  if (error instanceof AppError) {
    logger.error(error.message, {
      exitCode: error.exitCode,
      stack: error.stack,
    });

    console.error(`\n✗ Error: ${error.message}`);

    if (error.suggestion) {
      console.error(`  ${error.suggestion}\n`);
    }

    process.exit(error.exitCode);
  }

  if (error instanceof Error) {
    logger.error('Unexpected error occurred', {
      error: error.message,
      stack: error.stack,
    });

    console.error(`\n✗ Unexpected error: ${error.message}\n`);
    process.exit(ExitCode.GENERAL_ERROR);
  }

  logger.error('Unknown error occurred', { error });
  console.error('\n✗ An unknown error occurred\n');
  process.exit(ExitCode.GENERAL_ERROR);
}

/**
 * Format error message for invalid credentials
 */
export function createInvalidCredentialsError(service: 'Close CRM' | 'OpenAI'): AppError {
  const envVar = service === 'Close CRM' ? 'CLOSE_API_KEY' : 'OPENAI_API_KEY';
  return new AppError(
    `Invalid ${service} API key`,
    ExitCode.INVALID_CREDENTIALS,
    `Set ${envVar} environment variable or check your .env file`
  );
}

/**
 * Format error message for rate limiting
 */
export function createRateLimitError(service: string, retryAfter?: number): AppError {
  const message = `${service} rate limit hit`;
  const suggestion = retryAfter
    ? `Retry in ${retryAfter} seconds`
    : 'Please wait and retry later';

  return new AppError(message, ExitCode.RATE_LIMIT, suggestion);
}

/**
 * Format error message for no data found
 */
export function createNoDataError(context: string): AppError {
  return new AppError(
    `No data found: ${context}`,
    ExitCode.NO_DATA_FOUND,
    'Try adjusting your filter criteria or date range'
  );
}

/**
 * Format error message for validation errors
 */
export function createValidationError(message: string): AppError {
  return new AppError(message, ExitCode.VALIDATION_ERROR);
}
