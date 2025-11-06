/**
 * Answer Normalizer Tests
 */

import { normalizeAnswer, normalizeAnswers, NO_ANSWER_PROVIDED } from '../../../src/utils/answerNormalizer';
import { Question } from '../../../src/models/Question';

describe('answerNormalizer', () => {
  describe('Multiple Choice Questions', () => {
    const multipleChoiceQuestion: Question = {
      id: 'q1',
      text: 'Did the SDR build rapport?',
      answerFormat: 'multiple_choice',
      options: ['Yes', 'No', 'Partially'],
      includeInReport: true,
    };

    test('normalizes exact case match', () => {
      const result = normalizeAnswer('Yes', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe('Yes');
      expect(result.wasModified).toBe(false);
    });

    test('normalizes lowercase to proper case', () => {
      const result = normalizeAnswer('yes', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe('Yes');
      expect(result.wasModified).toBe(true);
    });

    test('normalizes uppercase to proper case', () => {
      const result = normalizeAnswer('YES', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe('Yes');
      expect(result.wasModified).toBe(true);
    });

    test('normalizes mixed case to proper case', () => {
      const result = normalizeAnswer('yEs', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe('Yes');
      expect(result.wasModified).toBe(true);
    });

    test('trims whitespace', () => {
      const result = normalizeAnswer('  Yes  ', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe('Yes');
      expect(result.wasModified).toBe(true);
    });

    test('normalizes case and trims whitespace', () => {
      const result = normalizeAnswer('  no  ', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe('No');
      expect(result.wasModified).toBe(true);
    });

    test('auto-corrects typos (1 character distance)', () => {
      const result = normalizeAnswer('Yse', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe('Yes');
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('Auto-corrected');
    });

    test('auto-corrects typos (2 character distance)', () => {
      const result = normalizeAnswer('Yess', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe('Yes');
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('Auto-corrected');
    });

    test('marks invalid answer as "No answer provided"', () => {
      const result = normalizeAnswer('InvalidAnswer', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('Invalid answer');
    });

    test('preserves "No answer provided"', () => {
      const result = normalizeAnswer(NO_ANSWER_PROVIDED, multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(false);
    });

    test('handles empty string', () => {
      const result = normalizeAnswer('', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('Empty answer');
    });

    test('handles whitespace-only string', () => {
      const result = normalizeAnswer('   ', multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('Empty answer');
    });
  });

  describe('Rating Scale Questions', () => {
    const ratingScaleQuestion: Question = {
      id: 'q2',
      text: 'Rate the SDR (1-5)',
      answerFormat: 'rating_scale',
      scaleRange: { min: 1, max: 5 },
      includeInReport: true,
    };

    test('normalizes valid integer rating', () => {
      const result = normalizeAnswer('4', ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe('4');
      expect(result.wasModified).toBe(false);
    });

    test('normalizes valid float to integer', () => {
      const result = normalizeAnswer('4.0', ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe('4');
      expect(result.wasModified).toBe(true);
    });

    test('preserves decimal ratings', () => {
      const result = normalizeAnswer('4.5', ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe('4.5');
      expect(result.wasModified).toBe(false);
    });

    test('trims whitespace from rating', () => {
      const result = normalizeAnswer('  4  ', ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe('4');
      expect(result.wasModified).toBe(true);
    });

    test('rejects rating below minimum', () => {
      const result = normalizeAnswer('0', ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('out of range');
    });

    test('rejects rating above maximum', () => {
      const result = normalizeAnswer('6', ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('out of range');
    });

    test('rejects non-numeric rating', () => {
      const result = normalizeAnswer('four', ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('not a number');
    });

    test('rejects invalid format like "4 out of 5"', () => {
      const result = normalizeAnswer('4 out of 5', ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('not a number');
    });

    test('rejects rating with text like "Rating: 4"', () => {
      const result = normalizeAnswer('Rating: 4', ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('not a number');
    });

    test('preserves "No answer provided"', () => {
      const result = normalizeAnswer(NO_ANSWER_PROVIDED, ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(false);
    });

    test('handles empty string', () => {
      const result = normalizeAnswer('', ratingScaleQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
      expect(result.validationWarning).toContain('Empty answer');
    });
  });

  describe('Free Text Questions', () => {
    const freeTextQuestion: Question = {
      id: 'q3',
      text: 'What was discussed?',
      answerFormat: 'free_text',
      includeInReport: false,
    };

    test('preserves free text answer', () => {
      const text = 'They discussed pricing and features.';
      const result = normalizeAnswer(text, freeTextQuestion);
      expect(result.normalizedAnswer).toBe(text);
      expect(result.wasModified).toBe(false);
    });

    test('trims whitespace from free text', () => {
      const result = normalizeAnswer('  Some text  ', freeTextQuestion);
      expect(result.normalizedAnswer).toBe('Some text');
      expect(result.wasModified).toBe(true);
    });

    test('handles empty string', () => {
      const result = normalizeAnswer('', freeTextQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
    });

    test('preserves multi-line text', () => {
      const text = 'Line 1\nLine 2\nLine 3';
      const result = normalizeAnswer(text, freeTextQuestion);
      expect(result.normalizedAnswer).toBe(text);
      expect(result.wasModified).toBe(false);
    });
  });

  describe('Batch Normalization', () => {
    const questions: Question[] = [
      {
        id: 'q1',
        text: 'Did the SDR build rapport?',
        answerFormat: 'multiple_choice',
        options: ['Yes', 'No'],
        includeInReport: true,
      },
      {
        id: 'q2',
        text: 'Rate the SDR (1-5)',
        answerFormat: 'rating_scale',
        scaleRange: { min: 1, max: 5 },
        includeInReport: true,
      },
    ];

    test('normalizes multiple answers', () => {
      const answers = [
        { questionId: 'q1', answer: 'yes' },
        { questionId: 'q2', answer: '4.0' },
      ];

      const result = normalizeAnswers(answers, questions);

      expect(result).toHaveLength(2);
      expect(result[0].answer).toBe('Yes');
      expect(result[1].answer).toBe('4');
    });

    test('includes validation warnings', () => {
      const answers = [
        { questionId: 'q1', answer: 'Maybe' }, // Invalid
        { questionId: 'q2', answer: '4' },     // Valid
      ];

      const result = normalizeAnswers(answers, questions);

      expect(result).toHaveLength(2);
      expect(result[0].answer).toBe(NO_ANSWER_PROVIDED);
      expect(result[0].validationWarning).toBeDefined();
      expect(result[1].answer).toBe('4');
      expect(result[1].validationWarning).toBeUndefined();
    });

    test('handles missing question', () => {
      const answers = [
        { questionId: 'q999', answer: 'Some answer' }, // Question doesn't exist
      ];

      const result = normalizeAnswers(answers, questions);

      expect(result).toHaveLength(1);
      expect(result[0].validationWarning).toContain('not found');
    });
  });

  describe('Edge Cases', () => {
    const multipleChoiceQuestion: Question = {
      id: 'q1',
      text: 'Test question',
      answerFormat: 'multiple_choice',
      options: ['Yes', 'No'],
      includeInReport: true,
    };

    test('handles undefined answer', () => {
      // @ts-expect-error Testing undefined input
      const result = normalizeAnswer(undefined, multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
    });

    test('handles null answer', () => {
      // @ts-expect-error Testing null input
      const result = normalizeAnswer(null, multipleChoiceQuestion);
      expect(result.normalizedAnswer).toBe(NO_ANSWER_PROVIDED);
      expect(result.wasModified).toBe(true);
    });

    test('handles question without options for multiple_choice', () => {
      const questionWithoutOptions: Question = {
        id: 'q1',
        text: 'Test',
        answerFormat: 'multiple_choice',
        includeInReport: true,
      };

      const result = normalizeAnswer('Yes', questionWithoutOptions);
      expect(result.normalizedAnswer).toBe('Yes');
      expect(result.validationWarning).toContain('no options defined');
    });

    test('handles question without scaleRange for rating_scale', () => {
      const questionWithoutRange: Question = {
        id: 'q2',
        text: 'Rate',
        answerFormat: 'rating_scale',
        includeInReport: true,
      };

      const result = normalizeAnswer('4', questionWithoutRange);
      expect(result.normalizedAnswer).toBe('4');
      expect(result.validationWarning).toContain('no scale range defined');
    });
  });
});
