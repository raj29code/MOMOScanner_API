// Shared TypeScript types for MOMOScanner_API

export interface Quote {
  symbol: string
  symbolId: number
  bidPrice: number
  askPrice: number
  lastTradePrice: number
  volume: number
  openPrice: number
  highPrice52: number
  lowPrice52: number
  delay: number
  isHalted: boolean
}

export interface Candle {
  symbol: string
  interval: CandleInterval
  open: number
  high: number
  low: number
  close: number
  volume: number
  time: number // Unix timestamp in seconds
}

export type CandleInterval = '10s' | '1m' | '5m' | '15m' | '1h' | '1d'

export interface ScanAlert {
  id: string
  symbol: string
  condition: ScanCondition
  value: number
  price: number
  change: number
  volume: number
  timestamp: string
}

export type ScanCondition =
  | 'PRICE_UP_PCT'      // % price increase
  | 'PRICE_DOWN_PCT'    // % price decrease
  | 'VOLUME_SPIKE'      // volume > N * avg volume
  | 'RSI_OVERSOLD'      // RSI < threshold
  | 'RSI_OVERBOUGHT'    // RSI > threshold
  | 'MACD_CROSSOVER'    // MACD crosses signal line up
  | 'MACD_CROSSUNDER'   // MACD crosses signal line down
  | 'NEW_52W_HIGH'
  | 'NEW_52W_LOW'
  | 'GAP_UP'
  | 'GAP_DOWN'

export interface ScanFilter {
  condition: ScanCondition
  threshold: number
  enabled: boolean
}

// WebSocket messages sent from API → UI
export type WSMessage =
  | { type: 'quote'; data: Pick<Quote, 'symbol' | 'lastTradePrice' | 'volume'> & { change: number } }
  | { type: 'alert'; data: ScanAlert }
  | { type: 'candle'; data: Candle }
  | { type: 'connected'; message: string }

// Questrade API auth response
export interface QuestradeToken {
  access_token: string
  token_type: string
  expires_in: number
  refresh_token: string
  api_server: string
}
