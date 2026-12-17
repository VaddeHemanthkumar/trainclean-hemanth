import { useEffect, useRef } from 'react';
import { isBackendAvailable } from '../services/api';
import { subscribeLocalRealtime } from '../services/localHybridEngine';

export interface RealtimeMessage {
  type:
    | 'connected'
    | 'complaint:created'
    | 'complaint:updated'
    | 'offer:created'
    | 'offer:updated'
    | 'notification:created'
    | 'train:updated';
  complaintId?: string;
  staffId?: string;
  userId?: string;
  payload?: unknown;
  timestamp?: string;
}

export function useRealtimeSocket(
  onEvent: (msg: RealtimeMessage) => void,
  token?: string | null
) {
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    let closed = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unsubscribeLocal: (() => void) | null = null;
    let attempt = 0;

    const connectRemoteWs = () => {
      if (closed) return;
      const envWsBase = (
        (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_WS_URL || ''
      )
        .trim()
        .replace(/\/+$/, '');
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const baseWsUrl = envWsBase || `${protocol}//${window.location.host}/ws`;
      const separator = baseWsUrl.includes('?') ? '&' : '?';
      const query = token ? `${separator}token=${encodeURIComponent(token)}` : '';
      ws = new WebSocket(`${baseWsUrl}${query}`);

      ws.onopen = () => {
        attempt = 0;
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as RealtimeMessage;
          callbackRef.current(parsed);
        } catch {
          // Ignore invalid socket frames
        }
      };

      ws.onclose = () => {
        if (closed) return;
        const delay = Math.min(8000, 1000 * Math.pow(1.5, attempt++));
        reconnectTimer = setTimeout(connectRemoteWs, delay);
      };
    };

    isBackendAvailable().then((hasBackend) => {
      if (closed) return;
      if (hasBackend) {
        connectRemoteWs();
      } else {
        unsubscribeLocal = subscribeLocalRealtime((evt) => {
          callbackRef.current(evt);
        });
      }
    });

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (unsubscribeLocal) unsubscribeLocal();
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      } else if (ws) {
        ws.onopen = () => ws?.close();
      }
    };
  }, [token]);
}
