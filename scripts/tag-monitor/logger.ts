/**
 * Polymarket Tag Monitor - Logger
 *
 * Simple file logger with daily rotation, keeps last 3 days
 */

import { existsSync, mkdirSync, appendFileSync, readdirSync, unlinkSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// Get current directory (ESM compatible)
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Logs directory
const LOGS_DIR = resolve(__dirname, 'logs');

// Keep logs for last N days
const KEEP_DAYS = 3;

/**
 * Get current date string for log filename (YYYY-MM-DD)
 */
function getDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Get current timestamp for log entries
 */
function getTimestamp(): string {
  return new Date().toISOString();
}

/**
 * Ensure logs directory exists
 */
function ensureLogsDir(): void {
  if (!existsSync(LOGS_DIR)) {
    mkdirSync(LOGS_DIR, { recursive: true });
  }
}

/**
 * Get log file path for current day
 */
function getLogFilePath(): string {
  return resolve(LOGS_DIR, `monitor-${getDateString()}.log`);
}

/**
 * Clean up old log files (keep last N days)
 */
function cleanOldLogs(): void {
  try {
    if (!existsSync(LOGS_DIR)) return;

    const files = readdirSync(LOGS_DIR)
      .filter((f) => f.startsWith('monitor-') && f.endsWith('.log'))
      .sort()
      .reverse();

    // Remove files beyond KEEP_DAYS
    const filesToDelete = files.slice(KEEP_DAYS);
    for (const file of filesToDelete) {
      const filePath = resolve(LOGS_DIR, file);
      unlinkSync(filePath);
      console.log(`🗑️  Deleted old log: ${file}`);
    }
  } catch (error) {
    console.error(`Failed to clean old logs: ${(error as Error).message}`);
  }
}

/**
 * Write log entry to file
 */
function writeToFile(level: string, message: string): void {
  try {
    ensureLogsDir();
    const logPath = getLogFilePath();
    const entry = `[${getTimestamp()}] [${level}] ${message}\n`;
    appendFileSync(logPath, entry, 'utf-8');
  } catch (error) {
    console.error(`Failed to write log: ${(error as Error).message}`);
  }
}

/**
 * Logger class with console + file output
 */
class Logger {
  private initialized = false;

  /**
   * Initialize logger (clean old logs)
   */
  init(): void {
    if (this.initialized) return;
    ensureLogsDir();
    cleanOldLogs();
    this.initialized = true;
    this.info(`Logger initialized, logs dir: ${LOGS_DIR}`);
  }

  /**
   * Log info message
   */
  info(message: string): void {
    console.log(message);
    writeToFile('INFO', message);
  }

  /**
   * Log error message
   */
  error(message: string): void {
    console.error(message);
    writeToFile('ERROR', message);
  }

  /**
   * Log warning message
   */
  warn(message: string): void {
    console.warn(message);
    writeToFile('WARN', message);
  }

  /**
   * Log debug message (file only, no console)
   */
  debug(message: string): void {
    writeToFile('DEBUG', message);
  }

  /**
   * Log JSON data (for FWAlert payloads)
   */
  json(label: string, data: unknown): void {
    const jsonStr = JSON.stringify(data, null, 2);
    console.log(`\n${label}`);
    console.log(jsonStr);
    writeToFile('JSON', `${label}\n${jsonStr}`);
  }
}

// Export singleton instance
export const logger = new Logger();
