/**
 * The process behind terminals, live logs and deploys must outlive anything a
 * client sends. This runs the real server: an uncaught exception would end it.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { spawn, type ChildProcess } from 'child_process'
import http from 'http'
import net from 'net'
import { WebSocket } from 'ws'

const freePort = (): Promise<number> =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo
      probe.close(() => resolve(port))
    })
  })

const health = (port: number): Promise<number> =>
  new Promise((resolve) => {
    http
      .get({ host: '127.0.0.1', port, path: '/health', agent: false }, (res) => {
        res.resume()
        resolve(res.statusCode ?? 0)
      })
      .on('error', () => resolve(0))
  })

/** Send raw bytes, wait until the server answered or hung up. */
const raw = (port: number, ...chunks: Array<string | Buffer>): Promise<void> =>
  new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1', () => socket.write(chunks[0]))
    let next = 1
    socket.on('data', () => {
      if (next < chunks.length) socket.write(chunks[next++])
      else socket.destroy()
    })
    socket.on('error', () => undefined)
    socket.on('close', () => resolve())
    setTimeout(() => socket.destroy(), 1000)
  })

const upgrade = (target: string): string =>
  `GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n` +
  'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n'

function server(executor: 'docker' | 'echo', nodeEnv = 'test'): { port: () => number; alive: () => Promise<boolean> } {
  let child: ChildProcess
  let port = 0
  beforeAll(async () => {
    port = await freePort()
    child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'server/ws-server.ts'], {
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        NODE_ENV: nodeEnv,
        TERMINAL_EXECUTOR: executor,
        NEXTAUTH_SECRET: 'x'.repeat(32),
        NEXTAUTH_URL: 'https://app.example.com',
        WS_PORT: String(port),
        WS_HOST: '127.0.0.1',
      },
      stdio: 'ignore',
    })
    for (let i = 0; i < 100 && (await health(port)) !== 200; i++) await new Promise((r) => setTimeout(r, 100))
  })
  afterAll(() => {
    child.kill()
  })
  return {
    port: () => port,
    // The shutdown after an uncaught exception closes the listener first.
    alive: async () => {
      await new Promise((r) => setTimeout(r, 200))
      return (await health(port)) === 200
    },
  }
}

describe('without a login', () => {
  const ws = server('docker')

  it.each<[string, Array<string | Buffer>]>([
    ['a request address that cannot be decoded', ['GET http://%@a/ HTTP/1.1\r\nHost: x\r\n\r\n']],
    ['an upgrade address that cannot be decoded', [upgrade('//%@a/ws')]],
    ['an unmasked frame after the refusal', [upgrade('/ws'), Buffer.from([0x81, 0x01, 0x61])]],
  ])('survives %s', async (_name, chunks) => {
    expect(await ws.alive()).toBe(true)
    await raw(ws.port(), ...chunks)
    expect(await ws.alive()).toBe(true)
  })
})

/** How the server ends a connection that sends no login, 0 when it stays. */
const closeCode = (url: string, origin?: string): Promise<number> =>
  new Promise((resolve) => {
    const client = new WebSocket(url, { origin })
    client.on('message', (data) => {
      if (JSON.parse(String(data)).payload?.requestId === 'connect') {
        resolve(0)
        client.terminate()
      }
    })
    client.on('close', (code) => resolve(code))
    client.on('unexpected-response', (_req, res) => resolve(res.statusCode ?? -1))
    client.on('error', () => undefined)
  })

describe('where a connection comes from', () => {
  const ws = server('echo')

  // The browser sends the cookie along from every page of the same site
  it('refuses pages of another host', async () => {
    const url = `ws://127.0.0.1:${ws.port()}/ws?userId=u1`
    expect(await closeCode(url, 'https://blog.example')).toBe(403)
    expect(await closeCode(url, 'not an address')).toBe(403)
    expect(await closeCode(url, 'http://127.0.0.1:3000')).toBe(0) // the app, another port
    expect(await closeCode(url, 'https://app.example.com')).toBe(0) // behind a proxy that keeps the name to itself
    expect(await closeCode(url, 'https://example.com')).toBe(403)
    expect(await closeCode(url)).toBe(0) // no browser
  })
})

describe('in production', () => {
  const ws = server('echo', 'production')

  it('echo mode wants a login too', async () => {
    expect(await closeCode(`ws://127.0.0.1:${ws.port()}/ws?userId=somebody`)).toBe(4401)
  })
})

describe('signed in', () => {
  const ws = server('echo')

  /** Send one message, return the first answer after the greeting. */
  const ask = (message: string): Promise<{ type: string; payload: { code?: string; action?: string } }> =>
    new Promise((resolve, reject) => {
      const client = new WebSocket(`ws://127.0.0.1:${ws.port()}/ws?userId=u1`)
      client.on('message', (data) => {
        const answer = JSON.parse(String(data))
        if (answer.payload?.requestId === 'connect') return client.send(message)
        resolve(answer)
        client.close()
      })
      client.on('error', reject)
      client.on('close', () => reject(new Error('connection closed')))
    })

  it.each([
    'null',
    '5',
    '[]',
    '{"type":"unsubscribe","payload":5}',
    '{"type":"terminal","payload":{"action":"create","stackId":"s1","cols":{"toString":1,"valueOf":1}}}',
    '{"type":"terminal","payload":{"action":"input","sessionId":"s","data":5}}',
  ])('refuses %s', async (message) => {
    await expect(ask(message)).resolves.toMatchObject({ type: 'error', payload: { code: 'INVALID_MESSAGE' } })
    expect(await ws.alive()).toBe(true)
  })

  it('survives a message without a payload', async () => {
    await expect(ask('{"type":"unsubscribe"}')).resolves.toMatchObject({ type: 'error' })
    expect(await ws.alive()).toBe(true)
  })

  it('still answers a ping and opens a terminal', async () => {
    await expect(ask('{"type":"ping"}')).resolves.toMatchObject({ type: 'pong' })
    await expect(
      ask('{"type":"terminal","payload":{"action":"create","stackId":"s1","serviceSlug":"db","cols":80,"rows":24},"timestamp":1}'),
    ).resolves.toMatchObject({ type: 'terminal', payload: { action: 'create' } })
  })
})
