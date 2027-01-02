/**
 * WebSocket Server
 * Main WebSocket server setup with authentication and message routing
 */

import { WebSocket, WebSocketServer } from 'ws';
import type { IncomingMessage } from 'http';
import { z } from 'zod';
import type { 
  WSMessage, 
  SubscribePayload, 
  UnsubscribePayload, 
  TerminalCreatePayload,
  TerminalInputPayload,
  TerminalResizePayload,
  ClientState,
  ErrorPayload,
  AckPayload,
} from './types';

// Import handlers
import { subscribeToLogs, unsubscribeFromLogs, openLogStreams } from './handlers/logs';

import {
  createSession,
  handleInput,
  handleResize,
  getSession,
  closeSession,
  cleanupClientTerminals,
  startSessionCleanup,
  stopSessionCleanup,
  getSessionStats,
} from './handlers/terminal';

import {
  subscribeToStatus,
  unsubscribeFromStatus,
  cleanupClientStatus,
  getSubscriptionStats,
} from './handlers/status';

import { isBillingEnabled } from '@/lib/plans';
import { effectivePlan } from '@/lib/billing/enforcement';

// Everything a client may send, as one flat payload: each handler reads what it
// needs. Terminal data and sizes end up in the docker stream and its URL, where a
// wrong type throws outside every handler and would end the process for all.
const text = z.string().max(256);
const size = z.number().int().min(1).max(1000);
const ClientMessage = z.object({
  type: text,
  requestId: text.optional(),
  payload: z
    .object({
      channel: text,
      action: text,
      stackId: text,
      sessionId: text,
      containerId: text,
      serviceSlug: text,
      command: text,
      data: z.string(),
      cols: size,
      rows: size,
    })
    .partial()
    .default({}),
});

// Client state management
const clients = new Map<WebSocket, ClientState>();

// Lazy Prisma — only the logs/status ownership check and the plan-capability
// gate need the DB; keep it off the module load path (echo/self-host setups).
let prismaClient: import('@prisma/client').PrismaClient | undefined;
async function getPrisma(): Promise<import('@prisma/client').PrismaClient> {
  if (!prismaClient) {
    const { PrismaClient } = await import('@prisma/client');
    prismaClient = new PrismaClient();
  }
  return prismaClient;
}

/**
 * Log/status subscriptions stream a stack's operational data, so the subscriber
 * must own the stack — the same gate the terminal channel enforces. Without
 * this, any authenticated user could subscribe to another user's stackId and
 * receive its logs/status (cross-tenant IDOR).
 */
export async function authorizeStackSubscription(stackId: string, userId: string): Promise<boolean> {
  if (!stackId || !userId) return false;
  const prisma = await getPrisma();
  const stack = await prisma.stacks.findUnique({ where: { id: stackId }, select: { userId: true } });
  return !!stack && stack.userId === userId;
}

/**
 * Live logs + terminal are a Pro capability — mirror the tRPC gate on the WS
 * side (WS bypasses tRPC). Self-host (billing off) is always allowed and never
 * reads the plan.
 */
async function wsCanStream(userId: string): Promise<boolean> {
  if (!isBillingEnabled()) return true;
  const { limits } = await effectivePlan(await getPrisma(), userId);
  return limits.deploy;
}

/** More than any page needs; listeners are shared by everyone on this server. */
const MAX_SUBSCRIPTIONS = 50;
const subscriptionKey = (channel: string, stackId?: string): string => `${channel}:${stackId}`;

/** Only the connection that opened a terminal may close it. */
function closeOwnSession(ws: WebSocket, sessionId: string): void {
  if (getSession(sessionId)?.client === ws) closeSession(sessionId);
}

// Heartbeat interval
const HEARTBEAT_INTERVAL_MS = 30000;
const HEARTBEAT_TIMEOUT_MS = 35000;

let heartbeatInterval: NodeJS.Timeout | null = null;

/**
 * Initialize WebSocket server
 */
export function createWSServer(options?: { port?: number }): WebSocketServer {
  const wss = new WebSocketServer({ 
    noServer: true,
    clientTracking: true,
    maxPayload: 1024 * 1024, // the default is 100 MiB per message
  });

  wss.on('connection', handleConnection);
  wss.on('error', (error) => {
    console.error('[WS] Server error:', error);
  });

  // Start heartbeat and cleanup intervals
  startHeartbeat(wss);
  startSessionCleanup();

  console.log('[WS] WebSocket server initialized');
  
  return wss;
}

/**
 * Handle WebSocket upgrade request
 */
export function handleUpgrade(
  wss: WebSocketServer,
  request: IncomingMessage,
  socket: unknown,
  head: Buffer,
  userId?: string,
  stillSignedIn?: () => Promise<boolean>
): void {
  // Verify authentication
  if (!userId) {
    console.warn('[WS] Unauthorized connection attempt');
    (socket as unknown as { destroy: () => void }).destroy();
    return;
  }

  wss.handleUpgrade(request, socket as never, head, (ws) => {
    // Initialize client state
    const state: ClientState = {
      userId,
      authenticated: true,
      subscriptions: new Set(),
      lastActivity: new Date(),
      stillSignedIn,
    };
    clients.set(ws, state);
    
    wss.emit('connection', ws, request);
  });
}

/**
 * Handle new WebSocket connection
 */
function handleConnection(ws: WebSocket, _request: IncomingMessage): void {
  console.log('[WS] Client connected');

  ws.on('message', (data) => {
    try {
      handleMessage(ws, data);
    } catch (error) {
      console.error('[WS] Error handling message:', error);
      sendError(ws, 'INTERNAL_ERROR', 'Message could not be handled');
    }
  });
  ws.on('close', () => handleDisconnect(ws));
  ws.on('error', (error) => {
    console.error('[WS] Client error:', error);
  });
  ws.on('pong', () => {
    const state = clients.get(ws);
    if (state) {
      state.lastActivity = new Date();
    }
  });

  // Send welcome message
  sendMessage(ws, {
    type: 'ack',
    payload: {
      requestId: 'connect',
      success: true,
      message: 'Connected to WebSocket server',
    },
    timestamp: Date.now(),
  });
}

/**
 * Handle incoming WebSocket message
 */
function handleMessage(ws: WebSocket, data: unknown): void {
  const state = clients.get(ws);
  if (!state) {
    sendError(ws, 'NOT_CONNECTED', 'Client state not found');
    return;
  }

  state.lastActivity = new Date();

  let json: unknown;
  try {
    const dataStr = typeof data === 'string' ? data : Buffer.isBuffer(data) ? data.toString() : String(data);
    json = JSON.parse(dataStr);
  } catch {
    sendError(ws, 'INVALID_JSON', 'Invalid JSON message');
    return;
  }

  const parsed = ClientMessage.safeParse(json);
  if (!parsed.success) {
    sendError(ws, 'INVALID_MESSAGE', 'Message has an unknown shape');
    return;
  }
  const message = parsed.data as WSMessage;

  // Route message to appropriate handler
  switch (message.type) {
    case 'ping':
      handlePing(ws, message);
      break;

    case 'subscribe':
      void handleSubscribe(ws, state, message.payload as SubscribePayload, message.requestId);
      break;

    case 'unsubscribe':
      handleUnsubscribe(ws, state, message.payload as UnsubscribePayload, message.requestId);
      break;

    case 'terminal':
      void handleTerminalMessage(ws, state, message.payload as unknown);
      break;

    default:
      sendError(ws, 'UNKNOWN_MESSAGE_TYPE', `Unknown message type: ${message.type}`);
  }
}

/**
 * Handle ping message
 */
function handlePing(ws: WebSocket, message: WSMessage): void {
  sendMessage(ws, {
    type: 'pong',
    payload: {},
    timestamp: Date.now(),
    requestId: message.requestId,
  });
}

/**
 * Handle subscribe message
 */
async function handleSubscribe(
  ws: WebSocket,
  state: ClientState,
  payload: SubscribePayload,
  requestId?: string
): Promise<void> {
  const { channel, stackId } = payload;

  if (!stackId && channel !== 'terminal') {
    sendError(ws, 'MISSING_STACK_ID', 'Stack ID required for subscription');
    return;
  }

  // logs/status stream a stack's operational data — enforce stack ownership
  // (parity with the terminal channel; without it this was a cross-tenant IDOR).
  if (channel === 'logs' || channel === 'status') {
    const allowed = await authorizeStackSubscription(stackId!, state.userId);
    if (!allowed) {
      sendError(ws, 'FORBIDDEN', 'Not your stack');
      return;
    }
  }

  // Plan gate: live logs are a Pro capability (mirrors the tRPC gate).
  if (channel === 'logs' && !(await wsCanStream(state.userId))) {
    sendError(ws, 'PLAN_LIMIT', 'Live logs are a Pro feature.');
    return;
  }

  // The client may have left during the checks, then its cleanup is already over
  if (clients.get(ws) !== state) return;

  const key = subscriptionKey(channel, stackId);
  if (state.subscriptions.size >= MAX_SUBSCRIPTIONS && !state.subscriptions.has(key)) {
    sendError(ws, 'TOO_MANY_SUBSCRIPTIONS', `No more than ${MAX_SUBSCRIPTIONS} subscriptions per connection`);
    return;
  }

  switch (channel) {
    case 'logs': {
      const refused = subscribeToLogs(ws, stackId!, state.userId);
      if (refused) {
        sendError(ws, 'TOO_MANY_STREAMS', refused);
        return;
      }
      state.subscriptions.add(key);
      break;
    }

    case 'status':
      subscribeToStatus(ws, stackId!);
      state.subscriptions.add(key);
      break;

    case 'terminal':
      // Terminal subscriptions are handled via terminal messages
      break;

    default:
      sendError(ws, 'UNKNOWN_CHANNEL', `Unknown channel: ${channel}`);
      return;
  }

  sendAck(ws, requestId, true, `Subscribed to ${channel}`);
}

/**
 * Handle unsubscribe message
 */
function handleUnsubscribe(
  ws: WebSocket,
  state: ClientState,
  payload: UnsubscribePayload,
  requestId?: string
): void {
  const { channel, stackId, sessionId } = payload;

  switch (channel) {
    case 'logs':
      if (stackId) {
        unsubscribeFromLogs(ws, stackId);
        state.subscriptions.delete(subscriptionKey(channel, stackId));
      }
      break;

    case 'status':
      if (stackId) {
        unsubscribeFromStatus(ws, stackId);
        state.subscriptions.delete(subscriptionKey(channel, stackId));
      }
      break;

    case 'terminal':
      if (sessionId) {
        closeOwnSession(ws, sessionId);
      }
      break;

    default:
      sendError(ws, 'UNKNOWN_CHANNEL', `Unknown channel: ${channel}`);
      return;
  }

  sendAck(ws, requestId, true, `Unsubscribed from ${channel}`);
}

/**
 * Handle terminal-specific messages
 */
async function handleTerminalMessage(
  ws: WebSocket,
  state: ClientState,
  payload: unknown
): Promise<void> {
  const termPayload = payload as { action: string } & Record<string, unknown>;

  switch (termPayload.action) {
    case 'create':
      // Plan gate: the terminal is a Pro capability (mirrors the tRPC gate).
      if (!(await wsCanStream(state.userId))) {
        sendError(ws, 'PLAN_LIMIT', 'The terminal is a Pro feature.');
        break;
      }
      if (clients.get(ws) !== state) break; // left during the check
      createSession(ws, state.userId, termPayload as unknown as TerminalCreatePayload);
      break;

    case 'input':
      handleInput(ws, { data: '', ...termPayload } as unknown as TerminalInputPayload);
      break;

    case 'resize':
      handleResize(ws, termPayload as unknown as TerminalResizePayload);
      break;

    case 'close':
      if (termPayload.sessionId) {
        closeOwnSession(ws, termPayload.sessionId as string);
      }
      break;

    default:
      sendError(ws, 'UNKNOWN_ACTION', `Unknown terminal action: ${termPayload.action}`);
  }
}

/**
 * Handle client disconnect
 */
function handleDisconnect(ws: WebSocket): void {
  console.log('[WS] Client disconnected');

  // Clean up all subscriptions
  unsubscribeFromLogs(ws);
  cleanupClientTerminals(ws);
  cleanupClientStatus(ws);

  // Remove client state
  clients.delete(ws);
}

/**
 * Start heartbeat interval
 */
function startHeartbeat(wss: WebSocketServer): void {
  if (heartbeatInterval) return;

  heartbeatInterval = setInterval(() => {
    const now = Date.now();

    for (const ws of wss.clients) {
      const state = clients.get(ws);
      
      // Check if client is responsive
      if (state && now - state.lastActivity.getTime() > HEARTBEAT_TIMEOUT_MS) {
        console.log('[WS] Client timed out, terminating');
        ws.terminate();
        continue;
      }

      // A login can end while its connection stays open (new password, account gone).
      void state?.stillSignedIn?.().then((ok) => {
        if (!ok) ws.terminate();
      }).catch((error) => console.error('[WS] Session check failed:', error));

      // Send ping
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }
  }, HEARTBEAT_INTERVAL_MS);
}

/**
 * Stop heartbeat interval
 */
function stopHeartbeat(): void {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
}

/**
 * Send message to client
 */
function sendMessage(ws: WebSocket, message: WSMessage): void {
  if (ws.readyState !== WebSocket.OPEN) return;

  try {
    ws.send(JSON.stringify(message));
  } catch (error) {
    console.error('[WS] Error sending message:', error);
  }
}

/**
 * Send error to client
 */
function sendError(ws: WebSocket, code: string, message: string): void {
  const errorMessage: WSMessage<ErrorPayload> = {
    type: 'error',
    payload: { code, message },
    timestamp: Date.now(),
  };
  sendMessage(ws, errorMessage);
}

/**
 * Send acknowledgment to client
 */
function sendAck(ws: WebSocket, requestId?: string, success: boolean = true, message?: string): void {
  if (!requestId) return;

  const ackMessage: WSMessage<AckPayload> = {
    type: 'ack',
    payload: { requestId, success, message },
    timestamp: Date.now(),
  };
  sendMessage(ws, ackMessage);
}

/**
 * Get server statistics
 */
export function getServerStats(): {
  clients: number;
  logs: number;
  terminal: { total: number; byStack: Record<string, number> };
  status: { total: number; byStack: Record<string, number>; cacheSize: number };
} {
  return {
    clients: clients.size,
    logs: openLogStreams(),
    terminal: getSessionStats(),
    status: getSubscriptionStats(),
  };
}

/**
 * Shutdown WebSocket server
 */
export function shutdownWSServer(wss: WebSocketServer): void {
  console.log('[WS] Shutting down WebSocket server');

  // Stop intervals
  stopHeartbeat();
  stopSessionCleanup();

  // Close all connections
  for (const ws of wss.clients) {
    ws.close(1001, 'Server shutting down');
  }

  wss.close();
}

// Re-export handlers for external use
export {
  createSession as createTerminalSession,
  sendOutput as sendTerminalOutput,
  closeSession as closeTerminalSession,
  terminalEmitter,
} from './handlers/terminal';

export {
  updateHealthStatus,
  updateDeploymentStatus,
  updateServiceStatus,
  broadcastStatus,
} from './handlers/status';

// Re-export types
export * from './types';
