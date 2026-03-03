/**
 * Tick → OHLCV candle aggregator
 *
 * Receives raw price ticks and builds candles at any interval:
 * 10s, 1m, 5m, 15m, 1h
 */

import type { Candle, CandleInterval } from './types.js'

const INTERVAL_SECONDS: Record<CandleInterval, number> = {
  '10s': 10,
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '1d': 86400,
}

interface OpenCandle {
  open: number
  high: number
  low: number
  close: number
  volume: number
  bucketStart: number // Unix seconds, floored to interval boundary
}

export class CandleBuilder {
  private openCandles = new Map<string, OpenCandle>() // key: `${symbol}:${interval}`
  private onCandleClose: (candle: Candle) => void

  constructor(onCandleClose: (candle: Candle) => void) {
    this.onCandleClose = onCandleClose
  }

  /**
   * Feed a price tick into the builder
   */
  tick(symbol: string, price: number, volume: number, interval: CandleInterval): void {
    const seconds = INTERVAL_SECONDS[interval]
    const now = Math.floor(Date.now() / 1000)
    const bucketStart = Math.floor(now / seconds) * seconds
    const key = `${symbol}:${interval}`

    const existing = this.openCandles.get(key)

    if (!existing) {
      // First tick for this candle
      this.openCandles.set(key, { open: price, high: price, low: price, close: price, volume, bucketStart })
      return
    }

    if (bucketStart > existing.bucketStart) {
      // New candle period — close the previous candle
      this.onCandleClose({
        symbol,
        interval,
        open: existing.open,
        high: existing.high,
        low: existing.low,
        close: existing.close,
        volume: existing.volume,
        time: existing.bucketStart,
      })
      // Open a new candle
      this.openCandles.set(key, { open: price, high: price, low: price, close: price, volume, bucketStart })
    } else {
      // Update the open candle
      existing.high = Math.max(existing.high, price)
      existing.low = Math.min(existing.low, price)
      existing.close = price
      existing.volume += volume
    }
  }

  /**
   * Get the current (unclosed) candle for a symbol+interval
   */
  getCurrentCandle(symbol: string, interval: CandleInterval): Candle | null {
    const key = `${symbol}:${interval}`
    const c = this.openCandles.get(key)
    if (!c) return null
    return { symbol, interval, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume, time: c.bucketStart }
  }
}
