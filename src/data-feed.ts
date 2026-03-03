/**
 * Questrade API data feed
 *
 * Auth docs: https://www.questrade.com/api/documentation/authorization
 * Streaming docs: https://www.questrade.com/api/documentation/streaming
 *
 * Setup:
 *   1. Log into Questrade → My Account → API Access
 *   2. Generate a personal token (refresh token)
 *   3. Set QUESTRADE_REFRESH_TOKEN in .env
 */

import axios from 'axios'
import WebSocket from 'ws'
import type { QuestradeToken } from './types.js'

const QUESTRADE_AUTH_URL = 'https://login.questrade.com/oauth2/token'

export class QuestradeDataFeed {
  private accessToken = ''
  private apiServer = ''
  private refreshToken: string
  private tokenExpiresAt = 0
  private ws: WebSocket | null = null

  constructor() {
    this.refreshToken = process.env.QUESTRADE_REFRESH_TOKEN ?? ''
    if (!this.refreshToken) {
      throw new Error('QUESTRADE_REFRESH_TOKEN is not set in .env')
    }
  }

  async authenticate(): Promise<void> {
    const res = await axios.post<QuestradeToken>(
      `${QUESTRADE_AUTH_URL}?grant_type=refresh_token&refresh_token=${this.refreshToken}`
    )
    this.accessToken = res.data.access_token
    this.apiServer = res.data.api_server.replace(/\/$/, '') // strip trailing slash
    this.refreshToken = res.data.refresh_token // rotate refresh token
    this.tokenExpiresAt = Date.now() + res.data.expires_in * 1000
    console.log('[Questrade] Authenticated. API server:', this.apiServer)
  }

  private async ensureAuthenticated(): Promise<void> {
    // Refresh if token expires within 5 minutes
    if (Date.now() > this.tokenExpiresAt - 5 * 60 * 1000) {
      await this.authenticate()
    }
  }

  async getSymbolId(ticker: string): Promise<number | null> {
    await this.ensureAuthenticated()
    const res = await axios.get<{ symbols: Array<{ symbolId: number; symbol: string }> }>(
      `${this.apiServer}/v1/symbols/search`,
      {
        params: { prefix: ticker },
        headers: { Authorization: `Bearer ${this.accessToken}` },
      }
    )
    const match = res.data.symbols.find((s) => s.symbol === ticker)
    return match?.symbolId ?? null
  }

  async getQuote(symbolId: number) {
    await this.ensureAuthenticated()
    const res = await axios.get(
      `${this.apiServer}/v1/markets/quotes/${symbolId}`,
      { headers: { Authorization: `Bearer ${this.accessToken}` } }
    )
    return res.data.quotes[0]
  }

  /**
   * Subscribe to real-time streaming quotes via Questrade WebSocket
   * @param symbolIds Array of Questrade symbolIds to subscribe to
   * @param onQuote Callback for each incoming quote tick
   */
  async subscribeToQuotes(
    symbolIds: number[],
    onQuote: (quote: unknown) => void
  ): Promise<void> {
    await this.ensureAuthenticated()

    // Get streaming endpoint
    const streamerRes = await axios.get<{ streamPort: number }>(
      `${this.apiServer}/v1/markets/quotes/${symbolIds.join(',')}`,
      {
        params: { stream: true },
        headers: { Authorization: `Bearer ${this.accessToken}` },
      }
    )

    const port = streamerRes.data.streamPort
    const wsUrl = `${this.apiServer.replace('https://', 'wss://')}:${port}/`

    this.ws = new WebSocket(wsUrl)

    this.ws.on('open', () => {
      console.log('[Questrade WS] Connected to streaming feed')
    })

    this.ws.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString())
        if (parsed.quotes) {
          parsed.quotes.forEach(onQuote)
        }
      } catch {
        // ignore malformed messages
      }
    })

    this.ws.on('error', (err) => {
      console.error('[Questrade WS] Error:', err.message)
    })

    this.ws.on('close', () => {
      console.log('[Questrade WS] Disconnected')
    })
  }

  disconnect(): void {
    this.ws?.close()
    this.ws = null
  }
}
