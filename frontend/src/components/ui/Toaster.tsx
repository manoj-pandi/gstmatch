"use client";

import { CircleAlert, CircleCheck, Info, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { getServerToasts, getToasts, showFlash, subscribeToToasts, toast, type ToastItem, type ToastKind } from "@/lib/toast";

// Shows the toasts from lib/toast.ts. Lives once in the root layout, so it
// works on every page. Phones: top centre (the bottom tabs are at the bottom).
// Tablet and up: bottom right.

const SHOW_MS = 4000;
const LEAVE_MS = 200; // matches animate-toast-out

const KINDS: Record<ToastKind, { icon: LucideIcon; className: string }> = {
  success: { icon: CircleCheck, className: "text-ok-dot" },
  error: { icon: CircleAlert, className: "text-bad-dot" },
  info: { icon: Info, className: "text-brand" },
};

export const Toaster = () => {
  const toasts = useSyncExternalStore(subscribeToToasts, getToasts, getServerToasts);

  // a message saved before the last full page load (login redirect, Google...)
  useEffect(() => {
    showFlash();
  }, []);

  return (
    <section
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-3 top-3 z-[60] flex flex-col-reverse items-center gap-2 sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:flex-col sm:items-end"
    >
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </section>
  );
};

const ToastCard = ({ item }: { item: ToastItem }) => {
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // time left before it hides; hovering or focusing pauses the clock
  const remaining = useRef(SHOW_MS);

  useEffect(() => {
    if (paused || leaving) return;
    const started = Date.now();
    const timer = setTimeout(() => setLeaving(true), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [paused, leaving]);

  // removed after the exit animation (also when motion is turned off)
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => toast.dismiss(item.id), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving, item.id]);

  const { icon: Icon, className } = KINDS[item.kind];
  return (
    <div
      // errors interrupt the screen reader; the rest wait their turn
      role={item.kind === "error" ? "alert" : "status"}
      aria-live={item.kind === "error" ? "assertive" : "polite"}
      aria-atomic="true"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        "pointer-events-auto flex w-full max-w-[380px] items-start gap-3 rounded-xl border border-line bg-white py-3 pr-2 pl-3.5 text-left shadow-[0_1px_2px_rgba(16,24,40,0.05),0_12px_28px_-10px_rgba(16,24,40,0.22)] sm:w-[360px]",
        leaving ? "animate-toast-out" : "animate-toast-in-down sm:animate-toast-in-up",
      )}
    >
      <Icon aria-hidden="true" className={cn("mt-0.5 size-5 flex-none", className)} strokeWidth={2.25} />
      <p className="min-w-0 flex-1 py-px text-sm leading-snug font-medium text-ink">{item.text}</p>
      <button
        type="button"
        onClick={() => setLeaving(true)}
        aria-label="Dismiss notification"
        className="-my-1 flex size-7 flex-none cursor-pointer items-center justify-center rounded-lg text-subtle hover:bg-black/[0.05] hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
};
