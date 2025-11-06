/**
 * Fetch command - Download call transcripts from Close CRM
 */

import { Command } from 'commander';
import { CloseCRMService } from '../../services/CloseCRMService';
import { ConfigService } from '../../services/ConfigService';
import { FilterCriteria } from '../../models/FilterCriteria';
import { DealStage } from '../../models/CallTranscript';
import { ProgressIndicator } from '../utils/progress';
import { logger } from '../utils/logger';
import { handleError, createNoDataError } from '../utils/errorHandler';
import { writeJSON, ensureDirectory } from '../../lib/fileOperations';
import * as path from 'path';
import { parseISO } from 'date-fns';

export const fetchCommand = new Command('fetch')
  .description('Fetch call transcripts from Close CRM')
  .option('--start-date <date>', 'Start date (YYYY-MM-DD)')
  .option('--end-date <date>', 'End date (YYYY-MM-DD)')
  .option('--sdr <name>', 'Filter by SDR name')
  .option('--stage <stage>', 'Filter by deal stage (Discovery, Demo, Negotiation, etc.)')
  .option('-o, --output <dir>', 'Output directory', './analysis-results')
  .action(async (options) => {
    const progress = new ProgressIndicator();

    try {
      // Load configuration
      const config = ConfigService.getInstance().getConfig();
      ConfigService.getInstance().validateCredentials();

      // Parse filter criteria
      const criteria: FilterCriteria = {};

      if (options.startDate) {
        criteria.startDate = parseISO(options.startDate);
      }

      if (options.endDate) {
        criteria.endDate = parseISO(options.endDate);
      }

      if (options.sdr) {
        criteria.sdrNames = [options.sdr];
      }

      if (options.stage) {
        criteria.dealStages = [options.stage as DealStage];
      }

      // Validate criteria
      if (criteria.startDate && criteria.endDate && criteria.startDate > criteria.endDate) {
        throw new Error('Start date must be before or equal to end date');
      }

      // Ensure output directory exists
      const transcriptsDir = path.join(options.output, 'transcripts');
      await ensureDirectory(transcriptsDir);

      // Initialize Close CRM service
      const closeCrmService = new CloseCRMService(config.closeApiKey);

      // Fetch transcripts
      progress.start('Fetching call transcripts from Close CRM...');

      const transcripts = await closeCrmService.fetchCalls(criteria);

      if (transcripts.length === 0) {
        progress.warn('No transcripts found matching criteria');
        console.log('\nℹ️  Possible reasons:');
        console.log('  1. No calls in the specified date range have recordings');
        console.log('  2. AI transcription is not enabled in your Close CRM account');
        console.log('  3. Calls exist but transcripts are still being generated');
        console.log('\n💡 To check: View logs at ./logs/ for detailed diagnostic info');
        console.log('   Set LOG_LEVEL=debug in .env for more details\n');
        throw createNoDataError('No call transcripts found with the specified filters');
      }

      progress.update(`Found ${transcripts.length} transcripts, saving...`);

      // Save transcripts
      for (const transcript of transcripts) {
        const filePath = path.join(transcriptsDir, `${transcript.id}.json`);
        await writeJSON(filePath, transcript, true);
      }

      progress.succeed(
        `Successfully fetched ${transcripts.length} transcripts to ${transcriptsDir}`
      );

      logger.info('Fetch command completed', {
        transcripts: transcripts.length,
        output: transcriptsDir,
      });
    } catch (error) {
      progress.fail('Failed to fetch transcripts');
      handleError(error);
    }
  });
