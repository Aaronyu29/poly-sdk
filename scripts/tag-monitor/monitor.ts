/**
 * Polymarket Tag Monitor
 *
 * Monitors new markets created under specific tags and sends notifications
 * to FWAlert webhook and Telegram.
 *
 * Features:
 * - Configurable tags via .env file
 * - Startup time check: only alerts for events created AFTER program starts
 * - Deduplication: already-sent events won't be sent again
 * - Parallel notification to FWAlert and Telegram
 *
 * Usage:
 *   1. Copy .env.example to .env and configure
 *   2. Run: npx tsx scripts/tag-monitor/monitor.ts
 */

import { ProxyAgent } from 'undici';
import { loadConfig, validateConfig, MonitorConfig, TagConfig } from './config.js';
import { sendNotification, GammaEvent } from './notifier.js';
import { logger } from './logger.js';

// ========== State ==========

// Program startup time - events created before this won't trigger alerts
let startupTime: Date;

// Set of event IDs that have already been notified
const notifiedEventIds = new Set<string>();

// Latest event creation time per tag (for tracking)
const latestEventTimePerTag = new Map<string, Date>();

// ========== API Functions ==========

/**
 * Fetch events for a specific tag from Gamma API
 */
async function fetchEventsByTag(
  tagId: string,
  limit: number,
  proxyAgent?: ProxyAgent
): Promise<GammaEvent[]> {
  const url = `https://gamma-api.polymarket.com/events?limit=${limit}&active=true&closed=false&tag_id=${tagId}&order=createdAt&ascending=false`;

  const options: RequestInit = {
    method: 'GET',
    headers: {
      'Accept': 'application/json',
    },
  };

  if (proxyAgent) {
    (options as any).dispatcher = proxyAgent;
  }

  const response = await fetch(url, options);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${await response.text()}`);
  }

  return (await response.json()) as GammaEvent[];
}

/**
 * Fetch tag info by ID
 */
async function fetchTagInfo(
  tagId: string,
  proxyAgent?: ProxyAgent
): Promise<{ id: string; label: string; slug: string } | null> {
  try {
    const url = `https://gamma-api.polymarket.com/tags/${tagId}`;

    const options: RequestInit = {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
      },
    };

    if (proxyAgent) {
      (options as any).dispatcher = proxyAgent;
    }

    const response = await fetch(url, options);

    if (!response.ok) {
      return null;
    }

    return (await response.json()) as { id: string; label: string; slug: string };
  } catch {
    return null;
  }
}

// ========== Monitor Logic ==========

/**
 * Check a tag for new events
 */
async function checkTagForNewEvents(
  config: MonitorConfig,
  tag: TagConfig,
  proxyAgent?: ProxyAgent
): Promise<number> {
  let newEventsCount = 0;

  try {
    const events = await fetchEventsByTag(tag.id, config.eventsLimit, proxyAgent);

    for (const event of events) {
      // Skip if already notified
      if (notifiedEventIds.has(event.id)) {
        continue;
      }

      const eventCreatedAt = new Date(event.createdAt);

      // Skip if event was created before program startup
      if (eventCreatedAt < startupTime) {
        // Mark as notified to avoid checking again
        notifiedEventIds.add(event.id);
        continue;
      }

      // This is a new event created after startup!
      logger.info(`🆕 New event detected: "${event.title}"`);
      logger.info(`   Tag: ${tag.name} (${tag.id})`);
      logger.info(`   Created: ${eventCreatedAt.toLocaleString()}`);
      logger.info(`   Markets: ${event.markets?.length || 0}`);

      // Send notification
      const result = await sendNotification(config, event, tag.id, tag.name);

      if (result.fwalert || result.telegram) {
        notifiedEventIds.add(event.id);
        newEventsCount++;

        // Update latest event time for this tag
        const currentLatest = latestEventTimePerTag.get(tag.id);
        if (!currentLatest || eventCreatedAt > currentLatest) {
          latestEventTimePerTag.set(tag.id, eventCreatedAt);
        }
      }
    }
  } catch (error) {
    logger.error(`✗ Error checking tag ${tag.name} (${tag.id}): ${(error as Error).message}`);
  }

  return newEventsCount;
}

/**
 * Run one monitoring cycle (check all tags in parallel)
 */
async function runMonitoringCycle(
  config: MonitorConfig,
  proxyAgent?: ProxyAgent
): Promise<void> {
  const enabledTags = config.tags.filter((t) => t.enabled);

  if (enabledTags.length === 0) {
    logger.warn('⚠️  No enabled tags to monitor');
    return;
  }

  // Check all tags in parallel
  const results = await Promise.all(
    enabledTags.map((tag) => checkTagForNewEvents(config, tag, proxyAgent))
  );

  const totalNewEvents = results.reduce((sum, count) => sum + count, 0);

  if (totalNewEvents > 0) {
    logger.info(`📊 Cycle complete: ${totalNewEvents} new event(s) notified`);
  }
}

/**
 * Initialize tag names from API if not provided
 */
async function initializeTagNames(
  config: MonitorConfig,
  proxyAgent?: ProxyAgent
): Promise<void> {
  for (const tag of config.tags) {
    if (tag.name.startsWith('Tag-')) {
      // Try to fetch actual tag name
      const tagInfo = await fetchTagInfo(tag.id, proxyAgent);
      if (tagInfo) {
        tag.name = tagInfo.label;
        logger.info(`   ✓ Tag ${tag.id}: ${tag.name}`);
      } else {
        logger.warn(`   ⚠️  Tag ${tag.id}: Could not fetch name, using default`);
      }
    } else {
      logger.info(`   ✓ Tag ${tag.id}: ${tag.name}`);
    }
  }
}

/**
 * Main monitor loop
 */
async function main(): Promise<void> {
  // Initialize logger
  logger.init();

  logger.info('═'.repeat(60));
  logger.info('  🔍 Polymarket Tag Monitor');
  logger.info('═'.repeat(60));

  // Load and validate config
  const config = loadConfig();
  const errors = validateConfig(config);

  if (errors.length > 0) {
    logger.error('❌ Configuration errors:');
    for (const error of errors) {
      logger.error(`   - ${error}`);
    }
    logger.error('Please check your .env file.');
    process.exit(1);
  }

  // Setup proxy if configured
  let proxyAgent: ProxyAgent | undefined;
  if (config.proxyUrl) {
    proxyAgent = new ProxyAgent(config.proxyUrl);
    logger.info(`✓ Proxy configured: ${config.proxyUrl}`);
  }

  // Record startup time
  startupTime = new Date();
  logger.info(`✓ Startup time: ${startupTime.toLocaleString()}`);
  logger.info('  (Only events created after this time will trigger alerts)');

  // Initialize tag names
  logger.info('📋 Monitoring tags:');
  await initializeTagNames(config, proxyAgent);

  // Show notification channels
  logger.info('📢 Notification channels:');
  if (config.fwalertUrl) {
    logger.info(`   ✓ FWAlert: ${config.fwalertUrl.slice(0, 50)}...`);
  } else {
    logger.warn('   ⚠️  FWAlert: Not configured');
  }
  if (config.tgBotToken && config.tgChatId) {
    logger.info(`   ✓ Telegram: Chat ${config.tgChatId}`);
  } else {
    logger.warn('   ⚠️  Telegram: Not configured');
  }

  logger.info(`⏱️  Poll interval: ${config.pollInterval} seconds`);
  logger.info('═'.repeat(60));
  logger.info('🚀 Starting monitor loop...');

  // Initial check
  await runMonitoringCycle(config, proxyAgent);

  // Continuous monitoring loop
  const intervalMs = config.pollInterval * 1000;

  setInterval(async () => {
    const now = new Date();
    logger.info(`[${now.toLocaleTimeString()}] Checking for new events...`);
    await runMonitoringCycle(config, proxyAgent);
  }, intervalMs);

  // Keep process running
  process.on('SIGINT', () => {
    logger.info('👋 Shutting down monitor...');
    logger.info(`   Total events notified: ${notifiedEventIds.size}`);
    process.exit(0);
  });
}

// Run
main().catch((error) => {
  logger.error(`Fatal error: ${error}`);
  process.exit(1);
});
