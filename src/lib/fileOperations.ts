/**
 * File operations utility - fs-extra wrappers for common operations
 */

import * as fs from 'fs-extra';
import * as path from 'path';
import { logger } from '../cli/utils/logger';

/**
 * Ensure directory exists, create if it doesn't
 */
export async function ensureDirectory(dirPath: string): Promise<void> {
  try {
    await fs.ensureDir(dirPath);
    logger.debug(`Directory ensured: ${dirPath}`);
  } catch (error) {
    logger.error(`Failed to create directory: ${dirPath}`, { error });
    throw error;
  }
}

/**
 * Write JSON data to file
 */
export async function writeJSON(
  filePath: string,
  data: unknown,
  overwrite: boolean = false
): Promise<void> {
  try {
    // Check if file exists and overwrite is false
    if (!overwrite && (await fs.pathExists(filePath))) {
      logger.debug(`File already exists, skipping: ${filePath}`);
      return;
    }

    // Ensure parent directory exists
    await ensureDirectory(path.dirname(filePath));

    // Write JSON with pretty formatting
    await fs.writeJSON(filePath, data, { spaces: 2 });
    logger.debug(`JSON file written: ${filePath}`);
  } catch (error) {
    logger.error(`Failed to write JSON file: ${filePath}`, { error });
    throw error;
  }
}

/**
 * Read JSON data from file
 */
export async function readJSON<T>(filePath: string): Promise<T> {
  try {
    const data = await fs.readJSON(filePath);
    logger.debug(`JSON file read: ${filePath}`);
    return data as T;
  } catch (error) {
    logger.error(`Failed to read JSON file: ${filePath}`, { error });
    throw error;
  }
}

/**
 * Read all JSON files from a directory
 */
export async function readAllJSON<T>(dirPath: string): Promise<T[]> {
  try {
    const files = await fs.readdir(dirPath);
    const jsonFiles = files.filter((f) => f.endsWith('.json'));

    const results: T[] = [];
    for (const file of jsonFiles) {
      const filePath = path.join(dirPath, file);
      const data = await readJSON<T>(filePath);
      results.push(data);
    }

    logger.debug(`Read ${results.length} JSON files from ${dirPath}`);
    return results;
  } catch (error) {
    logger.error(`Failed to read JSON files from directory: ${dirPath}`, { error });
    throw error;
  }
}

/**
 * Check if file exists
 */
export async function fileExists(filePath: string): Promise<boolean> {
  return fs.pathExists(filePath);
}

/**
 * Delete file if exists
 */
export async function deleteFile(filePath: string): Promise<void> {
  try {
    if (await fs.pathExists(filePath)) {
      await fs.remove(filePath);
      logger.debug(`File deleted: ${filePath}`);
    }
  } catch (error) {
    logger.error(`Failed to delete file: ${filePath}`, { error });
    throw error;
  }
}
