/**
 * BatchStateService - Manages persistent batch state storage
 */

import * as fs from 'fs-extra';
import * as path from 'path';
import { logger } from '../cli/utils/logger';

export interface BatchState {
  batchId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  createdAt: Date;
  updatedAt: Date;
  transcriptIds: string[];
  inputFileId?: string;
  outputFileId?: string;
  metadata?: {
    transcriptCount: number;
    questionCount: number;
    outputDir: string;
  };
}

export class BatchStateService {
  private stateDir: string;
  private stateFilePath: string;

  constructor(stateDir: string = './analysis-results/.batch-state') {
    this.stateDir = stateDir;
    this.stateFilePath = path.join(stateDir, 'batch-state.json');
  }

  /**
   * Initialize state directory
   */
  private async ensureStateDir(): Promise<void> {
    await fs.ensureDir(this.stateDir);
  }

  /**
   * Load all batch states
   */
  private async loadStates(): Promise<Record<string, BatchState>> {
    try {
      await this.ensureStateDir();

      if (await fs.pathExists(this.stateFilePath)) {
        const data = await fs.readJSON(this.stateFilePath) as Record<string, BatchState>;
        // Convert date strings back to Date objects
        Object.values(data).forEach((state) => {
          state.createdAt = new Date(state.createdAt);
          state.updatedAt = new Date(state.updatedAt);
        });
        return data;
      }

      return {};
    } catch (error) {
      logger.error('Failed to load batch states', { error });
      return {};
    }
  }

  /**
   * Save batch states
   */
  private async saveStates(states: Record<string, BatchState>): Promise<void> {
    try {
      await this.ensureStateDir();
      await fs.writeJSON(this.stateFilePath, states, { spaces: 2 });
      logger.debug('Batch states saved', { count: Object.keys(states).length });
    } catch (error) {
      logger.error('Failed to save batch states', { error });
      throw error;
    }
  }

  /**
   * Store a new batch state
   */
  async storeBatch(
    batchId: string,
    transcriptIds: string[],
    metadata?: BatchState['metadata']
  ): Promise<void> {
    const states = await this.loadStates();

    states[batchId] = {
      batchId,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
      transcriptIds,
      metadata,
    };

    await this.saveStates(states);
    logger.info('Batch state stored', { batchId, transcripts: transcriptIds.length });
  }

  /**
   * Update batch state
   */
  async updateBatch(
    batchId: string,
    updates: Partial<BatchState>
  ): Promise<void> {
    const states = await this.loadStates();

    if (!states[batchId]) {
      logger.warn('Attempted to update non-existent batch', { batchId });
      return;
    }

    states[batchId] = {
      ...states[batchId],
      ...updates,
      updatedAt: new Date(),
    };

    await this.saveStates(states);
    logger.debug('Batch state updated', { batchId, status: updates.status });
  }

  /**
   * Get batch state by ID
   */
  async getBatch(batchId: string): Promise<BatchState | null> {
    const states = await this.loadStates();
    return states[batchId] || null;
  }

  /**
   * Get all pending batches
   */
  async getPendingBatches(): Promise<BatchState[]> {
    const states = await this.loadStates();
    return Object.values(states).filter(
      (state) => state.status === 'pending' || state.status === 'processing'
    );
  }

  /**
   * Check if there are any pending batches
   */
  async hasPendingBatches(): Promise<boolean> {
    const pending = await this.getPendingBatches();
    return pending.length > 0;
  }

  /**
   * Get the most recent pending batch
   */
  async getLatestPendingBatch(): Promise<BatchState | null> {
    const pending = await this.getPendingBatches();

    if (pending.length === 0) {
      return null;
    }

    // Sort by creation date descending
    pending.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return pending[0];
  }

  /**
   * Remove completed or failed batch states
   */
  async cleanupBatch(batchId: string): Promise<void> {
    const states = await this.loadStates();

    if (states[batchId]) {
      delete states[batchId];
      await this.saveStates(states);
      logger.info('Batch state cleaned up', { batchId });
    }
  }

  /**
   * Clean up old completed/failed batches (older than specified days)
   */
  async cleanupOldBatches(olderThanDays: number = 7): Promise<number> {
    const states = await this.loadStates();
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - olderThanDays);

    let cleaned = 0;

    for (const [batchId, state] of Object.entries(states)) {
      if (
        (state.status === 'completed' || state.status === 'failed') &&
        state.updatedAt < cutoffDate
      ) {
        delete states[batchId];
        cleaned++;
      }
    }

    if (cleaned > 0) {
      await this.saveStates(states);
      logger.info(`Cleaned up ${cleaned} old batch states`);
    }

    return cleaned;
  }

  /**
   * List all batches with their status
   */
  async listAllBatches(): Promise<BatchState[]> {
    const states = await this.loadStates();
    return Object.values(states).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
    );
  }
}
