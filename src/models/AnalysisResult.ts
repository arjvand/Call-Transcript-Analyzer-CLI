/**
 * AnalysisResult model - Represents the output from OpenAI ChatGPT analysis
 */

export interface QuestionAnswer {
  questionId: string;
  answer: string;
  confidence?: number;
}

export interface AnalysisResult {
  callId: string;
  answers: QuestionAnswer[];
  analysisTimestamp: Date;
  batchId?: string;
  processingDuration?: number;
}

/**
 * Validate an AnalysisResult object
 */
export function validateAnalysisResult(result: AnalysisResult): boolean {
  if (!result.callId || !result.callId.startsWith('call_')) {
    return false;
  }

  if (!result.answers || result.answers.length === 0) {
    return false;
  }

  if (!result.analysisTimestamp || !(result.analysisTimestamp instanceof Date)) {
    return false;
  }

  // Validate each QuestionAnswer
  for (const qa of result.answers) {
    if (!qa.questionId || !qa.answer) {
      return false;
    }
    if (qa.confidence !== undefined && (qa.confidence < 0 || qa.confidence > 1)) {
      return false;
    }
  }

  return true;
}
