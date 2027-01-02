import { act, render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('next/navigation', () => ({ useParams: () => ({ stackId: 's1' }) }))
const login = vi.hoisted(() => ({ session: { user: { id: 'u1' } } as object | null }))
vi.mock('next-auth/react', () => ({ useSession: () => ({ data: login.session }) }))

import StackLogsPage from '../logs/page'

class FakeSocket {
  static all: FakeSocket[] = []
  sent: any[] = []
  onopen?: () => void
  onmessage?: (event: { data: string }) => void
  onclose?: (event: { code: number }) => void
  constructor(readonly url: string) { FakeSocket.all.push(this) }
  send(data: string): void { this.sent.push(JSON.parse(data)) }
  close(): void { this.onclose?.({ code: 1000 }) }
}
const socket = (): FakeSocket => FakeSocket.all.at(-1)!
const get = (type: string, payload: object): void => act(() => socket().onmessage?.({ data: JSON.stringify({ type, payload }) }))
const line = (id: string, message: string, source = 'db'): object =>
  ({ id, message, source, level: 'info', timestamp: '2027-01-02T10:00:01.123456789Z' })

describe('StackLogsPage', () => {
  let page: ReturnType<typeof render>
  beforeEach(() => {
    vi.useFakeTimers()
    FakeSocket.all = []
    vi.stubGlobal('WebSocket', FakeSocket)
    // Served in the home network without HTTPS, browsers do not have this one
    vi.stubGlobal('crypto', { ...crypto, randomUUID: undefined })
    login.session = { user: { id: 'u1' } }
    page = render(<StackLogsPage />)
    act(() => socket().onopen?.())
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('shows what the containers write', () => {
    expect(socket().sent).toMatchObject([{ type: 'subscribe', payload: { channel: 'logs', stackId: 's1' } }])
    get('logs', { containers: 2, entries: [line('1', 'ready to accept connections'), line('2', 'GET /', 'web')] })
    expect(screen.getByText('ready to accept connections')).toBeInTheDocument()
    expect(screen.getByText('[web]')).toBeInTheDocument()
    expect(screen.getAllByText('10:00:01.123')).toHaveLength(2)
    expect(screen.getByText('Live')).toBeInTheDocument()
  })

  it('says why it is empty', () => {
    get('logs', { containers: 0, entries: [] })
    expect(screen.getByText(/no containers of this stack/i)).toBeInTheDocument()
    expect(screen.queryByText('Live')).toBeNull()
    get('logs', { containers: 1, entries: [] })
    expect(screen.getByText(/have not written anything/i)).toBeInTheDocument()
    get('error', { code: 'PLAN_LIMIT', message: 'x' })
    expect(screen.getByText(/pro plan/i)).toBeInTheDocument()
  })

  it('connects again when the server was away, and starts over', () => {
    get('logs', { containers: 1, entries: [line('1', 'before')] })
    act(() => socket().onclose?.({ code: 1006 }))
    expect(screen.queryByText('Live')).toBeNull()
    act(() => { vi.advanceTimersByTime(3000) })
    expect(FakeSocket.all).toHaveLength(2)
    act(() => socket().onopen?.())
    get('logs', { containers: 1, entries: [line('1', 'after')] })
    expect(screen.queryByText('before')).toBeNull()
    expect(screen.getByText('after')).toBeInTheDocument()
  })

  // The places of connections that vanished come free after a while
  it('asks again when there was no place', () => {
    get('error', { code: 'TOO_MANY_STREAMS', message: 'x' })
    expect(screen.getByText(/too many open log pages/i)).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(40_000) })
    expect(FakeSocket.all.length).toBeGreaterThan(1)
  })

  it('is not live any more after signing out in another tab', () => {
    get('logs', { containers: 1, entries: [line('1', 'hello')] })
    login.session = null
    page.rerender(<StackLogsPage />)
    expect(screen.queryByText('Live')).toBeNull()
  })

  it('does not go on asking once signed out', () => {
    act(() => socket().onclose?.({ code: 4401 }))
    act(() => { vi.advanceTimersByTime(60_000) })
    expect(FakeSocket.all).toHaveLength(1)
    expect(screen.getByText(/sign in again/i)).toBeInTheDocument()
  })
})
