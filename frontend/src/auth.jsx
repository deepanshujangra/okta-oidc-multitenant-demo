import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { fetchMe } from './api';

// A tiny auth context: loads /api/me once, exposes the result + a refresh().
// Components read `auth` to know who's logged in and which portal they belong to.
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, data: null });

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await fetchMe();
      setState({ loading: false, data });
    } catch {
      setState({ loading: false, data: { authenticated: false } });
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <AuthContext.Provider value={{ ...state, refresh }}>{children}</AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
