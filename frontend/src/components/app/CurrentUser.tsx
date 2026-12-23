"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import type { User } from "@/lib/schemas/auth";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import { toast } from "@/lib/toast";

// Who is logged in, for every page inside the app (sidebar, dashboard...).
// Loaded once from /api/auth/me when the app layout mounts.
//   loading  still asking the backend
//   in       logged in: `user` is set
//   out      not logged in (a visitor looking at the sample business)
type CurrentUser = {
  status: "loading" | "in" | "out";
  user: User | null;
  logout: () => Promise<void>;
  // keep the loaded user in step after a change the API already saved (e.g. the picked client)
  setCurrentClientId: (clientId: string | null) => void;
};

const CurrentUserContext = createContext<CurrentUser>({
  status: "loading",
  user: null,
  logout: async () => {},
  setCurrentClientId: () => {},
});

export const useCurrentUser = () => useContext(CurrentUserContext);

export const CurrentUserProvider = ({ children }: { children: ReactNode }) => {
  const router = useRouter();
  const [state, setState] = useState<Pick<CurrentUser, "status" | "user">>({ status: "loading", user: null });

  useEffect(() => {
    let cancelled = false;
    api<{ user: User }>("/api/auth/me")
      .then(({ user }) => !cancelled && setState({ status: "in", user }))
      .catch((error: unknown) => {
        if (cancelled) return;
        setState({ status: "out", user: null });
        // Visitors may browse the sample business without an account. Anywhere
        // else an expired login goes back to the login page. (src/proxy.ts already
        // catches visitors with no cookie at all; this catches an outdated one.)
        const isSample = new URLSearchParams(window.location.search).get("sample") === "1";
        if (error instanceof ApiError && error.status === 401 && !isSample) {
          goToLoginAfterSessionEnd();
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" });
    setState({ status: "out", user: null });
    toast.success("You’re logged out");
    // leaving the app layout unmounts this provider, so nothing from the old session stays
    router.push("/login");
  }, [router]);

  const setCurrentClientId = useCallback((currentClientId: string | null) => {
    setState((prev) => (prev.user ? { ...prev, user: { ...prev.user, currentClientId } } : prev));
  }, []);

  return (
    <CurrentUserContext.Provider value={{ ...state, logout, setCurrentClientId }}>{children}</CurrentUserContext.Provider>
  );
};
