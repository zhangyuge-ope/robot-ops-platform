import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { api, getStoredUser, getToken, onUnauthorized, setStoredUser, setToken } from './api';

export interface User {
  username: string;
  displayName: string;
  role: string;
}

interface AuthContextValue {
  user: User | null;
  ready: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => (getToken() ? getStoredUser() : null));
  const [ready, setReady] = useState(false);

  const logout = useCallback(() => {
    setToken('');
    setStoredUser(null);
    setUser(null);
  }, []);

  useEffect(() => {
    onUnauthorized(() => {
      setToken('');
      setStoredUser(null);
      setUser(null);
    });
  }, []);

  useEffect(() => {
    let alive = true;
    if (!getToken()) {
      setReady(true);
      return;
    }
    api
      .get<{ user: User }>('/auth/me')
      .then((r) => {
        if (!alive) return;
        setUser(r.user);
        setStoredUser(r.user);
      })
      .catch(() => {
        if (!alive) return;
        logout();
      })
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [logout]);

  const login = useCallback(async (username: string, password: string) => {
    const r = await api.post<{ token: string; user: User }>('/auth/login', { username, password });
    setToken(r.token);
    setStoredUser(r.user);
    setUser(r.user);
  }, []);

  const value = useMemo(() => ({ user, ready, login, logout }), [user, ready, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
