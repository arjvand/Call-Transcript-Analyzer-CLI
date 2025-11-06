/**
 * Progress indicator utility - Ora wrapper with TTY detection
 */

import ora, { Ora } from 'ora';

export class ProgressIndicator {
  private spinner: Ora | null = null;
  private isTTY: boolean;

  constructor() {
    this.isTTY = process.stdout.isTTY || false;
  }

  /**
   * Start a spinner with a message
   */
  public start(message: string): void {
    if (this.isTTY) {
      this.spinner = ora(message).start();
    } else {
      console.log(message);
    }
  }

  /**
   * Update spinner text
   */
  public update(message: string): void {
    if (this.spinner && this.isTTY) {
      this.spinner.text = message;
    } else if (!this.isTTY) {
      console.log(message);
    }
  }

  /**
   * Stop spinner with success message
   */
  public succeed(message?: string): void {
    if (this.spinner && this.isTTY) {
      this.spinner.succeed(message);
      this.spinner = null;
    } else if (!this.isTTY && message) {
      console.log(`✓ ${message}`);
    }
  }

  /**
   * Stop spinner with failure message
   */
  public fail(message?: string): void {
    if (this.spinner && this.isTTY) {
      this.spinner.fail(message);
      this.spinner = null;
    } else if (!this.isTTY && message) {
      console.error(`✗ ${message}`);
    }
  }

  /**
   * Stop spinner with warning message
   */
  public warn(message?: string): void {
    if (this.spinner && this.isTTY) {
      this.spinner.warn(message);
      this.spinner = null;
    } else if (!this.isTTY && message) {
      console.warn(`⚠ ${message}`);
    }
  }

  /**
   * Stop spinner
   */
  public stop(): void {
    if (this.spinner && this.isTTY) {
      this.spinner.stop();
      this.spinner = null;
    }
  }
}
