/**
 * OpenAIService - Handles all interactions with OpenAI Batch API
 */

import OpenAI from 'openai';
import { CallTranscript } from '../models/CallTranscript';
import { Question } from '../models/Question';
import { AnalysisResult, QuestionAnswer } from '../models/AnalysisResult';
import { logger, logApiRequest } from '../cli/utils/logger';
import {
  createInvalidCredentialsError,
  createRateLimitError,
  AppError,
  ExitCode,
} from '../cli/utils/errorHandler';
import * as fs from 'fs-extra';
import * as path from 'path';
import * as os from 'os';
import { normalizeAnswer, NO_ANSWER_PROVIDED } from '../utils/answerNormalizer';

export class OpenAIService {
  private client: OpenAI;
  private model: string;

  constructor(apiKey: string, model: string = 'gpt-4o-mini') {
    this.client = new OpenAI({ apiKey });
    this.model = model;
    logger.info('OpenAI service initialized', { model: this.model });
  }

  /**
   * Analyze a single transcript directly (non-batch)
   */
  public async analyzeSingleTranscript(
    transcript: CallTranscript,
    questions: Question[]
  ): Promise<AnalysisResult> {
    const startTime = Date.now();

    try {
      // Create prompt from questions with JSON schema
      const questionsWithConstraints = questions.map((q, i) => {
        let questionText = `${i + 1}. ${q.text}`;

        if (q.answerFormat === 'multiple_choice' && q.options && q.options.length > 0) {
          questionText += `\n   Valid answers: ${q.options.map(o => `"${o}"`).join(', ')}`;
          questionText += '\n   You MUST choose EXACTLY one of these values (exact text match).';
        } else if (q.answerFormat === 'rating_scale' && q.scaleRange) {
          questionText += `\n   Valid range: ${q.scaleRange.min} to ${q.scaleRange.max}`;
          questionText += '\n   Respond with ONLY the number (e.g., "4" or "4.5"), no additional text.';
        }

        return questionText;
      }).join('\n\n');

      const prompt = `Analyze the following sales call transcript and answer these questions.

IMPORTANT INSTRUCTIONS:
- For multiple choice questions, you MUST use EXACTLY one of the provided valid answers (match text and capitalization exactly)
- For rating questions, respond with ONLY a number within the specified range (no text like "4 out of 5")
- Use the exact questionId shown in your response

Questions:
${questionsWithConstraints}

Call Transcript:
${transcript.transcriptText}

Response format:
{
  "answers": [
    {"questionId": "${questions[0]?.id || 'q1'}", "answer": "your exact answer"},
    {"questionId": "${questions[1]?.id || 'q2'}", "answer": "your exact answer"}
  ]
}

Provide one answer object for each question, using the exact questionId and following the format requirements above.`;

      logger.debug('Analyzing transcript', { callId: transcript.id });

      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          {
            role: 'system',
            content:
              'You are an expert sales call analyst. For each question, you MUST respond with the exact format specified:\n' +
              '- For multiple choice questions: choose ONLY from the provided valid answers (exact text match required, including capitalization)\n' +
              '- For rating questions: respond with ONLY the numeric value within the specified range (no additional text like "4 out of 5")\n' +
              '- For free text questions: provide a concise answer\n' +
              'Always respond in valid JSON format with no additional text outside the JSON structure.',
          },
          {
            role: 'user',
            content: prompt,
          },
        ],
        max_tokens: 1000,
        response_format: { type: 'json_object' },
      });

      const duration = Date.now() - startTime;
      logApiRequest('OpenAI', 'POST /chat/completions', duration, 200);

      const content = response.choices[0]?.message?.content || '';

      // Parse JSON response
      const answers = this.parseJsonResponse(content, questions);

      return {
        callId: transcript.id,
        answers,
        analysisTimestamp: new Date(),
      };
    } catch (error) {
      const duration = Date.now() - startTime;
      logApiRequest('OpenAI', 'POST /chat/completions', duration, undefined, error as Error);
      throw this.handleError(error);
    }
  }

  /**
   * Analyze multiple transcripts directly (non-batch) with progress callback
   */
  public async analyzeTranscriptsNonBatch(
    transcripts: CallTranscript[],
    questions: Question[],
    onProgress?: (completed: number, total: number) => void
  ): Promise<AnalysisResult[]> {
    logger.info('Starting non-batch analysis', { transcripts: transcripts.length });

    const results: AnalysisResult[] = [];
    let completed = 0;

    for (const transcript of transcripts) {
      try {
        const result = await this.analyzeSingleTranscript(transcript, questions);
        results.push(result);
        completed++;

        if (onProgress) {
          onProgress(completed, transcripts.length);
        }

        logger.debug('Transcript analyzed', { callId: transcript.id, completed, total: transcripts.length });
      } catch (error) {
        logger.error('Failed to analyze transcript', { callId: transcript.id, error });
        // Continue with next transcript instead of failing completely
      }
    }

    logger.info('Non-batch analysis complete', {
      total: transcripts.length,
      successful: results.length,
      failed: transcripts.length - results.length
    });

    return results;
  }

  /**
   * Create JSONL batch input file from transcripts and questions
   */
  public async createBatchInput(
    transcripts: CallTranscript[],
    questions: Question[]
  ): Promise<string> {
    const tempDir = path.join(os.tmpdir(), 'call-analyzer');
    await fs.ensureDir(tempDir);

    const inputFilePath = path.join(tempDir, `batch-input-${Date.now()}.jsonl`);
    const lines: string[] = [];

    for (const transcript of transcripts) {
      // Create prompt from questions with JSON schema
      const questionsWithConstraints = questions.map((q, i) => {
        let questionText = `${i + 1}. ${q.text}`;

        if (q.answerFormat === 'multiple_choice' && q.options && q.options.length > 0) {
          questionText += `\n   Valid answers: ${q.options.map(o => `"${o}"`).join(', ')}`;
          questionText += '\n   You MUST choose EXACTLY one of these values (exact text match).';
        } else if (q.answerFormat === 'rating_scale' && q.scaleRange) {
          questionText += `\n   Valid range: ${q.scaleRange.min} to ${q.scaleRange.max}`;
          questionText += '\n   Respond with ONLY the number (e.g., "4" or "4.5"), no additional text.';
        }

        return questionText;
      }).join('\n\n');

      const prompt = `Analyze the following sales call transcript and answer these questions.

IMPORTANT INSTRUCTIONS:
- For multiple choice questions, you MUST use EXACTLY one of the provided valid answers (match text and capitalization exactly)
- For rating questions, respond with ONLY a number within the specified range (no text like "4 out of 5")
- Use the exact questionId shown in your response

Questions:
${questionsWithConstraints}

Call Transcript:
${transcript.transcriptText}

Response format:
{
  "answers": [
    {"questionId": "${questions[0]?.id || 'q1'}", "answer": "your exact answer"},
    {"questionId": "${questions[1]?.id || 'q2'}", "answer": "your exact answer"}
  ]
}

Provide one answer object for each question, using the exact questionId and following the format requirements above.`;

      // Create batch request line
      const batchRequest = {
        custom_id: transcript.id,
        method: 'POST',
        url: '/v1/chat/completions',
        body: {
          model: this.model,
          messages: [
            {
              role: 'system',
              content:
                'You are an expert sales call analyst. For each question, you MUST respond with the exact format specified:\n' +
                '- For multiple choice questions: choose ONLY from the provided valid answers (exact text match required, including capitalization)\n' +
                '- For rating questions: respond with ONLY the numeric value within the specified range (no additional text like "4 out of 5")\n' +
                '- For free text questions: provide a concise answer\n' +
                'Always respond in valid JSON format with no additional text outside the JSON structure.',
            },
            {
              role: 'user',
              content: prompt,
            },
          ],
          max_tokens: 1000,
          response_format: { type: 'json_object' },
        },
      };

      lines.push(JSON.stringify(batchRequest));
    }

    await fs.writeFile(inputFilePath, lines.join('\n'));
    logger.info(`Created batch input file: ${inputFilePath}`, {
      transcripts: transcripts.length,
      questions: questions.length,
    });

    return inputFilePath;
  }

  /**
   * Upload batch file to OpenAI
   */
  public async uploadBatchFile(filePath: string): Promise<string> {
    const startTime = Date.now();

    try {
      logger.info('Uploading batch file to OpenAI');

      const file = await this.client.files.create({
        file: fs.createReadStream(filePath),
        purpose: 'batch',
      });

      const duration = Date.now() - startTime;
      logApiRequest('OpenAI', 'POST /files', duration, 200);

      logger.info(`Batch file uploaded: ${file.id}`);
      return file.id;
    } catch (error) {
      const duration = Date.now() - startTime;
      logApiRequest('OpenAI', 'POST /files', duration, undefined, error as Error);
      throw this.handleError(error);
    }
  }

  /**
   * Create batch job
   */
  public async createBatch(inputFileId: string): Promise<string> {
    const startTime = Date.now();

    try {
      logger.info('Creating batch job', { inputFileId });

      const batch = await this.client.batches.create({
        input_file_id: inputFileId,
        endpoint: '/v1/chat/completions',
        completion_window: '24h',
      });

      const duration = Date.now() - startTime;
      logApiRequest('OpenAI', 'POST /batches', duration, 200);

      logger.info(`Batch job created: ${batch.id}`);
      return batch.id;
    } catch (error) {
      const duration = Date.now() - startTime;
      logApiRequest('OpenAI', 'POST /batches', duration, undefined, error as Error);
      throw this.handleError(error);
    }
  }

  /**
   * Poll batch status until complete
   */
  public async pollBatchStatus(
    batchId: string,
    onProgress?: (status: string, completed: number, total: number) => void
  ): Promise<OpenAI.Batch> {
    const pollInterval = 10000; // 10 seconds
    const maxWaitTime = 3600000; // 1 hour
    const startTime = Date.now();

    logger.info('Polling batch status', { batchId });

    // eslint-disable-next-line no-constant-condition
    while (true) {
      const batch = await this.client.batches.retrieve(batchId);

      logger.debug('Batch status update', {
        batchId,
        status: batch.status,
        completed: batch.request_counts?.completed || 0,
        total: batch.request_counts?.total || 0,
      });

      if (onProgress) {
        onProgress(
          batch.status,
          batch.request_counts?.completed || 0,
          batch.request_counts?.total || 0
        );
      }

      if (batch.status === 'completed') {
        logger.info('Batch completed successfully', { batchId });
        return batch;
      }

      if (batch.status === 'failed' || batch.status === 'cancelled') {
        throw new AppError(
          `Batch ${batch.status}: ${batch.errors?.data?.[0]?.message || 'Unknown error'}`,
          ExitCode.GENERAL_ERROR,
          'Check your OpenAI API usage and batch limits'
        );
      }

      if (Date.now() - startTime > maxWaitTime) {
        throw new AppError(
          'Batch processing timeout (1 hour)',
          ExitCode.GENERAL_ERROR,
          'Large batches may take longer. Try splitting into smaller batches.'
        );
      }

      // Wait before next poll
      await new Promise((resolve) => setTimeout(resolve, pollInterval));
    }
  }

  /**
   * Download and parse batch results
   */
  public async downloadResults(
    batch: OpenAI.Batch,
    questions: Question[]
  ): Promise<AnalysisResult[]> {
    const startTime = Date.now();

    try {
      if (!batch.output_file_id) {
        throw new AppError('Batch has no output file', ExitCode.GENERAL_ERROR);
      }

      logger.info('Downloading batch results', { outputFileId: batch.output_file_id });

      const fileContent = await this.client.files.content(batch.output_file_id);
      const text = await fileContent.text();

      const duration = Date.now() - startTime;
      logApiRequest('OpenAI', `GET /files/${batch.output_file_id}/content`, duration, 200);

      // Parse JSONL output
      const results: AnalysisResult[] = [];
      const lines = text.trim().split('\n');

      for (const line of lines) {
        try {
          const result = JSON.parse(line);
          const analysisResult = this.parseAnalysisResult(result, questions);
          if (analysisResult) {
            results.push(analysisResult);
          }
        } catch (error) {
          logger.error('Failed to parse batch result line', { error, line });
        }
      }

      logger.info(`Downloaded ${results.length} analysis results`);
      return results;
    } catch (error) {
      const duration = Date.now() - startTime;
      logApiRequest(
        'OpenAI',
        `GET /files/${batch.output_file_id}/content`,
        duration,
        undefined,
        error as Error
      );
      throw this.handleError(error);
    }
  }

  /**
   * Parse batch result to AnalysisResult
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private parseAnalysisResult(
    batchResult: any,
    questions: Question[]
  ): AnalysisResult | null {
    try {
      const callId = batchResult.custom_id;
      const response = batchResult.response?.body?.choices?.[0]?.message?.content;

      if (!response) {
        logger.warn(`No response for call ${callId}`);
        return null;
      }

      // Parse JSON response
      const answers = this.parseJsonResponse(response, questions);

      return {
        callId,
        answers,
        analysisTimestamp: new Date(),
        batchId: batchResult.id,
      };
    } catch (error) {
      logger.error('Failed to parse analysis result', { error, batchResult });
      return null;
    }
  }

  /**
   * Parse JSON response from OpenAI into QuestionAnswer array
   */
  private parseJsonResponse(response: string, questions: Question[]): QuestionAnswer[] {
    try {
      // Try to parse as JSON
      const parsed = JSON.parse(response);

      if (parsed.answers && Array.isArray(parsed.answers)) {
        // Create a map for quick lookup
        const answerMap = new Map<string, string>();
        parsed.answers.forEach((item: { questionId: string; answer: string }) => {
          if (item.questionId && item.answer) {
            answerMap.set(item.questionId, item.answer);
          }
        });

        // Map to all questions, ensuring we have an answer for each
        // Apply normalization and validation to each answer
        return questions.map((question) => {
          const rawAnswer = answerMap.get(question.id) || NO_ANSWER_PROVIDED;
          const normalized = normalizeAnswer(rawAnswer, question);

          // Log validation warnings if present
          if (normalized.validationWarning) {
            logger.warn(`Answer validation issue for question ${question.id}: ${normalized.validationWarning}`);
          }

          return {
            questionId: question.id,
            answer: normalized.normalizedAnswer,
          };
        });
      }

      // If JSON structure doesn't match expected format, fall back
      logger.warn('JSON response structure does not match expected format', { parsed });
      return questions.map((question) => ({
        questionId: question.id,
        answer: NO_ANSWER_PROVIDED,
      }));
    } catch (error) {
      // If JSON parsing fails, try to extract from plain text (fallback for older responses)
      logger.warn('Failed to parse JSON response, attempting fallback parsing', { error });
      return this.extractAnswersFallback(response, questions);
    }
  }

  /**
   * Fallback method to extract answers from plain text response
   * Used when JSON parsing fails (for backwards compatibility)
   */
  private extractAnswersFallback(response: string, questions: Question[]): QuestionAnswer[] {
    const lines = response.split('\n').filter(line => line.trim());
    const answers: QuestionAnswer[] = [];

    // Try to find numbered answers (1., 2., etc.)
    for (const question of questions) {
      let rawAnswer = NO_ANSWER_PROVIDED;

      // Try to find by question number pattern
      const questionIndex = questions.indexOf(question);
      const numberPattern = new RegExp(`^\\s*${questionIndex + 1}[.):)]\\s*(.+)`, 'i');

      for (const line of lines) {
        const match = line.match(numberPattern);
        if (match && match[1]) {
          rawAnswer = match[1].trim().substring(0, 500);
          break;
        }
      }

      // Normalize and validate the extracted answer
      const normalized = normalizeAnswer(rawAnswer, question);

      if (normalized.validationWarning) {
        logger.warn(`Fallback parsing validation issue for question ${question.id}: ${normalized.validationWarning}`);
      }

      answers.push({
        questionId: question.id,
        answer: normalized.normalizedAnswer,
      });
    }

    return answers;
  }

  /**
   * Handle API errors from OpenAI
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private handleError(error: any): Error {
    if (error instanceof OpenAI.APIError) {
      logger.error('OpenAI API error', { status: error.status, message: error.message });

      switch (error.status) {
        case 401:
          return createInvalidCredentialsError('OpenAI');

        case 429:
          return createRateLimitError('OpenAI');

        default:
          return new AppError(
            `OpenAI API error: ${error.message}`,
            ExitCode.GENERAL_ERROR,
            'Check your OpenAI API key and quota'
          );
      }
    }

    return error;
  }
}
