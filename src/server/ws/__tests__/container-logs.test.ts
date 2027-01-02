import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createServer, type Server, type ServerResponse } from 'http'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import type { AddressInfo } from 'net'
import { WebSocket, type WebSocketServer } from 'ws'
import { PrismaClient } from '@prisma/client'
import { createWSServer, handleUpgrade, shutdownWSServer } from '../index'
import { openLogStreams, timing } from '../handlers/logs'

const prisma: any = new PrismaClient()

/** Docker on a real socket: the list by project, and logs it remembers, with `since` and `tail`. */
class FakeDocker {
  readonly dir = mkdtempSync(join(tmpdir(), 'bms-'))
  readonly socket = join(this.dir, 'd.sock')
  containers: Array<{ id: string; project: string; service: string; log: string[] }> = []
  readonly readers = new Map<string, ServerResponse>()
  readonly requests: URL[] = []
  silent = false
  private readonly server: Server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://docker')
    this.requests.push(url)
    if (this.silent) return
    if (url.pathname === '/containers/json') {
      const { label } = JSON.parse(url.searchParams.get('filters')!) as { label: string[] }
      const found = this.containers.filter((c) => label.includes(`com.docker.compose.project=${c.project}`))
      res.end(JSON.stringify(found.map((c) => ({ Id: c.id, Labels: { 'com.docker.compose.service': c.service } }))))
      return
    }
    const id = url.pathname.split('/')[2]
    this.readers.set(id, res)
    res.on('close', () => this.readers.get(id) === res && this.readers.delete(id))
    const [seconds, nanos] = (url.searchParams.get('since') ?? '0.0').split('.')
    const since = `${new Date(Number(seconds) * 1000).toISOString().slice(0, 19)}.${nanos}Z`
    const lines = this.containers.find((c) => c.id === id)!.log.filter((line) => line.split(' ')[0] >= since)
    for (const line of lines.slice(-Number(url.searchParams.get('tail') ?? 0) || 0)) res.write(frame(line))
  })
  start = (): Promise<void> => new Promise((resolve) => this.server.listen(this.socket, resolve))
  /** The container writes, whether somebody reads or not. */
  write(id: string, ...lines: string[]): void {
    this.containers.find((c) => c.id === id)!.log.push(...lines)
    for (const line of lines) this.readers.get(id)?.write(frame(line))
  }
  /** It stops: its log is over for now. */
  async end(id: string): Promise<void> {
    const reader = this.readers.get(id)!
    this.readers.delete(id)
    await new Promise<void>((resolve) => reader.end(resolve))
  }
  stop(): void {
    this.server.closeAllConnections()
    this.server.close()
    rmSync(this.dir, { recursive: true, force: true })
  }
}

/** 8 bytes in front of every line: 1 = stdout, 2 = stderr, and the length. */
function frame(line: string, stream = 1): Buffer {
  const text = Buffer.from(`${line}\n`)
  const head = Buffer.from([stream, 0, 0, 0, 0, 0, 0, 0])
  head.writeUInt32BE(text.length, 4)
  return Buffer.concat([head, text])
}
const at = (second: number): string => `2027-01-02T10:00:${String(second).padStart(2, '0')}.123456789Z`

describe('live container logs', () => {
  let docker: FakeDocker
  let http: Server
  let wss: WebSocketServer
  const pages: WebSocket[] = []

  beforeEach(async () => {
    timing.rescanMs = 30
    timing.flushMs = 5
    await prisma.stacks.deleteMany({})
    for (const [id, userId] of [['s1', 'u1'], ['s2', 'u1'], ['theirs', 'u2']]) {
      await prisma.stacks.create({ data: { id, name: id, slug: id, userId, updatedAt: new Date() } })
    }
    docker = new FakeDocker()
    await docker.start()
    vi.stubEnv('DOCKER_HOST', `unix://${docker.socket}`)
    wss = createWSServer()
    http = createServer().on('upgrade', (req, socket, head) =>
      handleUpgrade(wss, req, socket, head, new URL(req.url!, 'http://x').searchParams.get('as')!),
    )
    await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve))
  })
  afterEach(async () => {
    for (const page of pages.splice(0)) page.terminate()
    await vi.waitFor(() => expect(openLogStreams()).toBe(0))
    shutdownWSServer(wss)
    http.close()
    docker.stop()
    vi.unstubAllEnvs()
  })

  /** An open logs page: what it shows, how many containers it knows, what went wrong. */
  const open = async (stackId = 's1', as = 'u1') => {
    const page = new WebSocket(`ws://127.0.0.1:${(http.address() as AddressInfo).port}/?as=${as}`)
    pages.push(page)
    const seen = { page, lines: [] as string[], entries: [] as any[], containers: undefined as number | undefined, errors: [] as string[] }
    page.on('message', (data) => {
      const { type, payload } = JSON.parse(String(data))
      if (type === 'error') seen.errors.push(payload.code)
      if (type !== 'logs') return
      seen.containers = payload.containers
      seen.entries.push(...payload.entries)
      seen.lines.push(...payload.entries.map((e: any) => `${e.source}: ${e.message}`))
    })
    await new Promise((resolve) => page.once('message', resolve))
    page.send(JSON.stringify({ type: 'subscribe', payload: { channel: 'logs', stackId } }))
    return seen
  }
  const run = (id: string, service: string, log: string[] = [], project = 'bms-s1'): void => {
    docker.containers.push({ id, project, service, log })
  }

  it('shows what the containers wrote, in order, and what they write next', async () => {
    run('a', 'db', [`${at(1)} starting`, `${at(4)} ready`])
    run('b', 'web', [`${at(2)} waiting for db`])
    run('x', 'else', [`${at(3)} not this stack`], 'bms-s2')
    const seen = await open()
    await vi.waitFor(() => expect(seen.lines).toEqual(['db: starting', 'web: waiting for db', 'db: ready']))
    docker.write('b', `${at(5)} GET /`)
    await vi.waitFor(() => expect(seen.lines.at(-1)).toBe('web: GET /'))
    expect(seen.containers).toBe(2)
    expect(new Date(seen.entries[0].timestamp).toISOString()).toBe('2027-01-02T10:00:01.123Z')
    expect(new Set(seen.entries.map((e) => e.id)).size).toBe(4)
  })

  it('reads lines that arrive in pieces, without colours, and guesses their level', async () => {
    run('a', 'db')
    const seen = await open()
    await vi.waitFor(() => expect(docker.readers.has('a')).toBe(true))
    const bytes = Buffer.concat([
      frame(`${at(1)} \x1b[31mERROR\x1b[0m: für alle`, 2),
      frame(`${at(2)} level=info msg="no error found"`),
      frame(`${at(3)} `),
      frame(`${at(4)} WARNING: disk`),
    ])
    for (const byte of bytes) {
      docker.readers.get('a')!.write(Buffer.from([byte]))
      if (byte % 7 === 0) await new Promise((r) => setImmediate(r))
    }
    await vi.waitFor(() => expect(seen.entries.map((e) => [e.level, e.message])).toEqual([
      ['error', 'ERROR: für alle'],
      ['info', 'level=info msg="no error found"'],
      ['warn', 'WARNING: disk'],
    ]))
  })

  it('reads the plain text of a container with a terminal', async () => {
    run('a', 'shell')
    const seen = await open()
    await vi.waitFor(() => expect(docker.readers.has('a')).toBe(true))
    docker.readers.get('a')!.write(`${at(1)} hello\r\n${at(2)} wor`)
    docker.readers.get('a')!.write('ld\r\n')
    await vi.waitFor(() => expect(seen.lines).toEqual(['shell: hello', 'shell: world']))
  })

  it('goes on after a restart, also when the page was open before the deploy', async () => {
    const seen = await open()
    await vi.waitFor(() => expect(seen.containers).toBe(0))
    run('old', 'db', [`${at(1)} first life`])
    await vi.waitFor(() => expect(seen.lines).toEqual(['db: first life']))

    await docker.end('old')
    docker.containers = []
    await vi.waitFor(() => expect(seen.containers).toBe(0))
    run('new', 'db', [`${at(9)} second life`])
    await vi.waitFor(() => expect(seen.lines).toEqual(['db: first life', 'db: second life']))

    // the same container, stopped and started: only what is new, also from before we looked
    await docker.end('new')
    docker.write('new', `${at(10)} last words`, `${at(12)} third life`)
    await vi.waitFor(() => expect(seen.lines.slice(2)).toEqual(['db: last words', 'db: third life']))
  })

  it('reads a stopped container from where it was, not from the start', async () => {
    run('a', 'db', [`${at(1)} one`, `${at(2)} two`])
    const seen = await open()
    await vi.waitFor(() => expect(seen.lines).toHaveLength(2))
    await docker.end('a')
    await vi.waitFor(() => expect(docker.requests.filter((u) => u.searchParams.has('since'))).not.toHaveLength(0))
    const again = docker.requests.filter((u) => u.searchParams.has('since')).at(-1)!.searchParams
    expect(Object.fromEntries(again)).toMatchObject({ since: `${Date.parse('2027-01-02T10:00:02Z') / 1000}.123456790`, tail: '1000' })
    expect(seen.lines).toHaveLength(2)
  })

  it('passes long lines on in full, and an error of Docker itself', async () => {
    run('a', 'db')
    const seen = await open()
    await vi.waitFor(() => expect(docker.readers.has('a')).toBe(true))
    docker.readers.get('a')!.write(Buffer.concat([
      frame(`${at(1)} ${'x'.repeat(16_384)}`),
      frame('error from daemon in stream: log file is damaged', 3),
      frame(`${at(2)} goes on`),
    ]))
    await vi.waitFor(() => expect(seen.entries).toHaveLength(3))
    expect(seen.entries.map((e) => e.message.length).sort((a, b) => b - a)[0]).toBe(16_384)
    expect(seen.lines).toContain('db: error from daemon in stream: log file is damaged')
    for (const entry of seen.entries) expect(new Date(entry.timestamp).getTime()).toBeGreaterThan(0)
  })

  it('gives every open page everything once', async () => {
    run('a', 'db', [`${at(1)} one`])
    const [first, second] = [await open(), await open()]
    await vi.waitFor(() => expect([first.lines, second.lines]).toEqual([['db: one'], ['db: one']]))
  })

  it('belongs to the owner', async () => {
    run('a', 'db', [`${at(1)} secret`], 'bms-theirs')
    const seen = await open('theirs')
    await vi.waitFor(() => expect(seen.errors).toEqual(['FORBIDDEN']))
    expect(docker.requests).toHaveLength(0)
  })

  it('stops reading when the page is closed', async () => {
    run('a', 'db', [`${at(1)} one`])
    const seen = await open()
    await vi.waitFor(() => expect(seen.lines).toHaveLength(1))
    seen.page.close()
    await vi.waitFor(() => expect(docker.readers.size).toBe(0))
    const { length } = docker.requests
    await new Promise((r) => setTimeout(r, 100))
    expect(docker.requests).toHaveLength(length)
  })

  it('allows five open pages per user, a closed one makes room', async () => {
    const seen = []
    for (let i = 0; i < 6; i++) seen.push(await open())
    await vi.waitFor(() => expect(seen[5].errors).toEqual(['TOO_MANY_STREAMS']))
    seen[0].page.close()
    await vi.waitFor(() => expect(openLogStreams()).toBe(4))
    await vi.waitFor(async () => expect((await open()).errors).toEqual([]))
  })

  it('says once when Docker is away, and goes on when it is back', async () => {
    vi.stubEnv('DOCKER_HOST', `unix://${docker.socket}.away`)
    const seen = await open()
    await vi.waitFor(() => expect(seen.errors).toEqual(['DOCKER_UNAVAILABLE']))
    await new Promise((r) => setTimeout(r, 100))
    run('a', 'db', [`${at(1)} back`])
    vi.stubEnv('DOCKER_HOST', `unix://${docker.socket}`)
    await vi.waitFor(() => expect(seen.lines).toEqual(['db: back']))
    expect(seen.errors).toHaveLength(1)

    // away for a moment, nothing else changed: the page still has to hear that it is back
    vi.stubEnv('DOCKER_HOST', `unix://${docker.socket}.away`)
    await vi.waitFor(() => expect(seen.errors).toHaveLength(2))
    seen.containers = undefined
    vi.stubEnv('DOCKER_HOST', `unix://${docker.socket}`)
    await vi.waitFor(() => expect(seen.containers).toBe(1))
  })

  it('does not wait for a Docker that accepts and says nothing', async () => {
    timing.answerMs = 50
    docker.silent = true
    const seen = await open()
    await vi.waitFor(() => expect(seen.errors).toEqual(['DOCKER_UNAVAILABLE']))
  })

  // Otherwise one sleeping laptop fills the memory of the server for everyone
  it('a page that does not read holds the container log back', async () => {
    run('a', 'db')
    const seen = await open()
    await vi.waitFor(() => expect(docker.readers.has('a')).toBe(true))
    seen.page.pause()
    const line = frame(`${at(1)} ${'x'.repeat(8000)}`)
    let written = 0
    const reader = docker.readers.get('a')!
    const pump = (): void => {
      while (written < 200e6) {
        written += line.length
        if (!reader.write(line)) return void reader.once('drain', pump)
      }
    }
    pump()
    await new Promise((r) => setTimeout(r, 700))
    expect(written).toBeLessThan(40e6)
  })
})
