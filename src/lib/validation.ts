/**
 * Validation utility - Joi schemas for data validation
 */

import Joi from 'joi';
import { Question } from '../models/Question';
import { FilterCriteria } from '../models/FilterCriteria';

/**
 * Joi schema for Question
 */
export const questionSchema = Joi.object({
  id: Joi.string().required(),
  text: Joi.string().max(500).required(),
  answerFormat: Joi.string()
    .valid('multiple_choice', 'rating_scale', 'free_text')
    .required(),
  options: Joi.array()
    .items(Joi.string())
    .min(2)
    .max(10)
    .when('answerFormat', {
      is: 'multiple_choice',
      then: Joi.required(),
      otherwise: Joi.forbidden(),
    }),
  scaleRange: Joi.object({
    min: Joi.number().required(),
    max: Joi.number().greater(Joi.ref('min')).required(),
  }).when('answerFormat', {
    is: 'rating_scale',
    then: Joi.required(),
    otherwise: Joi.forbidden(),
  }),
  includeInReport: Joi.boolean().required(),
}).custom((value, helpers) => {
  // Free text questions cannot be included in reports
  if (value.answerFormat === 'free_text' && value.includeInReport) {
    return helpers.error('any.invalid', {
      message: 'Free text questions cannot have includeInReport: true',
    });
  }
  return value;
});

/**
 * Validate Question object
 */
export function validateQuestionData(question: Question): void {
  const { error } = questionSchema.validate(question, { abortEarly: false });
  if (error) {
    throw new Error(`Invalid question format: ${error.message}`);
  }
}

/**
 * Joi schema for FilterCriteria
 */
export const filterCriteriaSchema = Joi.object({
  startDate: Joi.date().optional(),
  endDate: Joi.date().min(Joi.ref('startDate')).optional(),
  sdrNames: Joi.array().items(Joi.string()).optional(),
  dealStages: Joi.array()
    .items(
      Joi.string().valid('Discovery', 'Demo', 'Negotiation', 'Closed Won', 'Closed Lost')
    )
    .optional(),
  callIds: Joi.array().items(Joi.string()).optional(),
});

/**
 * Validate FilterCriteria object
 */
export function validateFilterCriteriaData(criteria: FilterCriteria): void {
  const { error } = filterCriteriaSchema.validate(criteria, { abortEarly: false });
  if (error) {
    throw new Error(`Invalid filter criteria: ${error.message}`);
  }
}

/**
 * Validate questions configuration file
 */
export function validateQuestionsConfig(questions: unknown[]): void {
  const schema = Joi.array().items(questionSchema).min(1);
  const { error } = schema.validate(questions, { abortEarly: false });
  if (error) {
    throw new Error(`Invalid questions configuration: ${error.message}`);
  }
}
