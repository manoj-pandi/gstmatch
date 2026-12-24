"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { api, ApiError } from "@/lib/api";
import { goToLoginAfterSessionEnd } from "@/lib/session";
import type { Client } from "@/lib/clients";
import type { Role } from "@/lib/schemas/auth";
import { AddClientDialog } from "./AddClientDialog";

// The logged-in user's clients, the picked one, and the one Add client dialog,
// shared by the sidebar switcher, the dashboard and /clients/new.
//
// Nothing is fetched until a component calls useClients(true). Pages in sample
// mode pass false, so sample mode never calls the clients API.

type Status = "idle" | "loading" | "ready" | "error";

type AddOptions = {
  role: Role;
  sample?: boolean; // sample mode: check the form, but save nothing
  onClose?: () => void; // e.g. /clients/new goes back to the dashboard
};

type ClientsContextValue = {
  status: Status;
  clients: Client[];
  current: Client | null; // the picked client (an owner's own business)
  error: string | null; // why the list didn't load
  pickError: string | null; // why switching didn't work
  load: () => void;
  retry: () => void;
  // fetch the list again quietly (statuses change as months are uploaded and matched)
  refreshClients: () => void;
  pick: (clientId: string) => Promise<void>;
  openAdd: (options: AddOptions) => void;
};

const ClientsContext = createContext<ClientsContextValue | null>(null);

// enabled: false in sample mode (or before we know who is logged in)
export const useClients = (enabled: boolean) => {
  const context = useContext(ClientsContext);
  if (!context) throw new Error("useClients must be used inside <ClientsProvider>");
  const { load } = context;
  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);
  return context;
};

// An expired login: back to the login page (with a toast), then here again.
const goToLogin = goToLoginAfterSessionEnd;

const messageOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

export const ClientsProvider = ({ children }: { children: ReactNode }) => {
  const { status: userStatus, user, setCurrentClientId } = useCurrentUser();
  const [status, setStatus] = useState<Status>("idle");
  const [clients, setClients] = useState<Client[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const started = useRef(false);

  // the dialog: `openCount` gives each opening a fresh, empty form
  const [dialog, setDialog] = useState<(AddOptions & { open: boolean; openCount: number }) | null>(null);

  const fetchClients = useCallback(async () => {
    setStatus("loading");
    setError(null);
    try {
      const { clients } = await api<{ clients: Client[] }>("/api/clients");
      setClients(clients);
      setStatus("ready");
    } catch (fetchError) {
      if (fetchError instanceof ApiError && fetchError.status === 401) return goToLogin();
      setError(messageOf(fetchError, "Couldn’t load your clients."));
      setStatus("error");
    }
  }, []);

  // Fetch once, as soon as someone needs the list and we know who is logged in.
  const load = useCallback(() => {
    if (userStatus !== "in" || started.current) return;
    // belt and braces: a server-rendered placeholder can't see ?sample=1, so check the URL too
    if (new URLSearchParams(window.location.search).get("sample") === "1") return;
    started.current = true;
    void fetchClients();
  }, [userStatus, fetchClients]);

  const retry = useCallback(() => void fetchClients(), [fetchClients]);

  // Quiet: keeps the current list on screen (no loading state) and ignores
  // failures, since the list is still usable. Only once it has been loaded.
  const refreshClients = useCallback(() => {
    if (!started.current) return;
    api<{ clients: Client[] }>("/api/clients")
      .then(({ clients }) => {
        setClients(clients);
        setStatus("ready");
      })
      .catch(() => {});
  }, []);

  const current = clients.find((client) => client.id === user?.currentClientId) ?? clients[0] ?? null;

  // Switch at once and save in the background; undo if saving fails.
  const pick = useCallback(
    async (clientId: string) => {
      const before = user?.currentClientId ?? null;
      if (clientId === before) return;
      setPickError(null);
      setCurrentClientId(clientId);
      try {
        await api("/api/me/current-client", { method: "PUT", body: { clientId } });
      } catch (pickFailure) {
        if (pickFailure instanceof ApiError && pickFailure.status === 401) return goToLogin();
        setCurrentClientId(before);
        setPickError(messageOf(pickFailure, "Couldn’t switch client. Please try again."));
      }
    },
    [user?.currentClientId, setCurrentClientId],
  );

  // the "couldn't switch" note goes away by itself
  useEffect(() => {
    if (!pickError) return;
    const timer = setTimeout(() => setPickError(null), 6000);
    return () => clearTimeout(timer);
  }, [pickError]);

  const openAdd = useCallback((options: AddOptions) => {
    setDialog((prev) => ({ ...options, open: true, openCount: (prev?.openCount ?? 0) + 1 }));
  }, []);

  // closed by the person (Cancel, ×, Esc): run the opener's onClose too
  const closeDialog = () => {
    dialog?.onClose?.();
    setDialog((prev) => (prev ? { ...prev, open: false } : prev));
  };
  // closed because a link inside it is taking the person somewhere else
  const leaveDialog = () => setDialog((prev) => (prev ? { ...prev, open: false } : prev));

  // The backend makes a user's first client the picked one; do the same here.
  const onAdded = (client: Client) => {
    setClients((prev) => [client, ...prev.filter((other) => other.id !== client.id)]);
    setStatus("ready");
    if (!user?.currentClientId) setCurrentClientId(client.id);
  };

  return (
    <ClientsContext.Provider value={{ status, clients, current, error, pickError, load, retry, refreshClients, pick, openAdd }}>
      {children}
      {dialog?.open && (
        <AddClientDialog
          key={dialog.openCount}
          role={dialog.role}
          sample={dialog.sample ?? false}
          onClose={closeDialog}
          onLeave={leaveDialog}
          onAdded={onAdded}
        />
      )}
    </ClientsContext.Provider>
  );
};
