/**
 * Analyze command - Process transcripts using OpenAI ChatGPT
 */

import { Command } from 'commander';
import { AnalysisService } from '../../services/AnalysisService';
import { ConfigService } from '../../services/ConfigService';
import { CallTranscript } from '../../models/CallTranscript';
import { ProgressIndicator } from '../utils/progress';
import { logger } from '../utils/logger';
import { handleError, createNoDataError } from '../utils/errorHandler';
import { readAllJSON, ensureDirectory } from '../../lib/fileOperations';

export const analyzeCommand = new Command('analyze')
  .description('Analyze call transcripts using OpenAI ChatGPT')
  .option('-i, --input <dir>', 'Input directory with transcript files', './analysis-results/transcripts')
  .option('-q, --questions <file>', 'Questions configuration file')
  .option('-o, --output <dir>', 'Output directory for analysis results', './analysis-results/analyzed')
  .option('--overwrite', 'Overwrite existing analysis results', false)
  .option('--batch', 'Use OpenAI Batch API (slower but cheaper, requires waiting)', false)
  .action(async (options) => {
    const progress = new ProgressIndicator();

    try {
      // Load configuration
      const config = ConfigService.getInstance().getConfig();
      ConfigService.getInstance().validateCredentials();

      // Load questions
      progress.start('Loading questions configuration...');
      const questions = await ConfigService.getInstance().loadQuestions(options.questions);
      progress.succeed(`Loaded ${questions.length} questions`);

      // Load transcripts
      progress.start('Loading transcripts...');
      const transcripts = await readAllJSON<CallTranscript>(options.input);

      if (transcripts.length === 0) {
        progress.warn('No transcripts found');
        throw createNoDataError(`No transcript files found in ${options.input}`);
      }

      progress.succeed(`Loaded ${transcripts.length} transcripts`);

      // Ensure output directory exists
      await ensureDirectory(options.output);

      // Initialize analysis service
      const analysisService = new AnalysisService(config.openaiApiKey, config.openaiModel);

      // Show mode information
      if (options.batch) {
        console.log('\nUsing Batch API mode (slower but more cost-effective)');
      } else {
        console.log('\nUsing Direct API mode (faster, immediate results)');
        console.log('Tip: Use --batch flag for large volumes to reduce costs\n');
      }

      // Analyze transcripts
      if (options.batch) {
        progress.start('Uploading batch to OpenAI...');
      } else {
        progress.start('Analyzing transcripts...');
      }

      const results = await analysisService.analyzeTranscripts(transcripts, questions, {
        outputDir: options.output,
        overwrite: options.overwrite,
        useBatch: options.batch,
        onProgress: (status, completed, total) => {
          if (options.batch) {
            // Batch mode progress messages
            if (status === 'validating') {
              progress.update('OpenAI is validating the batch...');
            } else if (status === 'in_progress') {
              progress.update(`Analyzing transcripts (${completed}/${total} complete)...`);
            } else if (status === 'finalizing') {
              progress.update('Finalizing results...');
            }
          } else {
            // Direct mode progress messages
            progress.update(`Analyzing transcripts (${completed}/${total} complete)...`);
          }
        },
      });

      progress.succeed(
        `Analysis complete: ${results.length} transcripts analyzed successfully`
      );

      console.log(`\nResults saved to: ${options.output}`);

      logger.info('Analyze command completed', {
        transcripts: transcripts.length,
        results: results.length,
        output: options.output,
      });
    } catch (error) {
      progress.fail('Analysis failed');
      handleError(error);
    }
  });
