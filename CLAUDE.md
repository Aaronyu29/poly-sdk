# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**@catalyst-team/poly-sdk** - TypeScript SDK for Polymarket prediction markets. Provides unified access to trading, market data, smart money analysis, arbitrage detection, and on-chain operations.

**Tech Stack**: TypeScript, Vitest, pnpm, ethers@5

## Development Commands

### Build & Test
```bash
pnpm build              # Compile TypeScript to dist/
pnpm dev                # Watch mode compilation
pnpm test               # Run unit tests
pnpm test:watch         # Watch mode testing
pnpm test:integration   # Run integration tests (requires API keys)
```

### Running Examples
```bash
# Basic examples
pnpm example:basic           # Market data & arbitrage detection
pnpm example:smart-money     # Smart money analysis
pnpm example:market-analysis # Market signals & volume
pnpm example:kline           # K-line aggregation
pnpm example:realtime        # WebSocket real-time data

# Trading examples (require POLYMARKET_PRIVATE_KEY)
pnpm example:trading         # Order placement (GTC/GTD/FOK/FAK)
pnpm example:rewards         # Market maker rewards tracking
pnpm example:ctf             # CTF operations (split/merge/redeem)

# Advanced examples
pnpm example:arb-service     # Full arbitrage workflow
pnpm example:live-arb        # Live arbitrage scanning
pnpm example:trending-arb    # Trending market monitoring

# Run any example directly
npx tsx examples/01-basic-usage.ts
```

### DipArb Scripts (15m Crypto Markets)
```bash
# Auto-trading with rotation
PRIVATE_KEY=0x... npx tsx scripts/dip-arb/auto-trade.ts

# Redeem ended positions
PRIVATE_KEY=0x... npx tsx scripts/dip-arb/redeem-positions.ts
```

## Architecture

### Three-Layer Design

```
Layer 3: Services (High-level, recommended)
├── PolymarketSDK (entry point)
├── TradingService (orders, trading)
├── MarketService (market data, K-lines, arbitrage)
├── OnchainService (CTF, approvals, swaps)
├── RealtimeServiceV2 (WebSocket)
├── WalletService (wallet analysis, leaderboard)
├── SmartMoneyService (smart money tracking, copy trading)
├── ArbitrageService (arbitrage detection & execution)
└── DipArbService (dip arbitrage for 15m crypto markets)

Layer 2: Clients (Low-level API access)
├── DataApiClient (positions, trades, leaderboard)
├── GammaApiClient (markets, events, search)
├── SubgraphClient (on-chain data via Goldsky)
├── CTFClient (CTF contract operations)
├── BridgeClient (cross-chain deposits)
└── SwapService (DEX swaps on Polygon)

Layer 1: Core Infrastructure
├── RateLimiter (per-API rate limiting with Bottleneck)
├── Cache (TTL-based caching)
├── Errors (structured errors with retry)
└── Types (unified type definitions)
```

### Service Dependencies (Post-Refactor)

**Key principle**: Services should NOT depend on each other circularly.

- **MarketService**: Uses `ClobClient` directly (NOT TradingService)
- **SmartMoneyService**: Delegates to WalletService for sell detection
- **TradingService**: Standalone, wraps `@polymarket/clob-client`
- **ArbitrageService**: Uses MarketService + TradingService + CTFClient

See `docs/architecture/01-overview.md` for detailed dependency graph.

## Code Patterns

### 1. Service Initialization

```typescript
// Recommended: Use static factory method
const sdk = await PolymarketSDK.create({
  privateKey: process.env.POLYMARKET_PRIVATE_KEY,
});
// SDK is initialized and WebSocket connected

// Manual initialization (for advanced control)
const sdk = new PolymarketSDK({ privateKey: '0x...' });
await sdk.initialize();
sdk.connect();
await sdk.waitForConnection();
```

### 2. Rate Limiting

All API clients use per-endpoint rate limiting via Bottleneck:
- Data API: 10 req/s
- Gamma API: 10 req/s
- CLOB API: 5 req/s

### 3. Caching Strategy

- Market data: 30s TTL
- Orderbook: 5s TTL
- Wallet profiles: 5min TTL
- Leaderboard: 5min TTL

Use `@catalyst-team/cache` package for pluggable cache adapters.

### 4. Error Handling

```typescript
import { PolymarketError, ErrorCode, withRetry } from '@catalyst-team/poly-sdk';

try {
  const result = await withRetry(() => apiCall(), { maxRetries: 3 });
} catch (error) {
  if (error instanceof PolymarketError) {
    console.error(`Error ${error.code}: ${error.message}`);
  }
}
```

### 5. Polymarket Orderbook Mirror Property

**CRITICAL**: Polymarket orderbooks have a mirror property:
```
Buy YES @ P = Sell NO @ (1-P)
```

This means the **same order appears in both YES and NO orderbooks**. Simple addition causes double-counting:

```typescript
// WRONG: Double counts mirror orders
const askSum = yesAsk + noAsk;  // ~1.998, not ~1.0

// CORRECT: Use effective prices
import { getEffectivePrices, checkArbitrage } from '@catalyst-team/poly-sdk';

const effective = getEffectivePrices(yesAsk, yesBid, noAsk, noBid);
const arb = checkArbitrage(yesAsk, noAsk, yesBid, noBid);
```

See `docs/01-polymarket-orderbook-arbitrage.md` for detailed explanation.

## Testing

### Unit Tests
- Location: `src/**/*.test.ts`
- Run: `pnpm test`
- Coverage: `pnpm test -- --coverage`

### Integration Tests
- Location: `src/__tests__/integration/**`
- Run: `pnpm test:integration`
- Requires: `POLYMARKET_PRIVATE_KEY` environment variable

### Test Utilities
- Use `vitest` for all tests
- Mock external APIs in unit tests
- Integration tests hit real Polymarket APIs (use sparingly)

## Important Files

### Core Entry Points
- `src/index.ts` - Main SDK class and exports
- `src/services/` - High-level service implementations
- `src/clients/` - Low-level API clients
- `src/core/types.ts` - Unified type definitions

### Documentation
- `docs/architecture/01-overview.md` - Architecture design and service responsibilities
- `docs/api/` - API endpoint documentation
- `docs/arb/` - Arbitrage strategy documentation
- `README.md` - User-facing documentation

### Configuration
- `tsconfig.json` - TypeScript config (extends `../../tsconfig.base.json`)
- `vitest.config.ts` - Unit test config
- `vitest.integration.config.ts` - Integration test config
- `package.json` - Dependencies and scripts

## Breaking Changes (v0.3.0)

### UnifiedMarket.tokens is now an Array

**Before (v0.2.x)**:
```typescript
const yesPrice = market.tokens.yes.price;
const noPrice = market.tokens.no.price;
```

**After (v0.3.0)**:
```typescript
const yesToken = market.tokens.find(t => t.outcome === 'Yes');
const noToken = market.tokens.find(t => t.outcome === 'No');
const yesPrice = yesToken?.price;
const noPrice = noToken?.price;
```

**Reason**: Better support for multi-outcome markets and consistency with Polymarket API.

## Common Pitfalls

1. **CTF requires USDC.e**: Polymarket CTF uses USDC.e (0x2791...), not native USDC
2. **Minimum order size**: Polymarket minimum is $1 USDC
3. **WebSocket reconnection**: Always enable `autoReconnect: true` in RealtimeServiceV2
4. **Activity WebSocket limitation**: Cannot see your own trades via Activity stream (use `getTrades()` API instead)
5. **Orderbook mirror property**: Always use `getEffectivePrices()` to avoid double-counting

## Environment Variables

```bash
# Required for trading
POLYMARKET_PRIVATE_KEY=0x...

# Optional: Custom RPC endpoint
POLYGON_RPC_URL=https://polygon-rpc.com
```

## Publishing

```bash
# Automated via prepublishOnly hook
pnpm publish

# Manual steps (if needed)
pnpm build
npm publish --access public
```

## Additional Resources

- [Polymarket API Docs](https://docs.polymarket.com)
- [CLOB Client](https://github.com/Polymarket/clob-client)
- [Real-time Data Client](https://github.com/Polymarket/real-time-data-client)
- [Project Twitter](https://x.com/catalystdotfun)
- [Builder Twitter](https://x.com/hhhx402)
