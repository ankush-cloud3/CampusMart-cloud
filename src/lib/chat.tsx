import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api, errorMessage } from './api';

export interface Conversation {
  id: number;
  productId: number | null;
  buyerId: number;
  price: number | null;
  available: number;
  image: string | null;
  title: string;
  peer: string;
  isSeller: boolean;
  preview: string | null;
  updated: string | null;
  unread: number;
}

export interface AvailabilityAlert {
  productId: number;
  title: string;
  status: 'watching' | 'unread' | 'read';
  notifiedAt: string | null;
}

interface Inbox {
  conversations: Conversation[];
  alerts: AvailabilityAlert[];
  alertsError: string;
  revision: number;
  refresh: () => void;
  error: string;
}
const ChatContext = createContext<Inbox | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [error, setError] = useState('');
  const [alerts, setAlerts] = useState<AvailabilityAlert[]>([]);
  const [alertsError, setAlertsError] = useState('');
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);

  useEffect(() => {
    let active = true;
    api<{ conversations: Conversation[] }>('GET', '/api/chat/conversations').then(data => {
      if (active) { setConversations(data.conversations); setError(''); }
    }).catch(e => { if (active) setError(errorMessage(e)); });
    api<{ alerts: AvailabilityAlert[] }>('GET', '/api/availability').then(data => {
      if (active) { setAlerts(data.alerts); setAlertsError(''); }
    }).catch(e => { if (active) setAlertsError(errorMessage(e)); });
    return () => { active = false; };
  }, [revision]);

  useEffect(() => {
    let stopped = false;
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout>;
    const connect = () => {
      const url = new URL('/api/chat/live', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(url);
      socket.onmessage = () => { if (!stopped) refresh(); };
      socket.onclose = () => { if (!stopped) retry = setTimeout(connect, 3000); };
    };
    connect();
    const fallback = setInterval(() => { if (socket.readyState !== WebSocket.OPEN) refresh(); }, 8000);
    const visible = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', visible);
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(fallback);
      document.removeEventListener('visibilitychange', visible);
      socket.close();
    };
  }, [refresh]);
  return <ChatContext.Provider value={{ conversations, alerts, alertsError, error, revision, refresh }}>{children}</ChatContext.Provider>;
}

export function useChat() {
  const inbox = useContext(ChatContext);
  if (!inbox) throw new Error('Chat requires an active session.');
  return inbox;
}
