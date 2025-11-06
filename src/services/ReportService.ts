/**
 * ReportService - Generate summary reports from analysis results
 */

import { AnalysisResult } from '../models/AnalysisResult';
import { Question } from '../models/Question';
import { FilterCriteria } from '../models/FilterCriteria';
import {
  SummaryReport,
  QuestionSummary,
  AnswerCount,
} from '../models/SummaryReport';
import { readAllJSON, writeJSON } from '../lib/fileOperations';
import { logger } from '../cli/utils/logger';
import { Parser } from 'json2csv';
import * as fs from 'fs-extra';
import { NO_ANSWER_PROVIDED } from '../utils/answerNormalizer';

export class ReportService {
  /**
   * Load analysis results from directory, optionally filtered
   */
  public async loadAnalysisResults(
    inputDir: string,
    criteria?: FilterCriteria
  ): Promise<AnalysisResult[]> {
    logger.info('Loading analysis results', { inputDir });

    const results = await readAllJSON<AnalysisResult>(inputDir);

    if (!criteria) {
      return results;
    }

    // Apply filters if specified
    // Note: Filtering would require loading the original transcripts to check SDR/stage
    // For now, we'll return all results
    // In production, you might want to store metadata in AnalysisResult

    return results;
  }

  /**
   * Generate summary report from analysis results
   */
  public generateSummary(
    results: AnalysisResult[],
    questions: Question[],
    criteria?: FilterCriteria
  ): SummaryReport {
    logger.info('Generating summary report', { results: results.length });

    // Filter questions to only those that should be included in reports
    const reportableQuestions = questions.filter((q) => q.includeInReport);

    const questionSummaries: QuestionSummary[] = [];

    for (const question of reportableQuestions) {
      const answerCounts = this.calculateAnswerDistribution(results, question);
      const percentages = this.calculatePercentages(answerCounts, results.length);

      questionSummaries.push({
        questionId: question.id,
        questionText: question.text,
        answerDistribution: percentages,
      });
    }

    return {
      totalCalls: results.length,
      filterCriteria: criteria,
      questionSummaries,
      generatedAt: new Date(),
    };
  }

  /**
   * Calculate answer distribution for a question
   */
  private calculateAnswerDistribution(
    results: AnalysisResult[],
    question: Question
  ): Map<string, number> {
    const counts = new Map<string, number>();

    for (const result of results) {
      const answer = result.answers.find((a) => a.questionId === question.id);
      if (answer) {
        const answerText = answer.answer.trim();
        counts.set(answerText, (counts.get(answerText) || 0) + 1);
      }
    }

    return counts;
  }

  /**
   * Calculate percentages from counts
   */
  private calculatePercentages(
    counts: Map<string, number>,
    total: number
  ): AnswerCount[] {
    const answerCounts: AnswerCount[] = [];

    for (const [answer, count] of counts.entries()) {
      const percentage = total > 0 ? (count / total) * 100 : 0;
      answerCounts.push({
        answer,
        count,
        percentage: Math.round(percentage * 10) / 10, // Round to 1 decimal place
      });
    }

    // Sort by count descending, but always put "No answer provided" at the end
    answerCounts.sort((a, b) => {
      // Always sort "No answer provided" to the end
      if (a.answer === NO_ANSWER_PROVIDED && b.answer !== NO_ANSWER_PROVIDED) {
        return 1;
      }
      if (b.answer === NO_ANSWER_PROVIDED && a.answer !== NO_ANSWER_PROVIDED) {
        return -1;
      }
      // For all other answers, sort by count descending
      return b.count - a.count;
    });

    return answerCounts;
  }

  /**
   * Format report as human-readable console output
   */
  public formatReport(report: SummaryReport): string {
    const lines: string[] = [];

    lines.push('━'.repeat(60));
    lines.push(' CALL ANALYSIS REPORT');
    lines.push('━'.repeat(60));
    lines.push('');
    lines.push(`Total Calls Analyzed: ${report.totalCalls}`);

    if (report.filterCriteria) {
      if (report.filterCriteria.startDate || report.filterCriteria.endDate) {
        const start = report.filterCriteria.startDate?.toISOString().split('T')[0] || '';
        const end = report.filterCriteria.endDate?.toISOString().split('T')[0] || '';
        lines.push(`Date Range: ${start} to ${end}`);
      }
      if (report.filterCriteria.sdrNames) {
        lines.push(`SDRs: ${report.filterCriteria.sdrNames.join(', ')}`);
      }
      if (report.filterCriteria.dealStages) {
        lines.push(`Deal Stages: ${report.filterCriteria.dealStages.join(', ')}`);
      }
    }

    lines.push('');

    for (const qs of report.questionSummaries) {
      lines.push('─'.repeat(60));
      lines.push(qs.questionText);
      lines.push('─'.repeat(60));

      for (const ac of qs.answerDistribution) {
        const bar = this.createProgressBar(ac.percentage);
        // Display "Unanswered" instead of "No answer provided" for better readability
        const displayLabel = ac.answer === NO_ANSWER_PROVIDED ? 'Unanswered' : ac.answer;
        const label = displayLabel.padEnd(12);
        const pct = `${ac.percentage.toFixed(1)}%`.padStart(6);
        const count = `(${ac.count} calls)`.padStart(12);
        lines.push(`${label} ${pct}  ${bar}  ${count}`);
      }

      lines.push('');
    }

    lines.push('━'.repeat(60));
    lines.push('');
    lines.push(`✓ Report generated successfully`);

    return lines.join('\n');
  }

  /**
   * Create ASCII progress bar
   */
  private createProgressBar(percentage: number, width: number = 20): string {
    const filled = Math.round((percentage / 100) * width);
    const empty = width - filled;
    return '█'.repeat(filled) + '░'.repeat(empty);
  }

  /**
   * Export report as JSON
   */
  public async exportJSON(report: SummaryReport, outputPath: string): Promise<void> {
    logger.info('Exporting report as JSON', { outputPath });
    await writeJSON(outputPath, report, true);
    logger.info('JSON report exported successfully');
  }

  /**
   * Export report as CSV
   */
  public async exportCSV(report: SummaryReport, outputPath: string): Promise<void> {
    logger.info('Exporting report as CSV', { outputPath });

    // Flatten data for CSV format
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows: any[] = [];

    for (const qs of report.questionSummaries) {
      for (const ac of qs.answerDistribution) {
        rows.push({
          question_id: qs.questionId,
          question_text: qs.questionText,
          answer: ac.answer,
          count: ac.count,
          percentage: ac.percentage,
          total_calls: report.totalCalls,
        });
      }
    }

    const parser = new Parser({
      fields: ['question_id', 'question_text', 'answer', 'count', 'percentage', 'total_calls'],
    });

    const csv = parser.parse(rows);

    await fs.writeFile(outputPath, csv);

    logger.info('CSV report exported successfully');
  }
}
