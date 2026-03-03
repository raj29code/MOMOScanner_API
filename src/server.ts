import 'dotenv/config'
import Fastify from 'fastify'
import fastifyWebsocket from '@fastify/websocket'
import fastifyCors from '@fastify/cors'
import type { WebSocket } from 'ws'
import type { WSMessage } from './types.js'

const PORT = parseInt(process.env.PORT ?? '3001', 10)

const app = Fastify({ logger: { level: 'info' } })

// Connected UI clients
const clients = new Set<WebSocket>()

await app.register(fastifyCors, { origin: 'http://localhost:5173' })
await app.register(fastifyWebsocket)

// Broadcast a message to all connected UI clients
export function broadcast(message: WSMessage) {
  const payload = JSON.stringify(message)
  for (const client of clients) {
    if (client.readyState === 1 /* OPEN */) {
      client.send(payload)
    }
  }
}

// WebSocket endpoint — UI connects here for real-time updates
app.get('/ws', { websocket: true }, (socket) => {
  clients.add(socket)
  app.log.info(`Client connected. Total: ${clients.size}`)

  socket.send(JSON.stringify({ type: 'connected', message: 'MOMOScanner_API connected' } satisfies WSMessage))

  socket.on('close', () => {
    clients.delete(socket)
    app.log.info(`Client disconnected. Total: ${clients.size}`)
  })
})

// Health check
app.get('/health', async () => ({ status: 'ok', clients: clients.size }))

// TODO: Add REST routes for watchlist, scanner config, candle history
// app.register(import('./routes/watchlist.js'))
// app.register(import('./routes/scanner.js'))
// app.register(import('./routes/candles.js'))

try {
  await app.listen({ port: PORT, host: '0.0.0.0' })
  console.log(`MOMOScanner_API running at http://localhost:${PORT}`)
} catch (err) {
  app.log.error(err)
  process.exit(1)
}
