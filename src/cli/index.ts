#!/usr/bin/env node

/**
 * CLI Entry Point - Commander.js program setup
 */

import { Command } from 'commander';
import { handleError } from './utils/errorHandler';
import { logger } from './utils/logger';

const program = new Command();

program
  .name('call-analyzer')
  .description('CLI tool to analyze call transcripts from Close CRM using OpenAI ChatGPT')
  .version('1.0.0');

// Register commands
import { fetchCommand } from './commands/fetch';
import { analyzeCommand } from './commands/analyze';
import { reportCommand } from './commands/report';
import { batchStatusCommand } from './commands/batch-status';
import { migrateCommand } from './commands/migrate';

program.addCommand(fetchCommand);
program.addCommand(analyzeCommand);
program.addCommand(reportCommand);
program.addCommand(batchStatusCommand);
program.addCommand(migrateCommand);

// Global error handler
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception', { error: error.message, stack: error.stack });
  handleError(error);
});

process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled rejection', { reason });
  handleError(reason);
});

// Parse command line arguments
program.parse(process.argv);

// Show help if no commands provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
}
