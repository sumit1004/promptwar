import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await api.get('/api/auth/me');
      setUser(data.user || null);
      return data.user || null;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (email, password) => {
    const data = await api.post('/api/auth/organizer/login', { email, password });
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async ({ name, email, password, organizationName }) => {
    const data = await api.post('/api/auth/organizer/register', {
      name,
      email,
      password,
      organizationName: organizationName || undefined,
    });
    setUser(data.user);
    return data.user;
  }, []);

  const gamerLogin = useCallback(async (email, password) => {
    const data = await api.post('/api/auth/gamer/login', { email, password });
    setUser(data.user);
    return data.user;
  }, []);

  const gamerRegister = useCallback(async ({ name, email, password, gamerUsername, country, bio }) => {
    const data = await api.post('/api/auth/gamer/register', {
      name,
      email,
      password,
      gamerUsername,
      country: country || undefined,
      bio: bio || undefined,
    });
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/auth/logout');
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        gamerLogin,
        gamerRegister,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
