/**
 * Migrate command - Re-normalize existing analysis results
 */

import { Command } from 'commander';
import { ConfigService } from '../../services/ConfigService';
import { ProgressIndicator } from '../utils/progress';
import { logger } from '../utils/logger';
import { handleError } from '../utils/errorHandler';
import { readAllJSON, writeJSON } from '../../lib/fileOperations';
import { AnalysisResult } from '../../models/AnalysisResult';
import { normalizeAnswers } from '../../utils/answerNormalizer';
import * as fs from 'fs-extra';
import * as path from 'path';

export const migrateCommand = new Command('migrate')
  .description('Re-normalize existing analysis results with updated validation rules')
  .option('-i, --input <dir>', 'Input directory with analysis results', './analysis-results/analyzed')
  .option('-q, --questions <file>', 'Questions configuration file')
  .option('--backup', 'Create backup before migration', true)
  .option('--no-backup', 'Skip backup creation')
  .option('--dry-run', 'Preview changes without modifying files')
  .action(async (options) => {
    const progress = new ProgressIndicator();

    try {
      // Load questions
      progress.start('Loading questions configuration...');
      const questions = await ConfigService.getInstance().loadQuestions(options.questions);
      progress.succeed(`Loaded ${questions.length} questions`);

      // Load all analysis results
      progress.start('Loading analysis results...');
      const resultsDir = path.resolve(options.input);

      if (!(await fs.pathExists(resultsDir))) {
        throw new Error(`Analysis results directory not found: ${resultsDir}`);
      }

      const results: AnalysisResult[] = await readAllJSON<AnalysisResult>(resultsDir);

      if (results.length === 0) {
        progress.warn('No analysis results found');
        console.log(`\nNo analysis result files found in ${resultsDir}`);
        return;
      }

      progress.succeed(`Loaded ${results.length} analysis results`);

      // Create backup if requested
      if (options.backup && !options.dryRun) {
        progress.start('Creating backup...');
        const backupDir = `${resultsDir}.backup.${Date.now()}`;
        await fs.copy(resultsDir, backupDir);
        progress.succeed(`Backup created at ${backupDir}`);
      }

      // Re-normalize all answers
      progress.start('Re-normalizing answers...');

      let modifiedCount = 0;
      let totalChanges = 0;
      const changeLog: Array<{
        callId: string;
        questionId: string;
        before: string;
        after: string;
        warning?: string;
      }> = [];

      for (const result of results) {
        const originalAnswers = [...result.answers];
        const normalizedAnswers = normalizeAnswers(result.answers, questions);

        // Check if any answers changed
        let hasChanges = false;
        for (let i = 0; i < normalizedAnswers.length; i++) {
          const original = originalAnswers[i];
          const normalized = normalizedAnswers[i];

          if (original.answer !== normalized.answer) {
            hasChanges = true;
            totalChanges++;

            changeLog.push({
              callId: result.callId,
              questionId: normalized.questionId,
              before: original.answer,
              after: normalized.answer,
              warning: normalized.validationWarning,
            });
          }
        }

        if (hasChanges) {
          modifiedCount++;

          // Update the result with normalized answers
          result.answers = normalizedAnswers.map(({ questionId, answer }) => ({
            questionId,
            answer,
          }));

          // Save the updated result (unless dry-run)
          if (!options.dryRun) {
            const filePath = path.join(resultsDir, `${result.callId}.json`);
            await writeJSON(filePath, result, true);
          }
        }
      }

      progress.succeed('Re-normalization complete');

      // Display summary
      console.log('\n' + '━'.repeat(60));
      console.log(' MIGRATION SUMMARY');
      console.log('━'.repeat(60));
      console.log(`Total files processed: ${results.length}`);
      console.log(`Files modified: ${modifiedCount}`);
      console.log(`Total answer changes: ${totalChanges}`);

      if (options.dryRun) {
        console.log('\n⚠ DRY RUN MODE - No files were modified');
      }

      // Show detailed change log if there are changes
      if (changeLog.length > 0) {
        console.log('\n' + '─'.repeat(60));
        console.log(' CHANGES DETECTED');
        console.log('─'.repeat(60));

        const maxToShow = 20;
        const changesToShow = changeLog.slice(0, maxToShow);

        for (const change of changesToShow) {
          console.log(`\nCall: ${change.callId}`);
          console.log(`Question: ${change.questionId}`);
          console.log(`  Before: "${change.before}"`);
          console.log(`  After:  "${change.after}"`);
          if (change.warning) {
            console.log(`  Warning: ${change.warning}`);
          }
        }

        if (changeLog.length > maxToShow) {
          console.log(`\n... and ${changeLog.length - maxToShow} more changes`);
        }
      } else {
        console.log('\n✓ No changes needed - all answers already normalized');
      }

      console.log('\n' + '━'.repeat(60));

      if (!options.dryRun && modifiedCount > 0) {
        console.log('\n✓ Migration completed successfully');
        console.log('\nYou can now run "call-analyzer report" to see the updated results');
      } else if (options.dryRun && modifiedCount > 0) {
        console.log('\n⚠ Dry run complete - run without --dry-run to apply changes');
      }

      logger.info('Migrate command completed', {
        totalFiles: results.length,
        modifiedFiles: modifiedCount,
        totalChanges,
        dryRun: options.dryRun,
      });
    } catch (error) {
      progress.fail('Migration failed');
      handleError(error);
    }
  });
