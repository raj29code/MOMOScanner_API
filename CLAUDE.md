# MOMOScanner_API — Backend Service

## Project Purpose
Real-time trading scanner backend (similar to Trade-Ideas / ChartsWatcher.com).
Runs locally to save hosting costs.

## Tech Stack
- **Runtime:** Node.js + TypeScript
- **Framework:** Fastify + `@fastify/websocket`
- **Indicators:** `technicalindicators` npm package (RSI, MACD, Bollinger Bands, EMA, SMA, etc.)
- **Scheduler:** `node-cron` for periodic scans
- **Database:** TimescaleDB (PostgreSQL + time-series extension)
- **Cache:** Redis (live price cache)
- **Data Feed:** Questrade API (free, Canadian brokerage)

## Data Source: Questrade API
- **Auth:** OAuth 2.0 (access token + refresh token flow)
- **Real-time quotes:** WebSocket streaming (Level 1) for NASDAQ, NYSE, AMEX, ARCA, BATS
- **Premarket:** Included in feed
- **Cost:** FREE with Questrade brokerage account
- **Docs:** https://www.questrade.com/api/documentation
- **Streaming:** https://www.questrade.com/api/documentation/streaming

### Questrade Auth Flow
1. User logs into Questrade and generates a manual refresh token from API access page
2. App POSTs to `https://login.questrade.com/oauth2/token?grant_type=refresh_token&refresh_token=<token>`
3. Response contains `access_token`, `api_server` URL, new `refresh_token`, and expiry
4. All API calls go to the returned `api_server` URL (not a fixed domain)
5. Refresh token before expiry (tokens expire in 30 days, access tokens in ~30 min)

### Key Questrade Endpoints
- `GET /v1/accounts` — list accounts
- `GET /v1/symbols/search?prefix=AAPL` — search symbols
- `GET /v1/markets/quotes/{symbolIds}` — snapshot quotes
- `GET /v1/markets/candles/{symbolId}?startTime=&endTime=&interval=` — OHLCV bars
- WebSocket: `wss://<api_server>/v1/notifications` — real-time streaming

## Architecture
```
[Questrade WebSocket (real-time ticks)]
              │
      [Fastify Backend]
   ├─ candle-builder.ts  → aggregates ticks into 10s/1m/5m OHLCV
   ├─ scanner-engine.ts  → runs indicator calc + filter matching
   ├─ scheduler.ts       → node-cron periodic scans
   ├─ TimescaleDB        → stores OHLCV + scan results
   └─ Redis              → live price cache
              │
   [@fastify/websocket]  → pushes alerts/prices to UI
```

## File Structure
```
MOMOScanner_API/
├── src/
│   ├── server.ts          # Fastify app entry point + WebSocket server
│   ├── data-feed.ts       # Questrade WebSocket client + auth
│   ├── candle-builder.ts  # Tick → 10s/1m/5m OHLCV aggregator
│   ├── scanner-engine.ts  # Indicator calculations + filter matching
│   ├── scheduler.ts       # node-cron periodic scan jobs
│   ├── db.ts              # TimescaleDB (pg) connection + queries
│   ├── cache.ts           # Redis client + helpers
│   └── types.ts           # Shared TypeScript types
├── CLAUDE.md
├── package.json
├── tsconfig.json
└── .env.example
```

## Scanner Features
- % price change alerts (e.g. +10% within 1 min)
- Volume spike detection
- RSI crossover (oversold/overbought)
- MACD signal line crossover
- Gap up/down at open and premarket
- New 52-week high/low
- Configurable watchlist scanning

## WebSocket Message Types (sent to UI)
```typescript
// Price update
{ type: 'quote', symbol: 'AAPL', price: 185.50, change: 2.3, volume: 1234567 }

// Scanner alert
{ type: 'alert', symbol: 'AAPL', condition: 'RSI_OVERSOLD', value: 28.5, timestamp: '...' }

// Candle update
{ type: 'candle', symbol: 'AAPL', interval: '10s', ohlcv: { o, h, l, c, v, t } }
```

## Environment Variables (.env)
```
QUESTRADE_REFRESH_TOKEN=your_refresh_token_here
REDIS_URL=redis://localhost:6379
TIMESCALE_URL=postgresql://localhost:5432/momoscanner
PORT=3001
```

## Development Commands
```bash
npm run dev       # Start with ts-node-dev (hot reload)
npm run build     # Compile TypeScript
npm run start     # Run compiled JS
```

## Important Notes
- Questrade access tokens expire ~30 minutes; implement auto-refresh using stored refresh token
- WebSocket notifications require subscribing to specific symbolIds (not ticker strings)
- Look up symbolId first via `GET /v1/symbols/search?prefix=AAPL` before subscribing
- Rate limits: Questrade API has per-minute limits; cache symbol lookups in Redis
- Do NOT hardcode tokens; always use .env
