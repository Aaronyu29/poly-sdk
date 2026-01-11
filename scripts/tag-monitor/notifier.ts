/**
 * Polymarket Tag Monitor - Notifier
 *
 * Handles sending notifications to FWAlert webhook and Telegram
 */

import { ProxyAgent } from 'undici';
import { MonitorConfig } from './config.js';

export interface GammaEvent {
  id: string;
  title: string;
  slug: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  createdAt: string;
  updatedAt?: string;
  active?: boolean;
  closed?: boolean;
  volume?: number;
  liquidity?: number;
  category?: string;
  markets?: Array<{
    id: string;
    question: string;
    slug: string;
    conditionId: string;
    outcomePrices?: string | number[]; // Can be JSON string or array
    volume?: number;
  }>;
}

export interface NotificationPayload {
  type: 'new_market';
  tagId: string;
  tagName: string;
  event: GammaEvent;
  timestamp: string;
}

/**
 * Format event data for FWAlert webhook
 * Returns important fields only
 */
function formatForFWAlert(payload: NotificationPayload): Record<string, unknown> {
  const { event, tagId, tagName } = payload;

  // Extract first market info if available
  const firstMarket = event.markets?.[0];

  return {
    type: 'polymarket_new_event',
    tag: {
      id: tagId,
      name: tagName,
    },
    event: {
      id: event.id,
      title: event.title,
      slug: event.slug,
      description: event.description?.slice(0, 500), // Truncate long descriptions
      createdAt: event.createdAt,
      endDate: event.endDate,
      volume: event.volume || 0,
      liquidity: event.liquidity || 0,
      category: event.category,
      marketsCount: event.markets?.length || 0,
    },
    firstMarket: firstMarket
      ? {
          question: firstMarket.question,
          conditionId: firstMarket.conditionId,
          slug: firstMarket.slug,
        }
      : null,
    url: `https://polymarket.com/event/${event.slug}`,
    timestamp: payload.timestamp,
  };
}

/**
 * Format event data for Telegram message
 */
function formatForTelegram(payload: NotificationPayload): string {
  const { event, tagName } = payload;

  const lines: string[] = [
    `🆕 <b>New Polymarket Event</b>`,
    ``,
    `📌 <b>${escapeHtml(event.title)}</b>`,
    ``,
    `🏷️ Tag: ${escapeHtml(tagName)}`,
    `📅 Created: ${new Date(event.createdAt).toLocaleString()}`,
  ];

  if (event.endDate) {
    lines.push(`⏰ End Date: ${new Date(event.endDate).toLocaleString()}`);
  }

  if (event.volume) {
    lines.push(`💰 Volume: $${event.volume.toLocaleString()}`);
  }

  if (event.markets && event.markets.length > 0) {
    lines.push(`📊 Markets: ${event.markets.length}`);

    // Show first 3 markets
    const marketsToShow = event.markets.slice(0, 3);
    for (const market of marketsToShow) {
      // outcomePrices can be a JSON string or array, and values can be strings
      let prices: number[] = [];
      if (market.outcomePrices) {
        const rawPrices = typeof market.outcomePrices === 'string'
          ? JSON.parse(market.outcomePrices)
          : market.outcomePrices;
        prices = rawPrices.map((p: string | number) => Number(p));
      }
      const yesPrice = prices[0] ? `${(prices[0] * 100).toFixed(0)}%` : 'N/A';
      lines.push(`  • ${escapeHtml(market.question)} (YES: ${yesPrice})`);
    }

    if (event.markets.length > 3) {
      lines.push(`  ... and ${event.markets.length - 3} more`);
    }
  }

  lines.push(``);
  lines.push(`🔗 <a href="https://polymarket.com/event/${event.slug}">View on Polymarket</a>`);

  return lines.join('\n');
}

/**
 * Escape HTML special characters for Telegram
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Send notification to FWAlert webhook
 */
async function sendToFWAlert(
  config: MonitorConfig,
  payload: NotificationPayload
): Promise<boolean> {
  const data = formatForFWAlert(payload);

  // Always print the JSON payload for debugging
  console.log('\n📤 FWAlert JSON Payload:');
  console.log(JSON.stringify(data, null, 2));

  if (!config.fwalertUrl) {
    console.log('⚠️  FWAlert URL not configured, skipping send');
    return false;
  }

  try {
    const response = await fetch(config.fwalertUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    });

    if (response.ok) {
      console.log(`✓ FWAlert: Sent notification for "${payload.event.title}"`);
      return true;
    } else {
      console.error(`✗ FWAlert: HTTP ${response.status} - ${await response.text()}`);
      return false;
    }
  } catch (error) {
    console.error(`✗ FWAlert: ${(error as Error).message}`);
    return false;
  }
}

/**
 * Send notification to Telegram
 */
async function sendToTelegram(
  config: MonitorConfig,
  payload: NotificationPayload,
  proxyAgent?: ProxyAgent
): Promise<boolean> {
  if (!config.tgBotToken || !config.tgChatId) {
    return false;
  }

  try {
    const message = formatForTelegram(payload);
    const url = `https://api.telegram.org/bot${config.tgBotToken}/sendMessage`;

    const options: RequestInit = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: config.tgChatId,
        text: message,
        parse_mode: 'HTML',
        disable_web_page_preview: false,
      }),
    };

    // Add proxy if configured
    if (proxyAgent) {
      (options as any).dispatcher = proxyAgent;
    }

    const response = await fetch(url, options);

    const result = (await response.json()) as { ok: boolean; description?: string };

    if (result.ok) {
      console.log(`✓ Telegram: Sent notification for "${payload.event.title}"`);
      return true;
    } else {
      console.error(`✗ Telegram: ${result.description}`);
      return false;
    }
  } catch (error) {
    console.error(`✗ Telegram: ${(error as Error).message}`);
    return false;
  }
}

/**
 * Send notification to all configured channels (parallel)
 */
export async function sendNotification(
  config: MonitorConfig,
  event: GammaEvent,
  tagId: string,
  tagName: string
): Promise<{ fwalert: boolean; telegram: boolean }> {
  const payload: NotificationPayload = {
    type: 'new_market',
    tagId,
    tagName,
    event,
    timestamp: new Date().toISOString(),
  };

  // Create proxy agent if configured
  const proxyAgent = config.proxyUrl ? new ProxyAgent(config.proxyUrl) : undefined;

  // Send to both channels in parallel
  const [fwalertResult, telegramResult] = await Promise.all([
    sendToFWAlert(config, payload),
    sendToTelegram(config, payload, proxyAgent),
  ]);

  return {
    fwalert: fwalertResult,
    telegram: telegramResult,
  };
}

/**
 * FWAlert Email Configuration Guide
 *
 * To configure email alerts in FWAlert:
 *
 * 1. Go to https://fwalert.com and create/login to your account
 * 2. Create a new webhook or use existing one
 * 3. In webhook settings, configure email notifications:
 *
 *    Email Title Template:
 *    ```
 *    🆕 New Polymarket Event: {{event.title}}
 *    ```
 *
 *    Email Body Template (supports HTML):
 *    ```html
 *    <h2>New Event on Polymarket</h2>
 *
 *    <p><strong>Event:</strong> {{event.title}}</p>
 *    <p><strong>Tag:</strong> {{tag.name}}</p>
 *    <p><strong>Created:</strong> {{event.createdAt}}</p>
 *    <p><strong>End Date:</strong> {{event.endDate}}</p>
 *    <p><strong>Markets:</strong> {{event.marketsCount}}</p> *    {{#if firstMarket}}
 *    <p><strong>First Market:</strong> {{firstMarket.question}}</p>
 *    {{/if}}
 *
 *    <p><a href="{{url}}">View on Polymarket</a></p>
 *    ```
 *
 * 4. Available template variables:
 *    - {{type}} - Always "polymarket_new_event"
 *    - {{tag.id}} - Tag ID (e.g., "102368")
 *    - {{tag.name}} - Tag name (e.g., "Pre-Market")
 *    - {{event.id}} - Event ID
 *    - {{event.title}} - Event title
 *    - {{event.slug}} - Event slug
 *    - {{event.description}} - Event description (truncated)
 *    - {{event.createdAt}} - Creation timestamp
 *    - {{event.endDate}} - End date
 *    - {{event.volume}} - Trading volume
 *    - {{event.liquidity- Liquidity
 *    - {{event.category}} - Category
 *    - {{event.marketsCount}} - Number of markets
 *    - {{firstMarket.question}} - First market question
 *    - {{firstMarketionId}} - First market condition ID
 *    - {{firstMarket.slug}} - First market slug
 *    - {{url}} - Direct link to event
 *    - {{timestamp}} - Notification timestamp
 */
