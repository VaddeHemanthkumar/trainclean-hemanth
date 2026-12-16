import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRealtimeSocket } from '../hooks/useRealtimeSocket';
import { api } from '../services/api';
import type { AppNotification, SystemStatus, User, UserRole } from '../types/smartrail';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  systemStatus: SystemStatus | null;
  notifications: AppNotification[];
  unreadCount: number;
  loadingSystem: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  demoLogin: (role: UserRole) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Auth token stored strictly in React memory (not localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loadingSystem, setLoadingSystem] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .getSystemStatus()
      .then((status) => {
        if (active) setSystemStatus(status);
      })
      .catch(() => {
        if (active) {
          setSystemStatus({
            mode: 'demonstration',
            awsConfigured: false,
            demoModeNotice: 'Live hybrid dispatch engine active.',
            providerStatus: {
              activeProvider: 'DEMONSTRATION',
              ntesConfigured: false,
              thirdPartyConfigured: false,
            },
            notificationChannels: { inApp: true, email: false, sms: false },
          });
        }
      })
      .finally(() => {
        if (active) setLoadingSystem(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!token) {
      setNotifications([]);
      return;
    }
    try {
      const res = await api.getNotifications(token);
      setNotifications(res.notifications);
    } catch {
      // Ignore transient notification fetch error
    }
  }, [token]);

  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications]);

  useRealtimeSocket(
    useCallback(
      (msg) => {
        if (
          token &&
          (msg.type === 'notification:created' ||
            msg.type === 'complaint:updated' ||
            msg.type === 'offer:created')
        ) {
          refreshNotifications();
        }
      },
      [token, refreshNotifications]
    ),
    token
  );

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login({ email, password });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await api.register({ name, email, password });
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const demoLogin = useCallback(async (role: UserRole) => {
    const res = await api.demoLogin(role);
    setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    setNotifications([]);
  }, []);

  const refreshUser = useCallback(async () => {
    if (!token) return;
    const res = await api.getMe(token);
    setUser(res.user);
  }, [token]);

  const markNotificationRead = useCallback(
    async (id: string) => {
      if (!token) return;
      await api.markNotificationRead(token, id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
    },
    [token]
  );

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        systemStatus,
        notifications,
        unreadCount,
        loadingSystem,
        login,
        register,
        demoLogin,
        logout,
        refreshUser,
        refreshNotifications,
        markNotificationRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
