/**
 * Logger utility - Winston setup with console and file transports
 */

import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import * as path from 'path';
import * as fs from 'fs-extra';

const LOG_DIR = process.env.LOG_DIR || './logs';

// Ensure log directory exists
fs.ensureDirSync(LOG_DIR);

const logFormat = winston.format.combine(
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.errors({ stack: true }),
  winston.format.splat(),
  winston.format.json()
);

const consoleFormat = winston.format.combine(
  winston.format.colorize(),
  winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  winston.format.printf(({ timestamp, level, message, ...meta }) => {
    let msg = `${timestamp} [${level}]: ${message}`;
    if (Object.keys(meta).length > 0) {
      msg += ` ${JSON.stringify(meta)}`;
    }
    return msg;
  })
);

// Console transport
const consoleTransport = new winston.transports.Console({
  format: consoleFormat,
  level: process.env.LOG_LEVEL || 'info',
});

// Daily rotating file transport
const fileTransport = new DailyRotateFile({
  filename: path.join(LOG_DIR, 'call-analyzer-%DATE%.log'),
  datePattern: 'YYYY-MM-DD',
  maxSize: '20m',
  maxFiles: '30d',
  format: logFormat,
  level: 'debug',
});

// Create logger instance
export const logger = winston.createLogger({
  transports: [consoleTransport, fileTransport],
  exitOnError: false,
});

/**
 * Log operation with call ID context
 */
export function logOperation(
  level: 'info' | 'error' | 'warn' | 'debug',
  operation: string,
  callId?: string,
  meta?: Record<string, unknown>
): void {
  const logMeta: Record<string, unknown> = {
    operation,
    ...meta,
  };

  if (callId) {
    logMeta.callId = callId;
  }

  logger.log(level, operation, logMeta);
}

/**
 * Log API request with timing
 */
export function logApiRequest(
  service: string,
  endpoint: string,
  duration: number,
  status?: number,
  error?: Error
): void {
  const meta: Record<string, unknown> = {
    service,
    endpoint,
    duration,
  };

  if (status) {
    meta.status = status;
  }

  if (error) {
    logger.error(`API request failed: ${service} ${endpoint}`, {
      ...meta,
      error: error.message,
      stack: error.stack,
    });
  } else {
    logger.info(`API request completed: ${service} ${endpoint}`, meta);
  }
}
