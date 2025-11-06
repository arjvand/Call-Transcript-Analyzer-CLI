/**
 * AnalysisService - Orchestrates the analysis workflow
 */

import { CallTranscript } from '../models/CallTranscript';
import { Question } from '../models/Question';
import { AnalysisResult } from '../models/AnalysisResult';
import { OpenAIService } from './OpenAIService';
import { BatchStateService } from './BatchStateService';
import { logger } from '../cli/utils/logger';
import { writeJSON, fileExists } from '../lib/fileOperations';
import { AppError, ExitCode } from '../cli/utils/errorHandler';
import * as path from 'path';

export interface AnalysisOptions {
  outputDir: string;
  overwrite?: boolean;
  useBatch?: boolean; // Use batch API (default: false)
  onProgress?: (status: string, completed: number, total: number) => void;
}

export class AnalysisService {
  private openaiService: OpenAIService;
  private batchStateService: BatchStateService;

  constructor(openaiApiKey: string, openaiModel?: string, stateDir?: string) {
    this.openaiService = new OpenAIService(openaiApiKey, openaiModel);
    this.batchStateService = new BatchStateService(stateDir);
  }

  /**
   * Get batch state service instance
   */
  public getBatchStateService(): BatchStateService {
    return this.batchStateService;
  }

  /**
   * Analyze transcripts using OpenAI (batch or non-batch)
   */
  public async analyzeTranscripts(
    transcripts: CallTranscript[],
    questions: Question[],
    options: AnalysisOptions
  ): Promise<AnalysisResult[]> {
    const useBatch = options.useBatch || false;

    logger.info('Starting transcript analysis', {
      transcripts: transcripts.length,
      questions: questions.length,
      mode: useBatch ? 'batch' : 'direct'
    });

    // Filter out already analyzed transcripts if not overwriting
    const transcriptsToAnalyze = await this.filterTranscripts(
      transcripts,
      options.outputDir,
      options.overwrite || false
    );

    if (transcriptsToAnalyze.length === 0) {
      logger.info('All transcripts already analyzed');
      return [];
    }

    logger.info(`Analyzing ${transcriptsToAnalyze.length} transcripts`);

    if (useBatch) {
      return this.analyzeWithBatch(transcriptsToAnalyze, questions, options);
    } else {
      return this.analyzeWithoutBatch(transcriptsToAnalyze, questions, options);
    }
  }

  /**
   * Analyze transcripts using direct API calls (non-batch)
   */
  private async analyzeWithoutBatch(
    transcripts: CallTranscript[],
    questions: Question[],
    options: AnalysisOptions
  ): Promise<AnalysisResult[]> {
    logger.info('Using direct API mode');

    // Analyze transcripts
    const results = await this.openaiService.analyzeTranscriptsNonBatch(
      transcripts,
      questions,
      (completed, total) => {
        if (options.onProgress) {
          options.onProgress('analyzing', completed, total);
        }
      }
    );

    // Save results
    await this.saveResults(results, options.outputDir);

    logger.info(`Analysis complete: ${results.length} transcripts analyzed`);
    return results;
  }

  /**
   * Analyze transcripts using OpenAI batch API
   */
  private async analyzeWithBatch(
    transcripts: CallTranscript[],
    questions: Question[],
    options: AnalysisOptions
  ): Promise<AnalysisResult[]> {
    logger.info('Using batch API mode');

    // Check for pending batches
    const pendingBatch = await this.batchStateService.getLatestPendingBatch();
    if (pendingBatch) {
      logger.warn('Found existing pending batch', {
        batchId: pendingBatch.batchId,
        createdAt: pendingBatch.createdAt,
        transcripts: pendingBatch.transcriptIds.length
      });

      throw new AppError(
        `A pending batch already exists (ID: ${pendingBatch.batchId})`,
        ExitCode.GENERAL_ERROR,
        'Wait for the existing batch to complete or use the batch status command to check progress'
      );
    }

    let batchId: string | null = null;

    try {
      // Create batch input file
      const inputFilePath = await this.openaiService.createBatchInput(
        transcripts,
        questions
      );

      // Upload batch file
      const inputFileId = await this.openaiService.uploadBatchFile(inputFilePath);

      // Create batch job
      batchId = await this.openaiService.createBatch(inputFileId);

      // Store batch state
      await this.batchStateService.storeBatch(
        batchId,
        transcripts.map(t => t.id),
        {
          transcriptCount: transcripts.length,
          questionCount: questions.length,
          outputDir: options.outputDir
        }
      );

      // Update status to processing
      await this.batchStateService.updateBatch(batchId, { status: 'processing' });

      // Poll for completion
      const batch = await this.openaiService.pollBatchStatus(batchId, options.onProgress);

      // Download results
      const results = await this.openaiService.downloadResults(batch, questions);

      // Save results
      await this.saveResults(results, options.outputDir);

      // Mark batch as completed and clean up
      await this.batchStateService.updateBatch(batchId, { status: 'completed' });
      await this.batchStateService.cleanupBatch(batchId);

      logger.info(`Analysis complete: ${results.length} transcripts analyzed`);
      return results;
    } catch (error) {
      // Mark batch as failed if we have a batch ID
      if (batchId) {
        await this.batchStateService.updateBatch(batchId, { status: 'failed' });
      }
      throw error;
    }
  }

  /**
   * Filter transcripts based on existing analysis results
   */
  private async filterTranscripts(
    transcripts: CallTranscript[],
    outputDir: string,
    overwrite: boolean
  ): Promise<CallTranscript[]> {
    if (overwrite) {
      return transcripts;
    }

    const filtered: CallTranscript[] = [];

    for (const transcript of transcripts) {
      const filePath = path.join(outputDir, `${transcript.id}.json`);
      const exists = await fileExists(filePath);

      if (!exists) {
        filtered.push(transcript);
      } else {
        logger.debug(`Skipping already analyzed transcript: ${transcript.id}`);
      }
    }

    return filtered;
  }

  /**
   * Save analysis results as individual JSON files
   */
  public async saveResults(
    results: AnalysisResult[],
    outputDir: string,
    overwrite: boolean = false
  ): Promise<void> {
    logger.info(`Saving ${results.length} analysis results to ${outputDir}`);

    for (const result of results) {
      const filePath = path.join(outputDir, `${result.callId}.json`);

      try {
        await writeJSON(filePath, result, overwrite);
        logger.debug(`Saved analysis result: ${filePath}`);
      } catch (error) {
        logger.error(`Failed to save analysis result for ${result.callId}`, { error });
      }
    }

    logger.info(`Successfully saved ${results.length} analysis results`);
  }
}
