// Small toast messages ("Welcome back, Priya"). Call from anywhere in the browser:
//
//   toast.success("Password changed");   toast.error("…");   toast.info("…");
//
// <Toaster /> (in the root layout) shows them. The store lives at module level,
// so moving between pages with the router keeps the toasts on screen.
//
// A full page load (window.location, a redirect from the backend) wipes this
// module, so for those use a one-time flash instead: it waits in sessionStorage
// and the next page shows it once.
//
//   flash("info", "Your session ended. Please log in again");
//   window.location.replace("/login");

export type ToastKind = "success" | "error" | "info";
export type ToastItem = { id: number; kind: ToastKind; text: string };

const MAX_TOASTS = 3;

let toasts: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

const add = (kind: ToastKind, text: string) => {
  // the oldest goes when a fourth arrives
  toasts = [...toasts, { id: nextId++, kind, text }].slice(-MAX_TOASTS);
  emit();
};

export const toast = {
  success: (text: string) => add("success", text),
  error: (text: string) => add("error", text),
  info: (text: string) => add("info", text),
  dismiss: (id: number) => {
    toasts = toasts.filter((item) => item.id !== id);
    emit();
  },
};

// for useSyncExternalStore in <Toaster />
export const subscribeToToasts = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const getToasts = () => toasts;
const NO_TOASTS: ToastItem[] = [];
export const getServerToasts = () => NO_TOASTS;

// ---------- flash: one toast that survives a full page load ----------

const FLASH_KEY = "gstmatch.flash";
type Flash = { kind: ToastKind; text: string; onlyOn?: string };

// onlyOn: show it only if the next page is this path (e.g. Google sends people
// to /dashboard when sign-in worked, back to /login when it didn't).
export const flash = (kind: ToastKind, text: string, onlyOn?: string) => {
  try {
    sessionStorage.setItem(FLASH_KEY, JSON.stringify({ kind, text, onlyOn } satisfies Flash));
  } catch {
    // storage blocked (private mode settings): the page change still works, just no toast
  }
};

// Shows the waiting flash, once. Called when a page loads.
export const showFlash = () => {
  let saved: Flash | null = null;
  try {
    const raw = sessionStorage.getItem(FLASH_KEY);
    sessionStorage.removeItem(FLASH_KEY);
    saved = raw ? (JSON.parse(raw) as Flash) : null;
  } catch {
    return;
  }
  if (!saved || typeof saved.text !== "string") return;
  if (saved.onlyOn && window.location.pathname !== saved.onlyOn) return;
  // sample mode never shows account messages
  if (new URLSearchParams(window.location.search).get("sample") === "1") return;
  if (saved.kind === "success" || saved.kind === "error" || saved.kind === "info") add(saved.kind, saved.text);
};
