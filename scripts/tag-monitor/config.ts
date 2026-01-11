/**
 * Polymarket Tag Monitor - Configuration
 *
 * Monitor new markets created under specific tags
 */

import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

// Get current directory (ESM compatible)
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Simple .env file parser
 */
function loadEnvFile(envPath: string): Record<string, string> {
  const env: Record<string, string> = {};

  if (!existsSync(envPath)) {
    console.warn(`⚠️  .env file not found at ${envPath}`);
    return env;
  }

  const content = readFileSync(envPath, 'utf-8');
  const lines = content.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();

    // Skip empty lines and comments
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    // Parse KEY=VALUE
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex > 0) {
      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();

      // Remove quotes if present
      if ((value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }

      env[key] = value;
    }
  }

  return env;
}

// Load .env from the script directory
const envPath = resolve(__dirname, '.env');
const envVars = loadEnvFile(envPath);

// Merge with process.env (process.env takes precedence)
for (const [key, value] of Object.entries(envVars)) {
  if (!process.env[key]) {
    process.env[key] = value;
  }
}

export interface TagConfig {
  id: string;
  name: string;
  enabled: boolean;
}

export interface MonitorConfig {
  // Proxy
  proxyUrl: string;

  // FWAlert
  fwalertUrl: string;

  // Telegram
  tgBotToken: string;
  tgChatId: string;

  // Monitoring
  pollInterval: number; // seconds
  eventsLimit: number;
  tags: TagConfig[];
}

/**
 * Parse tag IDs from environment variable
 * Format: "102368,21" or "102368:Pre-Market,21:Crypto"
 */
function parseTagIds(tagIdsStr: string): TagConfig[] {
  if (!tagIdsStr) return [];

  return tagIdsStr.split(',').map((item) => {
    const trimmed = item.trim();
    if (trimmed.includes(':')) {
      const [id, name] = trimmed.split(':');
      return { id: id.trim(), name: name.trim(), enabled: true };
    }
    return { id: trimmed, name: `Tag-${trimmed}`, enabled: true };
  });
}

/**
 * Load configuration from environment variables
 */
export function loadConfig(): MonitorConfig {
  const tagIds = process.env.MONITOR_TAG_IDS || '102368';

  return {
    // Proxy
    proxyUrl: process.env.PROXY_URL || 'http://127.0.0.1:7897',

    // FWAlert
    fwalertUrl: process.env.FWALERT_URL || '',

    // Telegram
    tgBotToken: process.env.TG_BOT_TOKEN || '',
    tgChatId: process.env.TG_CHAT_ID || '',

    // Monitoring
    pollInterval: parseInt(process.env.POLL_INTERVAL || '60', 10),
    eventsLimit: parseInt(process.env.EVENTS_LIMIT || '10', 10),
    tags: parseTagIds(tagIds),
  };
}

/**
 * Validate configuration
 */
export function validateConfig(config: MonitorConfig): string[] {
  const errors: string[] = [];

  if (!config.fwalertUrl && !config.tgBotToken) {
    errors.push('At least one notification channel (FWALERT_URL or TG_BOT_TOKEN) must be configured');
  }

  if (config.tgBotToken && !config.tgChatId) {
    errors.push('TG_CHAT_ID is required when TG_BOT_TOKEN is set');
  }

  if (config.tags.length === 0) {
    errors.push('At least one tag ID must be configured in MONITOR_TAG_IDS');
  }

  if (config.pollInterval < 10) {
    errors.push('POLL_INTERVAL must be at least 10 seconds');
  }

  return errors;
}

// Export default config
export const CONFIG = loadConfig();
