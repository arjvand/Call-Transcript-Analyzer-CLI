/**
 * SummaryReport model - Aggregated view of analysis results for reporting
 */

import { FilterCriteria } from './FilterCriteria';

export interface AnswerCount {
  answer: string;
  count: number;
  percentage: number;
}

export interface QuestionSummary {
  questionId: string;
  questionText: string;
  answerDistribution: AnswerCount[];
}

export interface SummaryReport {
  totalCalls: number;
  filterCriteria?: FilterCriteria;
  questionSummaries: QuestionSummary[];
  generatedAt: Date;
}

/**
 * Validate SummaryReport
 */
export function validateSummaryReport(report: SummaryReport): boolean {
  if (report.totalCalls < 0) {
    return false;
  }

  if (!report.questionSummaries || report.questionSummaries.length === 0) {
    return false;
  }

  if (!report.generatedAt || !(report.generatedAt instanceof Date)) {
    return false;
  }

  // Validate that percentages sum to ~100% for each question
  for (const qs of report.questionSummaries) {
    const totalPercentage = qs.answerDistribution.reduce((sum, ac) => sum + ac.percentage, 0);
    // Allow small rounding errors (99.9 - 100.1)
    if (Math.abs(totalPercentage - 100) > 0.2 && report.totalCalls > 0) {
      return false;
    }
  }

  return true;
}
