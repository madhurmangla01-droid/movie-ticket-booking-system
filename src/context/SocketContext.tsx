import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { apiRequest } from '../lib/api';
import { NotificationItem } from '../types/cineverse';
import { useAuth } from './AuthContext';

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  liveBanner: { title: string; message: string } | null;
  activeToast: NotificationItem | null;
  dismissBanner: () => void;
  dismissToast: () => void;
  pushLocalNotification: (item: NotificationItem) => void;
  refreshNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  removeNotification: (id: string) => Promise<void>;
}

const SocketContext = createContext<SocketContextValue | null>(null);

export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [liveBanner, setLiveBanner] = useState<{ title: string; message: string } | null>(null);
  const [activeToast, setActiveToast] = useState<NotificationItem | null>(null);

  const pushLocalNotification = useCallback((item: NotificationItem) => {
    setNotifications((prev) => {
      if (prev.some((n) => n.id === item.id)) return prev;
      return [item, ...prev];
    });
    setActiveToast(item);
  }, []);

  useEffect(() => {
    if (!activeToast) return;
    const timer = setTimeout(() => setActiveToast(null), 6000);
    return () => clearTimeout(timer);
  }, [activeToast]);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore initial failure
    }
  }, []);

  useEffect(() => {
    void refreshNotifications();
  }, [user?.uid, refreshNotifications]);

  useEffect(() => {
    const s = io(window.location.origin, {
      transports: ['websocket', 'polling'],
    });
    setSocket(s);

    s.on('connect', () => {
      setConnected(true);
      if (user?.uid) {
        s.emit('user:identify', user.uid);
      }
    });
    s.on('disconnect', () => setConnected(false));

    s.on('notification:new', (item: NotificationItem) => {
      pushLocalNotification(item);
    });

    s.on('announcement:broadcast', (payload: { title: string; message: string }) => {
      setLiveBanner(payload);
    });

    return () => {
      s.disconnect();
    };
  }, [user?.uid, pushLocalNotification]);

  const markAsRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (user) {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' }).catch(() => {});
    }
  };

  const removeNotification = async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    if (user) {
      await apiRequest(`/api/notifications/${id}`, { method: 'DELETE' }).catch(() => {});
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <SocketContext.Provider
      value={{
        socket,
        connected,
        notifications,
        unreadCount,
        liveBanner,
        activeToast,
        dismissBanner: () => setLiveBanner(null),
        dismissToast: () => setActiveToast(null),
        pushLocalNotification,
        refreshNotifications,
        markAsRead,
        removeNotification,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used inside SocketProvider');
  return ctx;
}
