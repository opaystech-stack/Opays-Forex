'use client';

import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  api,
  getToken,
  setToken,
  setStoredUser,
  clearToken,
  clearStoredUser,
  getStoredUser,
  type AuthUser,
} from '../../lib/api';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (token: string, refreshToken: string, user: AuthUser) => void;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const PUBLIC_PATHS = ['/', '/login', '/register', '/order'];

function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => p === pathname || (p !== '/' && pathname.startsWith(p)));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const logout = useCallback(() => {
    clearToken();
    clearStoredUser();
    setUser(null);
    router.push('/login');
  }, [router]);

  const refreshUser = useCallback(async () => {
    try {
      const me = await api.me();
      setStoredUser(me);
      setUser(me);
      return;
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        logout();
      }
      throw err;
    }
  }, [logout]);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const token = getToken();
      if (!token) {
        setLoading(false);
        return;
      }
      const cached = getStoredUser();
      if (cached && !cancelled) {
        setUser(cached);
      }
      try {
        const me = await api.me();
        if (!cancelled) {
          setStoredUser(me);
          setUser(me);
        }
      } catch (err) {
        const status = (err as { status?: number }).status;
        if ((status === 401 || status === 403) && !cancelled) {
          logout();
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [logout]);

  // Redirection automatique des utilisateurs non authentifiés hors pages publiques.
  useEffect(() => {
    if (loading) return;
    if (!user && !isPublicPath(pathname)) {
      router.replace('/login');
    }
  }, [loading, user, pathname, router]);

  const login = useCallback(
    (token: string, refreshToken: string, newUser: AuthUser) => {
      setToken(token);
      setStoredUser(newUser);
      setUser(newUser);
      router.push('/dashboard');
    },
    [router],
  );

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth doit être utilisé dans un AuthProvider');
  }
  return ctx;
}

export function useIsPublicPath() {
  const pathname = usePathname();
  return isPublicPath(pathname);
}
