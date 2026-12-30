export interface PresenceMember {
  id: string;
  displayName: string;
  accentColor: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  accentColor: string;
  text: string;
  timestamp: number;
}

export interface PingEvent {
  senderId: string;
  senderName: string;
  accentColor: string;
  gridX: number;
  gridZ: number;
  timestamp: number;
}

interface MultiplayerCallbacks {
  onWelcome?: (data: { clientId: string; totalOnline: number; recentChat: ChatMessage[] }) => void;
  onPresence?: (data: { roomId: string; members: PresenceMember[]; totalOnline: number }) => void;
  onChat?: (msg: ChatMessage) => void;
  onPing?: (ping: PingEvent) => void;
  onStatus?: (connected: boolean) => void;
}

class MultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private callbacks: MultiplayerCallbacks = {};
  private roomId = 'global';
  private displayName = 'Ruler';
  private accentColor = '#D4A24C';
  private closedManually = false;

  connect(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
    this.closedManually = false;
    this.openSocket();
  }

  private openSocket() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        this.callbacks.onStatus?.(true);
        this.sendJoin();
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(String(event.data));
          if (data.type === 'welcome') {
            this.callbacks.onWelcome?.({
              clientId: data.clientId,
              totalOnline: data.totalOnline,
              recentChat: Array.isArray(data.recentChat) ? data.recentChat : [],
            });
          } else if (data.type === 'presence:state') {
            this.callbacks.onPresence?.({
              roomId: data.roomId,
              members: Array.isArray(data.members) ? data.members : [],
              totalOnline: data.totalOnline ?? 0,
            });
          } else if (data.type === 'chat:message' && data.message) {
            this.callbacks.onChat?.(data.message);
          } else if (data.type === 'ping:received') {
            this.callbacks.onPing?.(data);
          }
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = () => {
        this.callbacks.onStatus?.(false);
        this.ws = null;
        if (!this.closedManually) {
          this.reconnectTimer = window.setTimeout(() => this.openSocket(), 3500);
        }
      };

      socket.onerror = () => {
        socket.close();
      };
    } catch {
      this.callbacks.onStatus?.(false);
    }
  }

  joinRoom(roomId: string, displayName: string, accentColor = '#D4A24C') {
    this.roomId = roomId.replace(/[^a-zA-Z0-9_\-:]/g, '_').slice(0, 120) || 'global';
    this.displayName = displayName.trim().slice(0, 40) || 'Ruler';
    this.accentColor = /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : '#D4A24C';
    this.sendJoin();
  }

  private sendJoin() {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'room:join',
          roomId: this.roomId,
          displayName: this.displayName,
          accentColor: this.accentColor,
        }),
      );
    }
  }

  sendChat(text: string) {
    const clean = text.trim().slice(0, 240);
    if (!clean || this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type: 'chat:send', text: clean }));
    return true;
  }

  sendPing(gridX: number, gridZ: number) {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'ping:send',
        gridX: Math.round(gridX),
        gridZ: Math.round(gridZ),
      }),
    );
  }

  disconnect() {
    this.closedManually = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export const multiplayerClient = new MultiplayerClient();
