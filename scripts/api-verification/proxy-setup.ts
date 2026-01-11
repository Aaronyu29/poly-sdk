/**
 * Proxy Setup for API Verification Scripts
 *
 * Import this file at the top of any script that needs proxy support.
 * Must be imported BEFORE any other imports that use fetch.
 *
 * Usage:
 *   import './proxy-setup.js';
 */

import { ProxyAgent } from 'undici';

const proxyUrl = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || 'http://127.0.0.1:7897';
const proxyAgent = new ProxyAgent(proxyUrl);

const originalFetch = globalThis.fetch;
(globalThis as any).fetch = (url: any, options: any = {}) => {
  return originalFetch(url, {
    ...options,
    dispatcher: proxyAgent,
  });
};

console.log(`✓ Proxy configured: ${proxyUrl}\n`);

export { proxyUrl, proxyAgent };
