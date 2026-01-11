/**
 * 测试 Fogo FDV 市场信息获取
 *
 * Run: npx tsx test-fogo-market.ts
 */
import { PolymarketSDK } from './src/index.js';
import { ProxyAgent } from 'undici';

// 配置代理
const proxyUrl = 'http://127.0.0.1:7897';
const proxyAgent = new ProxyAgent(proxyUrl);

const originalFetch = globalThis.fetch;
(globalThis as any).fetch = (url: any, options: any = {}) => {
  return originalFetch(url, {
    ...options,
    dispatcher: proxyAgent,
  });
};

console.log(`✓ 代理已配置: ${proxyUrl}\n`);

async function main() {
  console.log('=== Fogo FDV Market Analysis ===\n');

  const sdk = new PolymarketSDK();

  // 直接使用已知的 condition ID
  const FOGO_CONDITION_ID = '0xd9b7950b710cf174ac3b9928a9307f250c20f7e367c0d7d0fae7df26cc5cfdc6';
  const FOGO_SLUG = 'fogo-fdv-above-700m-one-day-after-launch-856-765';

  console.log('1. 获取 Fogo FDV $700M 市场信息...\n');

  try {
    // 获取统一市场数据
    const market = await sdk.getMarket(FOGO_CONDITION_ID);

    console.log('📊 市场基本信息:');
    console.log(`   Question: ${market.question}`);
    console.log(`   Condition ID: ${market.conditionId}`);
    console.log(`   Slug: ${market.slug}`);
    console.log(`   Active: ${market.active}`);
    console.log(`   Closed: ${market.closed}`);
    console.log(`   Accepting Orders: ${market.acceptingOrders}`);
    console.log(`   End Date: ${market.endDate}`);
    console.log(`   Source: ${market.source}`);
    console.log(`   Volume: $${market.volume?.toLocaleString()}`);
    console.log(`   24h Volume: $${market.volume24hr?.toLocaleString() || 'N/A'}`);
    console.log(`   Liquidity: $${market.liquidity?.toLocaleString()}`);
    console.log(`   Spread: ${market.spread ? (market.spread * 100).toFixed(2) + '%' : 'N/A'}`);
    console.log(`   1 Day Price Change: ${market.oneDayPriceChange ? (market.oneDayPriceChange * 100).toFixed(1) + '%' : 'N/A'}`);
    console.log('');

    console.log('📈 Tokens:');
    for (const token of market.tokens) {
      console.log(`   ${token.outcome}:`);
      console.log(`     Price: ${(token.price * 100).toFixed(1)}%`);
      console.log(`     Token ID: ${token.tokenId}`);
      if (token.winner !== undefined) {
        console.log(`     Winner: ${token.winner}`);
      }
    }
    console.log('');

    // 2. 获取订单簿
    console.log('2. 获取订单簿...\n');

    const orderbook = await sdk.getOrderbook(FOGO_CONDITION_ID);

    const yesToken = market.tokens[0];
    const noToken = market.tokens[1];

    console.log(`   ${yesToken.outcome} Token:`);
    console.log(`     Best Bid: ${(orderbook.yes.bid * 100).toFixed(2)}¢`);
    console.log(`     Best Ask: ${(orderbook.yes.ask * 100).toFixed(2)}¢`);
    console.log(`     Spread: ${(orderbook.yes.spread * 100).toFixed(2)}%`);
    console.log(`     Bid Depth: $${orderbook.yes.bidDepth.toFixed(2)}`);
    console.log(`     Ask Depth: $${orderbook.yes.askDepth.toFixed(2)}`);
    console.log('');

    console.log(`   ${noToken.outcome} Token:`);
    console.log(`     Best Bid: ${(orderbook.no.bid * 100).toFixed(2)}¢`);
    console.log(`     Best Ask: ${(orderbook.no.ask * 100).toFixed(2)}¢`);
    console.log(`     Spread: ${(orderbook.no.spread * 100).toFixed(2)}%`);
    console.log(`     Bid Depth: $${orderbook.no.bidDepth.toFixed(2)}`);
    console.log(`     Ask Depth: $${orderbook.no.askDepth.toFixed(2)}`);
    console.log('');

    console.log('   📊 Summary:');
    console.log(`     Ask Sum: ${orderbook.summary.askSum.toFixed(4)}`);
    console.log(`     Bid Sum: ${orderbook.summary.bidSum.toFixed(4)}`);
    console.log(`     Effective Buy YES: ${(orderbook.summary.effectivePrices.effectiveBuyYes * 100).toFixed(2)}¢`);
    console.log(`     Effective Buy NO: ${(orderbook.summary.effectivePrices.effectiveBuyNo * 100).toFixed(2)}¢`);
    console.log(`     Effective Sell YES: ${(orderbook.summary.effectivePrices.effectiveSellYes * 100).toFixed(2)}¢`);
    console.log(`     Effective Sell NO: ${(orderbook.summary.effectivePrices.effectiveSellNo * 100).toFixed(2)}¢`);
    console.log(`     Long Arb Profit: ${(orderbook.summary.longArbProfit * 100).toFixed(3)}%`);
    console.log(`     Short Arb Profit: ${(orderbook.summary.shortArbProfit * 100).toFixed(3)}%`);
    console.log(`     Total Bid Depth: $${orderbook.summary.totalBidDepth.toFixed(2)}`);
    console.log(`     Total Ask Depth: $${orderbook.summary.totalAskDepth.toFixed(2)}`);
    console.log(`     Imbalance Ratio: ${orderbook.summary.imbalanceRatio.toFixed(2)}`);
    console.log('');

    // 3. 套利检测
    console.log('3. 套利检测...\n');
    const arb = await sdk.detectArbitrage(FOGO_CONDITION_ID, 0.001);

    if (arb) {
      console.log(`   🎯 发现套利机会!`);
      console.log(`      Type: ${arb.type}`);
      console.log(`      Profit: ${(arb.profit * 100).toFixed(3)}%`);
      console.log(`      Action: ${arb.action}`);
    } else {
      console.log('   ✓ 无套利机会（市场定价正常）');
    }

    // 4. 获取单个 token 的详细订单簿
    console.log('\n4. YES Token 详细订单簿 (前5档)...\n');

    const yesOrderbook = await sdk.markets.getTokenOrderbook(yesToken.tokenId);

    console.log('   买单 (Bids):');
    for (const bid of yesOrderbook.bids.slice(0, 5)) {
      console.log(`     ${(bid.price * 100).toFixed(1)}¢ x ${bid.size.toFixed(2)} shares ($${(bid.price * bid.size).toFixed(2)})`);
    }

    console.log('\n   卖单 (Asks):');
    for (const ask of yesOrderbook.asks.slice(0, 5)) {
      console.log(`     ${(ask.price * 100).toFixed(1)}¢ x ${ask.size.toFixed(2)} shares ($${(ask.price * ask.size).toFixed(2)})`);
    }

    // 5. 获取同一 Event 下的其他市场 (使用 Event API)
    console.log('\n\n5. 获取 Fogo FDV Event 下的所有市场...\n');

    // 使用 Event API 获取完整的 Event 数据（包含所有子市场）
    const events = await sdk.gammaApi.getEvents({
      slug: 'fogo-fdv-above-one-day-after-launch',
    });

    let eventId: string | undefined;

    if (events.length > 0 && events[0].markets) {
      const fogoEvent = events[0];
      eventId = fogoEvent.id;
      const fogoEventMarkets = fogoEvent.markets;
      console.log(`   Event ID: ${eventId}`);
      console.log(`   找到 ${fogoEventMarkets.length} 个 Fogo FDV 相关市场:\n`);

      // 按 groupItemThreshold 排序（价格阈值从低到高）
      const sortedMarkets = [...fogoEventMarkets].sort((a, b) => {
        const thresholdA = parseInt((a as any).groupItemThreshold || '0');
        const thresholdB = parseInt((b as any).groupItemThreshold || '0');
        return thresholdA - thresholdB;
      });

      for (const m of sortedMarkets) {
        const price = m.outcomePrices[0];
        console.log(`   📊 ${m.question}`);
        console.log(`      YES: ${(price * 100).toFixed(1)}% | Volume: $${m.volume?.toLocaleString()} | 24h: $${m.volume24hr?.toLocaleString() || 'N/A'}`);
        console.log(`      Slug: ${m.slug}`);
        console.log('');
      }
    } else {
      console.log('   未找到 Fogo FDV Event，尝试搜索市场...\n');

      // Fallback: 搜索更多市场
      const allMarkets = await sdk.gammaApi.getMarkets({ limit: 500, active: true });
      const fogoMarkets = allMarkets.filter(m =>
        m.slug.includes('fogo-fdv') || m.question.toLowerCase().includes('fogo fdv')
      );

      console.log(`   找到 ${fogoMarkets.length} 个 Fogo FDV 相关市场:\n`);
      for (const m of fogoMarkets) {
        const price = m.outcomePrices[0];
        console.log(`   📊 ${m.question}`);
        console.log(`      YES: ${(price * 100).toFixed(1)}% | Volume: $${m.volume?.toLocaleString()}`);
        console.log('');
      }
    }

    // 6. 通过 Event ID 获取 Tags
    console.log('\n6. 获取 Event Tags...\n');

    if (eventId) {
      // 使用 Gamma API: GET /events/{eventId}/tags
      const tagsResponse = await fetch(`https://gamma-api.polymarket.com/events/${eventId}/tags`);
      const tags = await tagsResponse.json() as Array<{
        id: string;
        label: string;
        slug: string;
        forceShow?: boolean;
        isCarousel?: boolean;
        createdAt: string;
        updatedAt: string;
      }>;

      console.log(`   找到 ${tags.length} 个 Tags:\n`);
      for (const tag of tags) {
        console.log(`   🏷️  ${tag.label}`);
        console.log(`      Slug: ${tag.slug}`);
        console.log(`      ID: ${tag.id}`);
        console.log(`      Force Show: ${tag.forceShow ?? false}`);
        console.log(`      Created: ${new Date(tag.createdAt).toLocaleDateString()}`);
        console.log('');
      }
    } else {
      console.log('   无法获取 Tags（未找到 Event ID）');
    }

  } catch (error) {
    console.log(`   Error: ${(error as Error).message}`);
    console.error(error);
  }

  console.log('\n=== 完成 ===');
}

main().catch(console.error);
