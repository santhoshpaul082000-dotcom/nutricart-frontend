import { createContext, useContext } from "react";

export const AuthStateContext = createContext({ user: null, isLoading: true, refreshAuth: async () => null });

export function useAuthState() {
  return useContext(AuthStateContext);
}
