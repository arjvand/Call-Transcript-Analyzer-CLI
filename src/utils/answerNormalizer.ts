/**
 * Answer Normalizer - Validates and normalizes answers from OpenAI
 *
 * Handles:
 * - Case normalization (Yes/yes/YES → Yes)
 * - Whitespace trimming
 * - Validation against expected options
 * - Auto-correction of close matches
 * - Rating scale validation
 */

import { Question } from '../models/Question';
import { logger } from '../cli/utils/logger';

export const NO_ANSWER_PROVIDED = 'No answer provided';

export interface NormalizationResult {
  normalizedAnswer: string;
  wasModified: boolean;
  validationWarning?: string;
}

/**
 * Calculate Levenshtein distance between two strings
 * Used for fuzzy matching to auto-correct typos
 */
function levenshteinDistance(str1: string, str2: string): number {
  const len1 = str1.length;
  const len2 = str2.length;
  const matrix: number[][] = [];

  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i];
  }

  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,      // deletion
        matrix[i][j - 1] + 1,      // insertion
        matrix[i - 1][j - 1] + cost // substitution
      );
    }
  }

  return matrix[len1][len2];
}

/**
 * Find the best match from a list of options using fuzzy string matching
 * Returns the matched option if distance is within threshold
 */
function findBestMatch(input: string, options: string[], maxDistance: number = 2): string | null {
  let bestMatch: string | null = null;
  let bestDistance = Infinity;

  const normalizedInput = input.toLowerCase().trim();

  for (const option of options) {
    const normalizedOption = option.toLowerCase();
    const distance = levenshteinDistance(normalizedInput, normalizedOption);

    if (distance === 0) {
      // Exact match (case-insensitive)
      return option;
    }

    if (distance < bestDistance && distance <= maxDistance) {
      bestDistance = distance;
      bestMatch = option;
    }
  }

  return bestMatch;
}

/**
 * Normalize answer for multiple choice questions
 */
function normalizeMultipleChoice(
  answer: string,
  question: Question
): NormalizationResult {
  if (!question.options || question.options.length === 0) {
    return {
      normalizedAnswer: answer.trim(),
      wasModified: false,
      validationWarning: 'Question has no options defined'
    };
  }

  const trimmedAnswer = answer.trim();

  // Skip normalization for "No answer provided"
  if (trimmedAnswer === NO_ANSWER_PROVIDED) {
    return {
      normalizedAnswer: NO_ANSWER_PROVIDED,
      wasModified: false
    };
  }

  // Try exact case-insensitive match first
  const exactMatch = question.options.find(
    opt => opt.toLowerCase() === trimmedAnswer.toLowerCase()
  );

  if (exactMatch) {
    // Check if answer was modified (either case change or whitespace trimming)
    const wasModified = exactMatch !== answer;
    if (wasModified) {
      logger.debug(`Normalized: "${answer}" → "${exactMatch}" for question ${question.id}`);
    }
    return {
      normalizedAnswer: exactMatch,
      wasModified
    };
  }

  // Try fuzzy matching for typos
  const fuzzyMatch = findBestMatch(trimmedAnswer, question.options);

  if (fuzzyMatch) {
    logger.warn(
      `Auto-corrected answer for question ${question.id}: "${trimmedAnswer}" → "${fuzzyMatch}" ` +
      `(possible typo or formatting issue)`
    );
    return {
      normalizedAnswer: fuzzyMatch,
      wasModified: true,
      validationWarning: `Auto-corrected from "${trimmedAnswer}" to "${fuzzyMatch}"`
    };
  }

  // No match found - mark as invalid
  logger.warn(
    `Invalid answer for question ${question.id}: "${trimmedAnswer}". ` +
    `Expected one of: ${question.options.join(', ')}. Marking as "No answer provided".`
  );

  return {
    normalizedAnswer: NO_ANSWER_PROVIDED,
    wasModified: true,
    validationWarning: `Invalid answer "${trimmedAnswer}" - not in expected options`
  };
}

/**
 * Normalize answer for rating scale questions
 */
function normalizeRatingScale(
  answer: string,
  question: Question
): NormalizationResult {
  if (!question.scaleRange) {
    return {
      normalizedAnswer: answer.trim(),
      wasModified: false,
      validationWarning: 'Question has no scale range defined'
    };
  }

  const trimmedAnswer = answer.trim();

  // Skip normalization for "No answer provided"
  if (trimmedAnswer === NO_ANSWER_PROVIDED) {
    return {
      normalizedAnswer: NO_ANSWER_PROVIDED,
      wasModified: false
    };
  }

  // Validate that the string is purely numeric (no text like "4 out of 5")
  // Allow only digits, optional decimal point, and optional +/- sign
  const numericPattern = /^[+-]?\d+(\.\d+)?$/;

  if (!numericPattern.test(trimmedAnswer)) {
    logger.warn(
      `Invalid rating for question ${question.id}: "${trimmedAnswer}" is not a valid number. ` +
      `Expected number between ${question.scaleRange.min} and ${question.scaleRange.max}.`
    );
    return {
      normalizedAnswer: NO_ANSWER_PROVIDED,
      wasModified: true,
      validationWarning: `Invalid rating "${trimmedAnswer}" - not a number`
    };
  }

  // Parse the number (accept "4" or "4.0")
  const numericValue = parseFloat(trimmedAnswer);

  // Validate range
  if (numericValue < question.scaleRange.min || numericValue > question.scaleRange.max) {
    logger.warn(
      `Rating out of range for question ${question.id}: ${numericValue}. ` +
      `Expected between ${question.scaleRange.min} and ${question.scaleRange.max}.`
    );
    return {
      normalizedAnswer: NO_ANSWER_PROVIDED,
      wasModified: true,
      validationWarning: `Rating ${numericValue} out of range [${question.scaleRange.min}-${question.scaleRange.max}]`
    };
  }

  // Normalize to string (remove unnecessary decimals like "4.0" → "4")
  const normalizedValue = Number.isInteger(numericValue)
    ? numericValue.toString()
    : numericValue.toFixed(1);

  // Check if answer was modified (whitespace trimming or decimal normalization)
  const wasModified = normalizedValue !== answer;

  if (wasModified) {
    logger.debug(`Normalized rating: "${answer}" → "${normalizedValue}" for question ${question.id}`);
  }

  return {
    normalizedAnswer: normalizedValue,
    wasModified
  };
}

/**
 * Normalize answer for free text questions
 */
function normalizeFreeText(answer: string): NormalizationResult {
  const trimmedAnswer = answer.trim();

  // Free text questions shouldn't have "No answer provided" normalized
  // Just trim whitespace
  return {
    normalizedAnswer: trimmedAnswer,
    wasModified: trimmedAnswer !== answer
  };
}

/**
 * Main normalization function
 * Validates and normalizes an answer based on question type
 */
export function normalizeAnswer(
  answer: string,
  question: Question
): NormalizationResult {
  // Handle empty/undefined answers
  if (!answer || answer.trim() === '') {
    return {
      normalizedAnswer: NO_ANSWER_PROVIDED,
      wasModified: true,
      validationWarning: 'Empty answer'
    };
  }

  // Route to appropriate normalizer based on question type
  switch (question.answerFormat) {
    case 'multiple_choice':
      return normalizeMultipleChoice(answer, question);

    case 'rating_scale':
      return normalizeRatingScale(answer, question);

    case 'free_text':
      return normalizeFreeText(answer);

    default:
      logger.warn(`Unknown answer format: ${question.answerFormat} for question ${question.id}`);
      return {
        normalizedAnswer: answer.trim(),
        wasModified: false,
        validationWarning: `Unknown answer format: ${question.answerFormat}`
      };
  }
}

/**
 * Batch normalize multiple answers
 * Used for processing analysis results
 */
export function normalizeAnswers(
  answers: Array<{ questionId: string; answer: string }>,
  questions: Question[]
): Array<{ questionId: string; answer: string; validationWarning?: string }> {
  const questionMap = new Map(questions.map(q => [q.id, q]));

  return answers.map(({ questionId, answer }) => {
    const question = questionMap.get(questionId);

    if (!question) {
      logger.warn(`Question ${questionId} not found in question list`);
      return {
        questionId,
        answer: answer.trim(),
        validationWarning: `Question ${questionId} not found`
      };
    }

    const result = normalizeAnswer(answer, question);

    return {
      questionId,
      answer: result.normalizedAnswer,
      ...(result.validationWarning && { validationWarning: result.validationWarning })
    };
  });
}
