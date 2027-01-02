/**
 * What the containers of a stack write, live. Read from the Docker API like the
 * terminal does it: an open page costs one connection per container, no process.
 */
import http, { type ClientRequest, type IncomingMessage } from 'http';
import { WebSocket } from 'ws';
import { sanitizeProjectName } from '@/lib/deploy/compose-executor';
import type { LogEntry, LogLevel, LogsPayload, WSMessage } from '../types';

const TAIL = 200; // lines per container to begin with
const MAX_LINE = 16_384; // Docker cuts longer ones at the same place
const FLUSH_SIZE = 256_000; // characters, whatever comes first: this or the timer
const MAX_STREAMS = 50;
const MAX_PER_USER = 5;
/** Waiting times, shorter in the tests. */
export const timing = { rescanMs: 3000, flushMs: 200, answerMs: 10_000 };

interface Stream {
  client: WebSocket;
  stackId: string;
  userId: string;
  stop: () => void;
}
const streams = new Set<Stream>();
export const openLogStreams = (): number => streams.size;

/** Returns why not, if it may not. Ownership is checked before. */
export function subscribeToLogs(client: WebSocket, stackId: string, userId: string): string | undefined {
  const all = [...streams];
  if (all.some((s) => s.client === client && s.stackId === stackId)) return undefined;
  if (all.length >= MAX_STREAMS || all.filter((s) => s.userId === userId).length >= MAX_PER_USER) {
    return 'Too many open log pages';
  }
  streams.add({ client, stackId, userId, stop: follow(client, stackId) });
  return undefined;
}

/** Without a stack: everything of this connection. */
export function unsubscribeFromLogs(client: WebSocket, stackId?: string): void {
  for (const stream of streams) {
    if (stream.client !== client || (stackId && stream.stackId !== stackId)) continue;
    streams.delete(stream);
    stream.stop();
  }
}

function docker(path: string, onAnswer: (answer: IncomingMessage) => void): ClientRequest {
  const { protocol, pathname, hostname, port } = new URL(process.env.DOCKER_HOST || 'unix:///var/run/docker.sock');
  return http.get({ ...(protocol === 'unix:' ? { socketPath: pathname } : { host: hostname, port }), path }, onAnswer);
}

/** The containers compose made for a project, running or not. */
function containersOf(project: string): Promise<Array<{ Id: string; Labels: Record<string, string> }>> {
  // The second label is on containers only. The first one also on images built by compose.
  const label = [`com.docker.compose.project=${project}`, 'com.docker.compose.oneoff=False'];
  return new Promise((resolve, reject) => {
    const request = docker(`/containers/json?all=1&filters=${encodeURIComponent(JSON.stringify({ label }))}`, (answer) => {
      let body = '';
      answer.setEncoding('utf8').on('error', reject).on('data', (text) => { body += text; }).on('end', () => {
        if (answer.statusCode !== 200) return reject(new Error(`Docker answered ${answer.statusCode}`));
        try { resolve(JSON.parse(body)); } catch (error) { reject(error); }
      });
    });
    request.on('error', reject);
    request.setTimeout(timing.answerMs, () => request.destroy(new Error('Docker does not answer')));
  });
}

/** A nanosecond after a line, the way `since` wants it. By our own clock, lines a slow page had not read yet would be skipped. */
function after(timestamp: string): string {
  const [, second, nanos, zone] = /^(\S{19})\.(\d{9})(\S+)$/.exec(timestamp) ?? [];
  const [whole, rest] = [Date.parse(second + zone) / 1000, Number(nanos) + 1];
  return rest < 1e9 ? `${whole}.${String(rest).padStart(9, '0')}` : `${whole + 1}.000000000`;
}

// ponytail: guessed from the words, every image has a format of its own
function levelOf(message: string): LogLevel {
  const text = /\blevel["']?\s*[=:]\s*["']?(\w+)/i.exec(message)?.[1] ?? message;
  if (/\b(error|err|fatal|panic|critical|exception)\b/i.test(text)) return 'error';
  if (/\bwarn(ing)?\b/i.test(text)) return 'warn';
  return /\b(debug|trace)\b/i.test(text) ? 'debug' : 'info';
}

function follow(client: WebSocket, stackId: string): () => void {
  const project = sanitizeProjectName(stackId);
  const requests = new Map<string, ClientRequest>(); // per container
  const logs = new Set<IncomingMessage>();
  const lastLine = new Map<string, string>(); // per container: when it was written
  let pending: LogEntry[] = [];
  let size = 0;
  let count = 0;
  let containers = -1; // none told yet
  let dockerAway = false;
  let stopped = false;
  let flushTimer: NodeJS.Timeout | undefined;
  let scanTimer: NodeJS.Timeout | undefined;

  const send = (message: WSMessage, then?: () => void): void => {
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify({ ...message, timestamp: Date.now() }), then);
  };

  const flush = (): void => {
    clearTimeout(flushTimer);
    flushTimer = undefined;
    // Each container tells its own past first, the page wants one story
    const entries = pending.sort((a, b) => (a.timestamp < b.timestamp ? -1 : Number(a.timestamp > b.timestamp)));
    pending = [];
    size = 0;
    const payload: LogsPayload = { stackId, containers, entries };
    // One message on its way at a time: a slow page holds Docker back instead of
    // filling the memory here.
    for (const log of logs) log.pause();
    send({ type: 'logs', payload }, () => { for (const log of logs) log.resume(); });
  };
  const flushSoon = (): void => { flushTimer ??= setTimeout(flush, timing.flushMs); };

  const add = (source: string, timestamp: string, text: string): void => {
    const message = text.replace(/\x1b\[[\d;?]*[a-zA-Z]/g, '').trimEnd().slice(0, MAX_LINE);
    if (!message) return;
    pending.push({ id: String(++count), stackId, source, level: levelOf(message), message, timestamp });
    size += message.length;
    if (size > FLUSH_SIZE) flush();
    else flushSoon();
  };

  const read = (log: IncomingMessage, id: string, source: string): void => {
    let rest = Buffer.alloc(0);
    const pass = (line: string): void => {
      const space = line.indexOf(' ');
      lastLine.set(id, line.slice(0, space));
      add(source, line.slice(0, space), line.slice(space + 1));
    };
    logs.add(log);
    log.on('error', () => undefined); // ends with 'close' like any other
    log.on('close', () => logs.delete(log));
    log.on('data', (chunk: Buffer) => {
      rest = Buffer.concat([rest, chunk]);
      if (rest[0] > 3) { // a container with a terminal: plain text
        const end = rest.lastIndexOf('\n') + 1;
        for (const line of rest.toString('utf8', 0, end).split('\n')) if (line) pass(line);
        rest = rest.subarray(end);
        return;
      }
      // 8 bytes in front of every line: where it was written, and its length
      while (rest.length >= 8) {
        const end = 8 + rest.readUInt32BE(4);
        if (rest.length < end) break;
        const line = rest.toString('utf8', 8, end);
        if (rest[0] === 3) add(source, new Date().toISOString(), line); // Docker itself failed, without a time
        else pass(line);
        rest = rest.subarray(end);
      }
    });
  };

  const scan = async (): Promise<void> => {
    try {
      const found = await containersOf(project);
      if (stopped) return;
      if (dockerAway || found.length !== containers) {
        containers = found.length;
        flushSoon();
      }
      dockerAway = false;
      for (const { Id, Labels } of found) {
        if (requests.has(Id)) continue;
        // Always with `tail`: without it Docker reads the file from its start, every time
        const last = lastLine.get(Id);
        const from = last ? `since=${after(last)}&tail=${TAIL * 5}` : `tail=${TAIL}`;
        const path = `/containers/${Id}/logs?follow=1&stdout=1&stderr=1&timestamps=1&${from}`;
        // Not awaited: older Docker answers only with the first line
        const request = docker(path, (log) => {
          if (log.statusCode === 200) read(log, Id, Labels['com.docker.compose.service']);
          else log.resume(); // gone meanwhile
        });
        requests.set(Id, request);
        request.on('error', () => undefined);
        request.on('close', () => requests.delete(Id));
      }
    } catch (error) {
      if (stopped) return;
      if (!dockerAway) {
        console.warn('[WS:Logs] Docker is not reachable:', error instanceof Error ? error.message : error);
        send({ type: 'error', payload: { code: 'DOCKER_UNAVAILABLE', message: 'Docker is not reachable from the server' } });
      }
      dockerAway = true;
    }
    scanTimer = setTimeout(scan, timing.rescanMs); // new containers after a deploy or a restart
  };
  void scan();

  return () => {
    stopped = true;
    clearTimeout(scanTimer);
    clearTimeout(flushTimer);
    for (const request of requests.values()) request.destroy();
  };
}
