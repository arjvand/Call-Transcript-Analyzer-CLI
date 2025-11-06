/**
 * Report command - Generate summary reports from analysis results
 */

import { Command } from 'commander';
import { ReportService } from '../../services/ReportService';
import { ConfigService } from '../../services/ConfigService';
import { FilterCriteria } from '../../models/FilterCriteria';
import { DealStage } from '../../models/CallTranscript';
import { ProgressIndicator } from '../utils/progress';
import { logger } from '../utils/logger';
import { handleError, createNoDataError } from '../utils/errorHandler';
import { parseISO } from 'date-fns';

export const reportCommand = new Command('report')
  .description('Generate summary report from analysis results')
  .option('-i, --input <dir>', 'Input directory with analysis results', './analysis-results/analyzed')
  .option('-q, --questions <file>', 'Questions configuration file')
  .option('-f, --format <format>', 'Output format (console, json, csv)', 'console')
  .option('-o, --output <file>', 'Output file path (for json/csv formats)')
  .option('--start-date <date>', 'Filter by start date (YYYY-MM-DD)')
  .option('--end-date <date>', 'Filter by end date (YYYY-MM-DD)')
  .option('--sdr <name>', 'Filter by SDR name')
  .option('--stage <stage>', 'Filter by deal stage')
  .action(async (options) => {
    const progress = new ProgressIndicator();

    try {
      // Load questions
      progress.start('Loading questions configuration...');
      const questions = await ConfigService.getInstance().loadQuestions(options.questions);
      progress.succeed(`Loaded ${questions.length} questions`);

      // Parse filter criteria (if provided)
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

      // Initialize report service
      const reportService = new ReportService();

      // Load analysis results
      progress.start('Loading analysis results...');
      const results = await reportService.loadAnalysisResults(
        options.input,
        Object.keys(criteria).length > 0 ? criteria : undefined
      );

      if (results.length === 0) {
        progress.warn('No analysis results found');
        throw createNoDataError(`No analysis result files found in ${options.input}`);
      }

      progress.succeed(`Loaded ${results.length} analysis results`);

      // Generate summary report
      progress.start('Generating report...');
      const report = reportService.generateSummary(
        results,
        questions,
        Object.keys(criteria).length > 0 ? criteria : undefined
      );
      progress.succeed('Report generated');

      // Output report based on format
      switch (options.format) {
        case 'console':
          console.log('\n' + reportService.formatReport(report));
          break;

        case 'json':
          if (!options.output) {
            throw new Error('--output <file> is required for JSON format');
          }
          await reportService.exportJSON(report, options.output);
          console.log(`\n✓ JSON report saved to: ${options.output}`);
          break;

        case 'csv':
          if (!options.output) {
            throw new Error('--output <file> is required for CSV format');
          }
          await reportService.exportCSV(report, options.output);
          console.log(`\n✓ CSV report saved to: ${options.output}`);
          break;

        default:
          throw new Error(`Unknown format: ${options.format}. Use console, json, or csv.`);
      }

      logger.info('Report command completed', {
        results: results.length,
        format: options.format,
        output: options.output,
      });
    } catch (error) {
      progress.fail('Failed to generate report');
      handleError(error);
    }
  });
