'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { Card, CardContent } from '@/components/ui/card'
import { LogViewer, type LogEntry } from '@/components/logs/log-viewer'
import { useT } from '@/lib/i18n/client'
import type { MessageKey } from '@/lib/i18n/messages'

const WS_BASE = process.env.NEXT_PUBLIC_WS_URL ?? 'ws://localhost:3001'
const MAX_LINES = 1000
const RETRY_MS = 3000
const NO_PLACE_RETRY_MS = 30_000 // the places of connections that vanished come free within a minute

/** Why nothing comes, by the server's error code. */
const PROBLEMS: Record<string, MessageKey> = {
  PLAN_LIMIT: 'ops.logsPlan',
  TOO_MANY_STREAMS: 'ops.logsTooMany',
  DOCKER_UNAVAILABLE: 'ops.logsNoDocker',
}

export default function StackLogsPage() {
  const t = useT()
  const stackId = useParams().stackId as string
  const { data: session } = useSession()
  const userId = (session?.user as { id?: string } | undefined)?.id

  const [logs, setLogs] = useState<LogEntry[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [state, setState] = useState<MessageKey>('ops.logsConnecting')

  useEffect(() => {
    if (!userId || !stackId) return
    let ws: WebSocket
    let retry: ReturnType<typeof setTimeout>

    const connect = (): void => {
      ws = new WebSocket(`${WS_BASE}/ws?userId=${encodeURIComponent(userId)}`)

      ws.onopen = () => {
        setLogs([]) // the server begins with the last lines again
        ws.send(JSON.stringify({ type: 'subscribe', payload: { channel: 'logs', stackId }, timestamp: Date.now() }))
      }

      ws.onmessage = ({ data }) => {
        const { type, payload } = JSON.parse(data)
        if (type === 'logs') {
          setIsStreaming(payload.containers > 0)
          setState(payload.containers > 0 ? 'ops.logsNoOutputYet' : 'ops.logsNoContainers')
          setLogs((before) => [
            ...before,
            ...payload.entries.map((entry: LogEntry) => ({ ...entry, timestamp: new Date(entry.timestamp) })),
          ].slice(-MAX_LINES))
        } else if (type === 'error') {
          setIsStreaming(false)
          setState(PROBLEMS[payload.code] ?? 'ops.logsUnavailable')
          if (payload.code === 'TOO_MANY_STREAMS') retry = setTimeout(() => ws.close(), NO_PLACE_RETRY_MS)
        }
      }

      ws.onclose = ({ code }) => {
        setIsStreaming(false)
        if (code === 4401) return setState('ops.logsSignedOut')
        setState('ops.logsUnreachable')
        retry = setTimeout(connect, RETRY_MS)
      }
    }
    connect()

    return () => {
      clearTimeout(retry)
      ws.onclose = null
      ws.close()
      setIsStreaming(false)
    }
  }, [userId, stackId])

  const handleClear = useCallback(() => setLogs([]), [])

  return (
    <div className="flex h-full flex-col space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t('ops.tabLogs')}</h2>
        <p className="text-muted-foreground">
          {t('ops.logsSubtitle')}
        </p>
      </div>

      <Card className="overflow-hidden">
        <CardContent className="h-[560px] p-0">
          <LogViewer
            logs={logs}
            isStreaming={isStreaming}
            emptyText={t(state)}
            onClear={handleClear}
          />
        </CardContent>
      </Card>
    </div>
  )
}
