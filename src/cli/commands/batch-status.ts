/**
 * Batch Status command - Check status of pending batches
 */

import { Command } from 'commander';
import { BatchStateService } from '../../services/BatchStateService';
import { logger } from '../utils/logger';
import { handleError } from '../utils/errorHandler';

export const batchStatusCommand = new Command('batch-status')
  .description('Check status of OpenAI batch jobs')
  .option('--all', 'Show all batches including completed and failed', false)
  .option('--cleanup', 'Clean up old completed/failed batches', false)
  .option('--days <number>', 'Days to keep completed batches (with --cleanup)', '7')
  .action(async (options) => {
    try {
      const batchStateService = new BatchStateService();

      // Handle cleanup
      if (options.cleanup) {
        const days = parseInt(options.days, 10);
        console.log(`\nCleaning up batches older than ${days} days...`);
        const cleaned = await batchStateService.cleanupOldBatches(days);
        console.log(`Cleaned up ${cleaned} old batch(es)\n`);
        return;
      }

      // Get batches
      const batches = options.all
        ? await batchStateService.listAllBatches()
        : await batchStateService.getPendingBatches();

      if (batches.length === 0) {
        console.log(
          options.all ? '\nNo batches found' : '\nNo pending batches found'
        );
        return;
      }

      console.log(options.all ? '\n=== All Batches ===' : '\n=== Pending Batches ===');
      console.log('');

      for (const batch of batches) {
        const statusSymbol = getStatusSymbol(batch.status);
        console.log(`${statusSymbol} Batch ID: ${batch.batchId}`);
        console.log(`  Status: ${batch.status}`);
        console.log(`  Created: ${batch.createdAt.toLocaleString()}`);
        console.log(`  Updated: ${batch.updatedAt.toLocaleString()}`);
        console.log(`  Transcripts: ${batch.transcriptIds.length}`);

        if (batch.metadata) {
          console.log(`  Questions: ${batch.metadata.questionCount}`);
          console.log(`  Output Dir: ${batch.metadata.outputDir}`);
        }

        // Calculate time elapsed
        const elapsed = Date.now() - batch.createdAt.getTime();
        const minutes = Math.floor(elapsed / 60000);
        const hours = Math.floor(minutes / 60);

        if (hours > 0) {
          console.log(`  Time Elapsed: ${hours}h ${minutes % 60}m`);
        } else {
          console.log(`  Time Elapsed: ${minutes}m`);
        }

        console.log('');
      }

      // Show suggestions
      if (!options.all && batches.length > 0) {
        console.log('Tip: Use --all to see completed and failed batches');
      }
      if (options.all && batches.some(b => b.status === 'completed' || b.status === 'failed')) {
        console.log('Tip: Use --cleanup to remove old completed/failed batches');
      }

      logger.info('Batch status command completed', {
        batches: batches.length,
        showAll: options.all
      });
    } catch (error) {
      handleError(error);
    }
  });

function getStatusSymbol(status: string): string {
  switch (status) {
    case 'pending':
      return '⏳';
    case 'processing':
      return '🔄';
    case 'completed':
      return '✅';
    case 'failed':
      return '❌';
    default:
      return '❓';
  }
}
