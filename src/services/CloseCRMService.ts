/**
 * CloseCRMService - Handles all interactions with Close CRM API
 */

import axios, { AxiosInstance, AxiosError } from 'axios';
import { CallTranscript, DealStage } from '../models/CallTranscript';
import { FilterCriteria, toCloseCRMParams } from '../models/FilterCriteria';
import { logger, logApiRequest } from '../cli/utils/logger';
import {
  createInvalidCredentialsError,
  createRateLimitError,
  AppError,
  ExitCode,
} from '../cli/utils/errorHandler';

export class CloseCRMService {
  private client: AxiosInstance;
  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
    this.client = axios.create({
      baseURL: 'https://api.close.com/api/v1',
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Request interceptor to add auth header (Close CRM uses Basic Auth)
    this.client.interceptors.request.use(
      (config) => {
        // Close CRM uses Basic Authentication with API key as username and empty password
        const credentials = Buffer.from(`${this.apiKey}:`).toString('base64');
        config.headers.Authorization = `Basic ${credentials}`;
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor for error handling
    this.client.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        return this.handleError(error);
      }
    );
  }

  /**
   * Fetch calls from Close CRM with optional filters
   */
  public async fetchCalls(criteria?: FilterCriteria): Promise<CallTranscript[]> {
    const startTime = Date.now();
    const transcripts: CallTranscript[] = [];

    try {
      // Build query parameters from filter criteria
      const params = criteria ? toCloseCRMParams(criteria) : {};
      params['_limit'] = '100'; // Pagination limit
      params['_fields'] = 'id,date_created,user_id,user_name,lead_id,contact_id,direction,status,duration,recording_id,has_recording,recording_transcript,custom';

      // If SDR names are specified, get user IDs first
      let userIds: string[] = [];
      if (criteria?.sdrNames && criteria.sdrNames.length > 0) {
        userIds = await this.getUserIdsByNames(criteria.sdrNames);
      }

      let hasMore = true;
      let skip = 0;

      while (hasMore) {
        params['_skip'] = skip.toString();

        logger.info('Fetching calls from Close CRM', { skip, limit: params['_limit'] });

        const response = await this.client.get('/activity/call/', { params });

        const calls = response.data.data || [];
        hasMore = response.data.has_more || false;
        skip += calls.length;

        logger.debug(`Processing ${calls.length} calls from batch (skip: ${skip - calls.length})`);

        for (const call of calls) {
          // Apply additional filters
          if (criteria) {
            // Filter by user ID if specified
            if (userIds.length > 0 && !userIds.includes(call.user_id)) {
              continue;
            }

            // Filter by deal stage if specified
            if (
              criteria.dealStages &&
              criteria.dealStages.length > 0 &&
              !criteria.dealStages.includes(call.custom?.deal_stage)
            ) {
              continue;
            }

            // Filter by call IDs if specified
            if (
              criteria.callIds &&
              criteria.callIds.length > 0 &&
              !criteria.callIds.includes(call.id)
            ) {
              continue;
            }
          }

          // Extract transcript if call has recording_transcript field
          if (call.recording_transcript || call.recording_id) {
            logger.debug(`Call ${call.id} has transcript data, extracting...`);
            try {
              const transcript = this.fetchCallTranscript(call);
              if (transcript) {
                transcripts.push(transcript);
                logger.info(`Successfully extracted transcript for call ${call.id}`);
              }
            } catch (error) {
              logger.warn(`Failed to extract transcript for call ${call.id}`, { error });
              // Continue with other calls even if one fails
            }
          } else {
            // Log first few to avoid spam
            if (transcripts.length === 0) {
              logger.debug(`Call ${call.id} has no recording_transcript field (recording_id: ${call.recording_id}, has_recording: ${call.has_recording})`);
            }
          }
        }
      }

      const duration = Date.now() - startTime;
      logApiRequest('Close CRM', 'GET /activity/call/', duration, 200);

      const totalCalls = skip;
      const callsWithRecordings = transcripts.length;
      logger.info(`Fetched ${callsWithRecordings} call transcripts from ${totalCalls} total calls`);

      if (callsWithRecordings === 0 && totalCalls > 0) {
        logger.warn(`No transcripts found. This could mean:
          1. Calls don't have recordings (recording_id field missing)
          2. AI transcription is not enabled in Close CRM
          3. Recordings exist but transcripts haven't been generated yet`);
      }

      return transcripts;
    } catch (error) {
      const duration = Date.now() - startTime;
      logApiRequest('Close CRM', 'GET /activity/call/', duration, undefined, error as Error);
      throw error;
    }
  }

  /**
   * Get user IDs by SDR names
   */
  public async getUserIdsByNames(sdrNames: string[]): Promise<string[]> {
    const startTime = Date.now();

    try {
      logger.info('Looking up SDR user IDs', { sdrNames });

      const response = await this.client.get('/user/', {
        params: { _limit: '100' },
      });

      const users = response.data.data || [];
      const userIds: string[] = [];

      for (const sdrName of sdrNames) {
        const user = users.find(
          (u: { name: string }) => u.name.toLowerCase() === sdrName.toLowerCase()
        );
        if (user) {
          userIds.push(user.id);
        } else {
          logger.warn(`SDR not found: ${sdrName}`);
        }
      }

      const duration = Date.now() - startTime;
      logApiRequest('Close CRM', 'GET /user/', duration, 200);

      return userIds;
    } catch (error) {
      const duration = Date.now() - startTime;
      logApiRequest('Close CRM', 'GET /user/', duration, undefined, error as Error);
      throw error;
    }
  }

  /**
   * Remove 'words' field from transcript utterances to reduce storage size
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private removeWordsFromTranscript(transcriptData: any): any {
    // Create a deep copy to avoid mutating the original
    const cleaned = { ...transcriptData };

    // Remove 'words' from each utterance if present
    if (cleaned.utterances && Array.isArray(cleaned.utterances)) {
      cleaned.utterances = cleaned.utterances.map((utterance: any) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { words: _words, ...utteranceWithoutWords } = utterance;
        return utteranceWithoutWords;
      });
    }

    return cleaned;
  }

  /**
   * Extract transcript data from a call object
   * (Transcript is now fetched with _fields parameter in the main call)
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private fetchCallTranscript(call: any): CallTranscript | null {
    try {
      // Close CRM uses 'recording_transcript' field for AI transcription
      const transcriptData = call.recording_transcript || call.transcript || call.transcript_text;

      if (!transcriptData) {
        logger.debug(`Call ${call.id} has no transcript data, skipping`);
        return null;
      }

      // Determine the transcript format
      let transcriptText: string | any;

      if (typeof transcriptData === 'string') {
        // Simple string transcript
        transcriptText = transcriptData;
        if (transcriptText.trim().length === 0) {
          logger.debug(`Call ${call.id} has empty transcript, skipping`);
          return null;
        }
      } else if (typeof transcriptData === 'object' && transcriptData !== null) {
        // Structured transcript from Close.com - preserve the full structure
        const hasUtterances = transcriptData.utterances && Array.isArray(transcriptData.utterances) && transcriptData.utterances.length > 0;
        const hasSummary = transcriptData.summary_text && transcriptData.summary_text.trim().length > 0;

        if (!hasUtterances && !hasSummary) {
          logger.debug(`Call ${call.id} has empty structured transcript, skipping`);
          return null;
        }

        // Store the structured transcript, removing the 'words' field from utterances
        transcriptText = this.removeWordsFromTranscript(transcriptData);
      } else {
        logger.debug(`Call ${call.id} has unknown transcript format, skipping`);
        return null;
      }

      return {
        id: call.id,
        transcriptText: transcriptText,
        callDate: new Date(call.date_created),
        sdrName: call.user_name || 'Unknown',
        dealStage: (call.custom?.deal_stage as DealStage) || 'Discovery',
        duration: call.duration,
        metadata: {
          lead_id: call.lead_id,
          contact_id: call.contact_id,
          direction: call.direction,
          status: call.status,
          recording_id: call.recording_id,
        },
      };
    } catch (error) {
      logger.error(`Failed to extract transcript for call ${call.id}`, { error });
      return null;
    }
  }

  /**
   * Handle API errors from Close CRM
   */
  private handleError(error: AxiosError): never {
    const status = error.response?.status;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const message = (error.response?.data as any)?.error || error.message;

    logger.error('Close CRM API error', { status, message });

    switch (status) {
      case 401:
        throw createInvalidCredentialsError('Close CRM');

      case 429: {
        const retryAfter = parseInt(error.response?.headers['retry-after'] || '60', 10);
        throw createRateLimitError('Close CRM', retryAfter);
      }

      case 500:
      case 502:
      case 503:
        throw new AppError(
          `Close CRM server error: ${message}`,
          ExitCode.GENERAL_ERROR,
          'The Close CRM API is experiencing issues. Please try again later.'
        );

      default:
        throw new AppError(`Close CRM API error: ${message}`, ExitCode.GENERAL_ERROR);
    }
  }
}
