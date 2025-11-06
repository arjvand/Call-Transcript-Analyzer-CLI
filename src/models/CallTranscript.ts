/**
 * CallTranscript model - Represents a call recording transcript from Close CRM
 */

export type DealStage = 'Discovery' | 'Demo' | 'Negotiation' | 'Closed Won' | 'Closed Lost';

/**
 * Structured transcript format from Close.com API
 */
export interface TranscriptUtterance {
  speaker_label?: string;
  speaker_side?: 'contact' | 'close-user';
  start?: number;
  end?: number;
  text: string;
  words?: Array<{
    text: string;
    start?: number;
    end?: number;
  }>;
}

export interface StructuredTranscript {
  id?: string;
  has_speaker_labels?: boolean;
  speakers?: Array<{
    speaker_label: string;
    speaker_side: 'contact' | 'close-user';
    talk_time?: number;
    talk_percentage?: number;
  }>;
  utterances?: TranscriptUtterance[];
  summary_text?: string;
  summary_html?: string;
}

export interface CallTranscript {
  id: string;
  transcriptText: string | StructuredTranscript;
  callDate: Date;
  sdrName: string;
  dealStage: DealStage;
  duration?: number;
  metadata?: Record<string, unknown>;
}

/**
 * Validate a CallTranscript object
 */
export function validateCallTranscript(transcript: CallTranscript): boolean {
  if (!transcript.id || !transcript.id.startsWith('call_')) {
    return false;
  }

  // Validate transcriptText - can be string or structured object
  if (!transcript.transcriptText) {
    return false;
  }

  if (typeof transcript.transcriptText === 'string') {
    if (transcript.transcriptText.length === 0) {
      return false;
    }
  } else if (typeof transcript.transcriptText === 'object') {
    // For structured transcript, ensure it has either utterances or summary
    const hasUtterances = transcript.transcriptText.utterances && transcript.transcriptText.utterances.length > 0;
    const hasSummary = transcript.transcriptText.summary_text && transcript.transcriptText.summary_text.length > 0;
    if (!hasUtterances && !hasSummary) {
      return false;
    }
  }

  if (!transcript.callDate || !(transcript.callDate instanceof Date)) {
    return false;
  }

  if (!transcript.sdrName || transcript.sdrName.length === 0) {
    return false;
  }

  const validStages: DealStage[] = ['Discovery', 'Demo', 'Negotiation', 'Closed Won', 'Closed Lost'];
  if (!validStages.includes(transcript.dealStage)) {
    return false;
  }

  return true;
}
