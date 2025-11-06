/**
 * ConfigService - Loads configuration from environment variables and config files
 */

import * as dotenv from 'dotenv';
import { cosmiconfig } from 'cosmiconfig';
import { Question, validateQuestion } from '../models/Question';
import * as fs from 'fs-extra';
import * as path from 'path';

// Load environment variables from .env file
dotenv.config();

export interface Config {
  closeApiKey: string;
  openaiApiKey: string;
  openaiModel: string;
  logLevel: string;
  outputDir: string;
  questions?: Question[];
}

export class ConfigService {
  private static instance: ConfigService;
  private config: Config;

  private constructor() {
    this.config = this.loadConfig();
  }

  public static getInstance(): ConfigService {
    if (!ConfigService.instance) {
      ConfigService.instance = new ConfigService();
    }
    return ConfigService.instance;
  }

  private loadConfig(): Config {
    const config: Config = {
      closeApiKey: process.env.CLOSE_API_KEY || '',
      openaiApiKey: process.env.OPENAI_API_KEY || '',
      openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      logLevel: process.env.LOG_LEVEL || 'info',
      outputDir: process.env.OUTPUT_DIR || './analysis-results',
    };

    return config;
  }

  public getConfig(): Config {
    return this.config;
  }

  public async loadQuestions(questionsPath?: string): Promise<Question[]> {
    if (questionsPath) {
      // Load from specified path
      return this.loadQuestionsFromFile(questionsPath);
    }

    // Search for config file using cosmiconfig
    const explorer = cosmiconfig('call-analyzer');
    const result = await explorer.search();

    if (result && result.config && result.config.questions) {
      if (typeof result.config.questions === 'string') {
        return this.loadQuestionsFromFile(result.config.questions);
      }
      return result.config.questions as Question[];
    }

    // Try default locations
    const defaultPaths = [
      './questions.json',
      './config/questions.json',
      path.join(process.env.HOME || '', '.call-analyzer/questions.json'),
    ];

    for (const filePath of defaultPaths) {
      if (await fs.pathExists(filePath)) {
        return this.loadQuestionsFromFile(filePath);
      }
    }

    throw new Error('No questions configuration found. Please provide a questions file.');
  }

  private async loadQuestionsFromFile(filePath: string): Promise<Question[]> {
    if (!(await fs.pathExists(filePath))) {
      throw new Error(`Questions file not found: ${filePath}`);
    }

    const content = await fs.readFile(filePath, 'utf-8');
    const questions = JSON.parse(content) as Question[];

    // Validate each question
    for (const question of questions) {
      if (!validateQuestion(question)) {
        throw new Error(`Invalid question format: ${question.id}`);
      }
    }

    return questions;
  }

  public validateCredentials(): void {
    if (!this.config.closeApiKey) {
      throw new Error('CLOSE_API_KEY environment variable is required');
    }

    if (!this.config.openaiApiKey) {
      throw new Error('OPENAI_API_KEY environment variable is required');
    }
  }
}
