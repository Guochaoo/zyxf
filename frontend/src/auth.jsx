import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api, { exchangeOAuthCode, login as loginApi } from './api.js';
import { getToken, setToken, clearToken } from './ui.js';
import { EVENTS } from './constants/events.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // 无 token 时首帧即可就绪，避免访客先渲染骨架再二次 commit 整棵 App。
  const [ready, setReady] = useState(() => !getToken());

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    api
      .get('/auth/me')
      .then((r) => setUser(r.data.user || null))
      .catch(() => setUser(null))
      .finally(() => setReady(true));
  }, []);

  // A 401 response clears the token in api.js; sync the UI state here.
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener(EVENTS.AUTH_EXPIRED, onExpired);
    return () => window.removeEventListener(EVENTS.AUTH_EXPIRED, onExpired);
  }, []);

  const login = useCallback(async (username, password) => {
    const { token, user } = await loginApi(username, password);
    setToken(token);
    setUser(user);
    return user;
  }, []);

  const completeOAuthLogin = useCallback(async (authCode) => {
    const { token, user: nextUser } = await exchangeOAuthCode(authCode);
    setToken(token);
    setUser(nextUser);
    return nextUser;
  }, []);

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, ready, login, completeOAuthLogin, logout, isAdmin: user?.role === 'admin' }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
