import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getMe } from "./api/authApi.js";
import { publishAuthEvent, subscribeToAuthEvents } from "./authEvents.js";
import { AuthStateContext } from "./authStateContext.js";

export function AuthSyncProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const userRef = useRef(null);
  const verifySequence = useRef(0);

  const refreshAuth = useCallback(async () => {
    const sequence = ++verifySequence.current;
    try {
      const result = await getMe();
      if (sequence !== verifySequence.current) return userRef.current;
      userRef.current = result.user || null;
      setUser(result.user || null);
      setIsLoading(false);
      return result.user || null;
    } catch (error) {
      if (sequence !== verifySequence.current) return userRef.current;
      const wasAuthenticated = Boolean(userRef.current);
      userRef.current = null;
      setUser(null);
      setIsLoading(false);
      if (wasAuthenticated && error?.status === 401) publishAuthEvent("SESSION_EXPIRED");
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const verify = async () => {
      const sequence = ++verifySequence.current;
      try {
        const result = await getMe();
        if (!active || sequence !== verifySequence.current) return;
        userRef.current = result.user || null;
        setUser(result.user || null);
        setIsLoading(false);
      } catch (error) {
        if (!active || sequence !== verifySequence.current) return;
        const wasAuthenticated = Boolean(userRef.current);
        userRef.current = null;
        setUser(null);
        setIsLoading(false);
        if (wasAuthenticated && error?.status === 401) publishAuthEvent("SESSION_EXPIRED");
      }
    };
    const unsubscribe = subscribeToAuthEvents((event) => {
      if (event.type === "LOGIN_SUCCESS" || event.type === "AUTH_STATE_CHANGED") void verify();
      if (event.type === "LOGOUT_SUCCESS" || event.type === "SESSION_EXPIRED") {
        userRef.current = null;
        setUser(null);
        setIsLoading(false);
      }
    });
    void verify();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const value = useMemo(() => ({ user, isLoading, refreshAuth }), [user, isLoading, refreshAuth]);
  return <AuthStateContext.Provider value={value}>{children}</AuthStateContext.Provider>;
}
