import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'
import { WebSocket, type WebSocketServer } from 'ws'
import { PrismaClient } from '@prisma/client'
import { createWSServer, getServerStats, handleUpgrade, shutdownWSServer } from '../index'
import { openLogStreams } from '../handlers/logs'
import { statusEmitter } from '../handlers/status'

const prisma: any = new PrismaClient()

// Listeners are shared by everyone on the server: what one connection leaves
// behind stays until the next restart.
describe('a connection leaves nothing behind', () => {
  let http: Server
  let wss: WebSocketServer

  beforeEach(async () => {
    await prisma.stacks.deleteMany({})
    for (const id of ['s1', 's2']) {
      await prisma.stacks.create({ data: { id, name: id, slug: id, userId: 'u1', updatedAt: new Date() } })
    }
    wss = createWSServer()
    http = createServer().on('upgrade', (req, socket, head) =>
      handleUpgrade(wss, req, socket, head, new URL(req.url!, 'http://x').searchParams.get('as')!),
    )
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
  })
  afterEach(() => {
    shutdownWSServer(wss)
    http.close()
  })

  const connect = async (as = 'u1'): Promise<{ client: WebSocket; answers: any[] }> => {
    const client = new WebSocket(`ws://127.0.0.1:${(http.address() as AddressInfo).port}/?as=${as}`)
    const answers: any[] = []
    client.on('message', (data) => answers.push(JSON.parse(String(data))))
    await vi.waitFor(() => expect(answers).toHaveLength(1))
    answers.length = 0
    return { client, answers }
  }
  const send = (client: WebSocket, message: object): void => client.send(JSON.stringify(message))
  const subscribe = (channel: string, stackId = 's1'): object =>
    ({ type: 'subscribe', requestId: 'r', payload: { channel, stackId } })
  const acks = (answers: any[]): any[] => answers.filter((a) => a.type === 'ack')

  it.each([
    ['logs', openLogStreams],
    ['status', () => statusEmitter.listenerCount('status')],
  ] as const)('repeated %s subscriptions listen once and end with it', async (channel, listeners) => {
    const before = listeners()
    const { client, answers } = await connect()
    for (let i = 0; i < 20; i++) send(client, subscribe(channel))
    await vi.waitFor(() => expect(acks(answers)).toHaveLength(20))
    expect(listeners()).toBe(before + 1)
    client.close()
    await vi.waitFor(() => expect(listeners()).toBe(before))
  })

  it('a subscription that is checked while the client leaves is dropped', async () => {
    const { client } = await connect()
    const find = prisma.stacks.findUnique
    prisma.stacks.findUnique = async (args: unknown) => {
      client.terminate()
      await new Promise((r) => setTimeout(r, 100))
      return find(args)
    }
    send(client, subscribe('logs'))
    await new Promise((r) => setTimeout(r, 250))
    prisma.stacks.findUnique = find
    expect(openLogStreams()).toBe(0)
  })

  it('one connection gets 50 subscriptions', async () => {
    const ids = Array.from({ length: 60 }, (_, i) => `many-${i}`)
    for (const id of ids) await prisma.stacks.create({ data: { id, name: id, slug: id, userId: 'u1', updatedAt: new Date() } })
    const before = statusEmitter.listenerCount('status')
    const { client, answers } = await connect()
    for (const id of ids) send(client, subscribe('status', id))
    await vi.waitFor(() => expect(answers).toHaveLength(60))
    expect(statusEmitter.listenerCount('status')).toBe(before + 50)
    expect(answers.at(-1)).toMatchObject({ type: 'error', payload: { code: 'TOO_MANY_SUBSCRIPTIONS' } })
    client.close()
    await vi.waitFor(() => expect(statusEmitter.listenerCount('status')).toBe(before))
  })

  it('nobody closes the terminal of somebody else', async () => {
    const owner = await connect()
    send(owner.client, { type: 'terminal', payload: { action: 'create', stackId: 's1' } })
    await vi.waitFor(() => expect(owner.answers[0]?.payload.sessionId).toMatch(/^[0-9a-f-]{36}$/))
    const { sessionId } = owner.answers[0].payload

    const other = await connect('u2')
    send(other.client, { type: 'terminal', payload: { action: 'close', sessionId } })
    send(other.client, { type: 'unsubscribe', payload: { channel: 'terminal', sessionId } })
    send(other.client, { type: 'ping' })
    await vi.waitFor(() => expect(other.answers.some((a) => a.type === 'pong')).toBe(true))
    expect(getServerStats().terminal.total).toBe(1)

    send(owner.client, { type: 'terminal', payload: { action: 'close', sessionId } })
    await vi.waitFor(() => expect(getServerStats().terminal.total).toBe(0))
  })
})
