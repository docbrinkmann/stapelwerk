import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { WebSocket, type WebSocketServer } from 'ws'
import { createWSServer, handleUpgrade, shutdownWSServer } from '../index'

// A new password must also end the terminals the old login still has open.
describe('open connections', () => {
  let http: Server
  let wss: WebSocketServer
  let signedIn: () => Promise<boolean>

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    wss = createWSServer()
    http = createServer().on('upgrade', (req, socket, head) =>
      handleUpgrade(wss, req, socket, head, 'u1', () => signedIn()),
    )
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
  })
  afterEach(() => {
    shutdownWSServer(wss)
    http.close()
    vi.useRealTimers()
  })

  const connect = async (): Promise<WebSocket> => {
    const client = new WebSocket(`ws://127.0.0.1:${(http.address() as AddressInfo).port}/ws`)
    await new Promise((resolve) => client.once('message', resolve)) // greeting
    return client
  }
  const heartbeat = async (): Promise<void> => {
    vi.advanceTimersByTime(30_000)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }

  it('stay while the login is valid, and while the database cannot tell', async () => {
    signedIn = async () => true
    const client = await connect()
    await heartbeat()
    signedIn = async () => {
      throw new Error('down')
    }
    await heartbeat()
    expect(client.readyState).toBe(WebSocket.OPEN)
    client.terminate()
  })

  it('end with the login', async () => {
    signedIn = async () => false
    const client = await connect()
    await heartbeat()
    expect(client.readyState).toBe(WebSocket.CLOSED)
  })
})
