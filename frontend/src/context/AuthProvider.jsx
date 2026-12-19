// Provider app load par HTTP-only cookie se session restore karta hai.
// Access JWT React memory me rehta hai. Web Locks tabs ke refresh requests
// serialize karta hai aur failed restore ko UI me retry karne deta hai.
import { useCallback, useEffect, useRef, useState } from 'react';
import { authorizedRequest, sessionRequest } from '@/services/api';
import { AuthContext } from './auth-context';

function withSessionLock(operation) {
  return navigator.locks ? navigator.locks.request('venturebid:session', operation) : operation();
}

export function AuthProvider({ children }) {
  const access = useRef(null);
  const pendingRefresh = useRef(null);
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState('loading');

  const applySession = useCallback((session) => {
    access.current = session ? { token: session.accessToken, userId: session.user.id } : null;
    setUser(session?.user ?? null);
    setStatus(session ? 'authenticated' : 'anonymous');
  }, []);

  const refresh = useCallback(() => {
    if (pendingRefresh.current) return pendingRefresh.current;
    const pending = withSessionLock(async () => {
      try {
        const session = await sessionRequest('refresh');
        applySession(session);
        return access.current;
      } catch (error) {
        if (error.response?.status !== 401) throw error;
        applySession(null);
        return null;
      }
    });
    pendingRefresh.current = pending.finally(() => {
      pendingRefresh.current = null;
    });
    return pendingRefresh.current;
  }, [applySession]);

  const restore = useCallback(async () => {
    setStatus('loading');
    try {
      await refresh();
    } catch {
      setStatus('unavailable');
    }
  }, [refresh]);

  const getAccessToken = useCallback(() => access.current?.token, []);

  useEffect(() => {
    void restore();
  }, [restore]);

  const signIn = useCallback(
    (method, data) => {
      return withSessionLock(async () => applySession(await sessionRequest(method, data)));
    },
    [applySession],
  );

  function signOut() {
    return withSessionLock(async () => {
      await sessionRequest('logout', undefined, access.current?.token);
      applySession(null);
    });
  }

  const request = useCallback(
    async (path, options) => {
      const original = access.current;
      try {
        return await authorizedRequest(path, original?.token, options);
      } catch (error) {
        if (error.response?.status !== 401 || !original || options?.signal?.aborted) throw error;
        let next;
        try {
          next = original === access.current ? await refresh() : access.current;
        } catch (refreshError) {
          if (original === access.current) applySession(null);
          throw refreshError;
        }
        // Dusre tab me account badal sakta hai, isliye old mutation same user ke liye hi retry hoti hai.
        if (next?.userId !== original.userId) throw error;
        return authorizedRequest(path, next.token, options);
      }
    },
    [applySession, refresh],
  );

  return (
    <AuthContext.Provider
      value={{ user, setUser, status, signIn, signOut, restore, request, getAccessToken }}
    >
      {children}
    </AuthContext.Provider>
  );
}
