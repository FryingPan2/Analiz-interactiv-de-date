import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as authApi from '../../api/auth.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  // True after an explicit logout, so the next login does not return to the previous page.
  const [loggedOut, setLoggedOut] = useState(false);

  // Restore the session when the page is loaded or refreshed.
  useEffect(() => {
    let cancelled = false;

    authApi
      .fetchCurrentUser()
      .then((data) => {
        if (!cancelled) setUser(data.user);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (username, password) => {
    const data = await authApi.login(username, password);
    setLoggedOut(false);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(
    async (username, email, password) => {
      await authApi.register(username, email, password);
      return login(username, password);
    },
    [login]
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setLoggedOut(true);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, loggedOut, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }

  return context;
}
