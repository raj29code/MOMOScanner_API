/**
 * Scanner engine — evaluates scan conditions against incoming price ticks
 * and fires alerts when conditions are met.
 */

import { RSI, MACD } from 'technicalindicators'
import { broadcast } from './server.js'
import type { ScanAlert, ScanCondition, ScanFilter } from './types.js'
import { randomUUID } from 'crypto'

// In-memory price history per symbol (last 100 closes for indicator calc)
const priceHistory = new Map<string, number[]>()
const openPrices = new Map<string, number>() // today's open price per symbol
const high52w = new Map<string, number>()
const low52w = new Map<string, number>()

// Active scan filters (can be updated via REST API)
let activeFilters: ScanFilter[] = [
  { condition: 'PRICE_UP_PCT', threshold: 5, enabled: true },
  { condition: 'VOLUME_SPIKE', threshold: 3, enabled: true },
  { condition: 'RSI_OVERSOLD', threshold: 30, enabled: true },
  { condition: 'RSI_OVERBOUGHT', threshold: 70, enabled: true },
]

export function setFilters(filters: ScanFilter[]): void {
  activeFilters = filters
}

export function getFilters(): ScanFilter[] {
  return activeFilters
}

/**
 * Called on each price tick. Evaluates all enabled scan conditions.
 */
export function evaluateTick(symbol: string, price: number, volume: number, avgVolume: number): void {
  // Update price history
  const history = priceHistory.get(symbol) ?? []
  history.push(price)
  if (history.length > 200) history.shift()
  priceHistory.set(symbol, history)

  const openPrice = openPrices.get(symbol) ?? price
  const priceChangePct = openPrice > 0 ? ((price - openPrice) / openPrice) * 100 : 0

  for (const filter of activeFilters) {
    if (!filter.enabled) continue
    const alert = checkCondition(filter.condition, filter.threshold, {
      symbol, price, volume, avgVolume, priceChangePct, history,
    })
    if (alert) {
      broadcast({ type: 'alert', data: alert })
    }
  }
}

function checkCondition(
  condition: ScanCondition,
  threshold: number,
  ctx: {
    symbol: string
    price: number
    volume: number
    avgVolume: number
    priceChangePct: number
    history: number[]
  }
): ScanAlert | null {
  const { symbol, price, volume, avgVolume, priceChangePct, history } = ctx

  switch (condition) {
    case 'PRICE_UP_PCT':
      if (priceChangePct >= threshold) {
        return makeAlert(symbol, condition, priceChangePct, price, priceChangePct, volume)
      }
      break

    case 'PRICE_DOWN_PCT':
      if (priceChangePct <= -threshold) {
        return makeAlert(symbol, condition, priceChangePct, price, priceChangePct, volume)
      }
      break

    case 'VOLUME_SPIKE':
      if (avgVolume > 0 && volume >= avgVolume * threshold) {
        return makeAlert(symbol, condition, volume / avgVolume, price, priceChangePct, volume)
      }
      break

    case 'RSI_OVERSOLD': {
      if (history.length < 15) break
      const rsi = RSI.calculate({ values: history, period: 14 })
      const latest = rsi[rsi.length - 1]
      if (latest !== undefined && latest <= threshold) {
        return makeAlert(symbol, condition, latest, price, priceChangePct, volume)
      }
      break
    }

    case 'RSI_OVERBOUGHT': {
      if (history.length < 15) break
      const rsi = RSI.calculate({ values: history, period: 14 })
      const latest = rsi[rsi.length - 1]
      if (latest !== undefined && latest >= threshold) {
        return makeAlert(symbol, condition, latest, price, priceChangePct, volume)
      }
      break
    }

    case 'MACD_CROSSOVER': {
      if (history.length < 27) break
      const macd = MACD.calculate({
        values: history,
        fastPeriod: 12,
        slowPeriod: 26,
        signalPeriod: 9,
        SimpleMAOscillator: false,
        SimpleMASignal: false,
      })
      const len = macd.length
      if (len >= 2) {
        const prev = macd[len - 2]
        const curr = macd[len - 1]
        if (prev.MACD !== undefined && curr.MACD !== undefined &&
            prev.signal !== undefined && curr.signal !== undefined &&
            prev.MACD < prev.signal && curr.MACD >= curr.signal) {
          return makeAlert(symbol, condition, curr.MACD, price, priceChangePct, volume)
        }
      }
      break
    }

    case 'NEW_52W_HIGH': {
      const h = high52w.get(symbol) ?? 0
      if (price > h) {
        high52w.set(symbol, price)
        return makeAlert(symbol, condition, price, price, priceChangePct, volume)
      }
      break
    }

    case 'NEW_52W_LOW': {
      const l = low52w.get(symbol) ?? Infinity
      if (price < l) {
        low52w.set(symbol, price)
        return makeAlert(symbol, condition, price, price, priceChangePct, volume)
      }
      break
    }
  }

  return null
}

function makeAlert(
  symbol: string,
  condition: ScanCondition,
  value: number,
  price: number,
  change: number,
  volume: number
): ScanAlert {
  return {
    id: randomUUID(),
    symbol,
    condition,
    value: Math.round(value * 100) / 100,
    price,
    change: Math.round(change * 100) / 100,
    volume,
    timestamp: new Date().toISOString(),
  }
}

export function setOpenPrice(symbol: string, price: number): void {
  openPrices.set(symbol, price)
}
