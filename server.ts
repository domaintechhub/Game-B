import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Strict input schemas for WebSocket messages
const JoinRoomSchema = z.object({
  type: z.literal('room:join'),
  roomId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_\-:]+$/),
  displayName: z.string().trim().min(1).max(40),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const ChatSendSchema = z.object({
  type: z.literal('chat:send'),
  text: z.string().trim().min(1).max(240),
});

const PingSendSchema = z.object({
  type: z.literal('ping:send'),
  gridX: z.number().int().min(0).max(40),
  gridZ: z.number().int().min(0).max(40),
});

const ClientMessageSchema = z.discriminatedUnion('type', [
  JoinRoomSchema,
  ChatSendSchema,
  PingSendSchema,
]);

interface PresenceClient {
  id: string;
  ws: WebSocket;
  roomId: string;
  displayName: string;
  accentColor: string;
  lastMessageAt: number;
}

interface ChatRecord {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  accentColor: string;
  text: string;
  timestamp: number;
}

const clients = new Map<string, PresenceClient>();
const rooms = new Map<string, Set<string>>();
const chatHistory: ChatRecord[] = [];
const MAX_CHAT_HISTORY = 40;

function sanitizeText(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

function getRoomMembers(roomId: string) {
  const ids = rooms.get(roomId);
  if (!ids) return [];
  const members: Array<{ id: string; displayName: string; accentColor: string }> = [];
  for (const id of ids) {
    const c = clients.get(id);
    if (c) {
      members.push({
        id: c.id,
        displayName: c.displayName,
        accentColor: c.accentColor,
      });
    }
  }
  return members;
}

function broadcastToRoom(roomId: string, payload: unknown, excludeId?: string) {
  const ids = rooms.get(roomId);
  if (!ids) return;
  const serialized = JSON.stringify(payload);
  for (const id of ids) {
    if (id === excludeId) continue;
    const c = clients.get(id);
    if (c && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(serialized);
    }
  }
}

function broadcastAll(payload: unknown) {
  const serialized = JSON.stringify(payload);
  for (const c of clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(serialized);
    }
  }
}

function removeClientFromRoom(client: PresenceClient) {
  const prevRoom = client.roomId;
  if (!prevRoom) return;
  const set = rooms.get(prevRoom);
  if (set) {
    set.delete(client.id);
    if (set.size === 0) {
      rooms.delete(prevRoom);
    } else {
      broadcastToRoom(prevRoom, {
        type: 'presence:state',
        roomId: prevRoom,
        members: getRoomMembers(prevRoom),
        totalOnline: clients.size,
      });
    }
  }
  client.roomId = '';
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      onlineRulers: clients.size,
      activeRooms: rooms.size,
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const active: Array<{ roomId: string; count: number }> = [];
    for (const [roomId, set] of rooms.entries()) {
      if (set.size > 0) {
        active.push({ roomId, count: set.size });
      }
    }
    res.json({
      totalOnline: clients.size,
      rooms: active.slice(0, 50),
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 16 * 1024,
  });

  wss.on('connection', (ws) => {
    const clientId = crypto.randomUUID();
    const client: PresenceClient = {
      id: clientId,
      ws,
      roomId: '',
      displayName: 'Ruler',
      accentColor: '#D4A24C',
      lastMessageAt: 0,
    };
    clients.set(clientId, client);

    ws.send(
      JSON.stringify({
        type: 'welcome',
        clientId,
        totalOnline: clients.size,
        recentChat: chatHistory.slice(-20),
      }),
    );

    ws.on('message', (raw) => {
      const now = Date.now();
      if (now - client.lastMessageAt < 120) {
        return; // basic burst throttle
      }
      client.lastMessageAt = now;

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const result = ClientMessageSchema.safeParse(parsedJson);
      if (!result.success) {
        return;
      }
      const msg = result.data;

      if (msg.type === 'room:join') {
        removeClientFromRoom(client);
        client.roomId = msg.roomId;
        client.displayName = sanitizeText(msg.displayName) || 'Ruler';
        client.accentColor = msg.accentColor || '#D4A24C';

        let set = rooms.get(client.roomId);
        if (!set) {
          set = new Set<string>();
          rooms.set(client.roomId, set);
        }
        set.add(client.id);

        broadcastToRoom(client.roomId, {
          type: 'presence:state',
          roomId: client.roomId,
          members: getRoomMembers(client.roomId),
          totalOnline: clients.size,
        });
        return;
      }

      if (msg.type === 'chat:send') {
        const cleanText = sanitizeText(msg.text);
        if (!cleanText) return;
        const entry: ChatRecord = {
          id: crypto.randomUUID(),
          roomId: client.roomId || 'global',
          senderId: client.id,
          senderName: client.displayName,
          accentColor: client.accentColor,
          text: cleanText,
          timestamp: Date.now(),
        };
        chatHistory.push(entry);
        if (chatHistory.length > MAX_CHAT_HISTORY) {
          chatHistory.shift();
        }
        broadcastAll({
          type: 'chat:message',
          message: entry,
        });
        return;
      }

      if (msg.type === 'ping:send' && client.roomId) {
        broadcastToRoom(
          client.roomId,
          {
            type: 'ping:received',
            senderId: client.id,
            senderName: client.displayName,
            accentColor: client.accentColor,
            gridX: msg.gridX,
            gridZ: msg.gridZ,
            timestamp: Date.now(),
          },
          client.id,
        );
      }
    });

    ws.on('close', () => {
      clients.delete(clientId);
      removeClientFromRoom(client);
    });

    ws.on('error', () => {
      clients.delete(clientId);
      removeClientFromRoom(client);
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Universal King server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Universal King server:', err);
  process.exit(1);
});
