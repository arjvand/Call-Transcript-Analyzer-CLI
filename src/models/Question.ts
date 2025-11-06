/**
 * Question model - Represents a predefined analysis question
 */

export type AnswerFormat = 'multiple_choice' | 'rating_scale' | 'free_text';

export interface ScaleRange {
  min: number;
  max: number;
}

export interface Question {
  id: string;
  text: string;
  answerFormat: AnswerFormat;
  options?: string[];
  scaleRange?: ScaleRange;
  includeInReport: boolean;
}

/**
 * Validate a Question object
 */
export function validateQuestion(question: Question): boolean {
  if (!question.id || !question.text || !question.answerFormat) {
    return false;
  }

  // Multiple choice questions must have options
  if (question.answerFormat === 'multiple_choice') {
    if (!question.options || question.options.length < 2) {
      return false;
    }
  }

  // Rating scale questions must have scaleRange
  if (question.answerFormat === 'rating_scale') {
    if (!question.scaleRange || question.scaleRange.min >= question.scaleRange.max) {
      return false;
    }
  }

  // Free text questions cannot be included in reports
  if (question.answerFormat === 'free_text' && question.includeInReport) {
    return false;
  }

  return true;
}
