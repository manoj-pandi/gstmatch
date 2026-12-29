"use client";

import { Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/cn";
import { copyText, type ShareStatus } from "@/lib/reports";
import { toast } from "@/lib/toast";

// "Share link": a view-only link to this month's report for the business owner.
// The server keeps only a hash of the link, so a link can be copied right after
// it's made; later the popover can only say that one is active (and make a new one).

export type ShareApi = {
  status: () => Promise<ShareStatus>;
  create: () => Promise<{ url: string; expiresAt: string }>;
  stop: () => Promise<unknown>;
};

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "none" }
  | { kind: "active"; expiresAt: string; viewCount: number }
  | { kind: "created"; url: string; expiresAt: string };

const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

export const SharePopover = ({ share, previewHref }: { share: ShareApi; previewHref: string }) => {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  // closes on Esc or a click outside, and gives focus back to the button
  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      trigger.current?.focus();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const openPopover = () => {
    if (open) return setOpen(false);
    setOpen(true);
    setCopied(false);
    // a link made a moment ago can still be copied
    if (phase.kind === "created") return;
    setPhase({ kind: "loading" });
    share
      .status()
      .then((status) => setPhase(status.active ? { kind: "active", expiresAt: status.expiresAt, viewCount: status.viewCount } : { kind: "none" }))
      .catch((cause: unknown) => setPhase({ kind: "error", message: cause instanceof Error ? cause.message : "Couldn’t load the link." }));
  };

  const create = async () => {
    setBusy(true);
    try {
      const made = await share.create();
      setPhase({ kind: "created", url: made.url, expiresAt: made.expiresAt });
      setCopied(false);
    } catch (cause) {
      setPhase({ kind: "error", message: cause instanceof Error ? cause.message : "Couldn’t make the link." });
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    try {
      await share.stop();
      setPhase({ kind: "none" });
      toast.info("Sharing stopped. The link no longer works.");
    } catch (cause) {
      setPhase({ kind: "error", message: cause instanceof Error ? cause.message : "Couldn’t stop sharing." });
    } finally {
      setBusy(false);
    }
  };

  const copy = async (url: string) => {
    if (await copyText(url)) {
      setCopied(true);
      toast.success("Link copied");
    } else {
      toast.error("Couldn’t copy. Select the link and copy it yourself.");
    }
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={openPopover}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex cursor-pointer items-center gap-2 rounded-[10px] border border-line-input bg-white px-3.5 py-2.5 text-sm font-semibold text-ink transition hover:bg-gray-50 active:scale-[0.98] max-sm:flex-1 max-sm:justify-center"
      >
        <Share2 size={16} aria-hidden="true" />
        Share link
      </button>

      {open && (
        <div
          ref={box}
          role="dialog"
          aria-label="Share a view-only link"
          className="absolute top-[52px] right-0 z-30 w-[380px] max-w-[calc(100vw-32px)] animate-drop rounded-[14px] border border-line bg-white p-4.5 shadow-[0_24px_48px_-20px_rgba(11,18,32,0.35)] max-sm:left-0 max-sm:w-auto"
        >
          <p className="heading text-[17px] font-semibold">Share a view-only link</p>
          <p className="mt-1.5 text-sm leading-normal text-subtle">Anyone with the link can see this report. They can’t edit anything or see other months.</p>

          {phase.kind === "loading" && (
            <p className="mt-4 flex items-center gap-2 text-sm text-subtle">
              <Spinner size={16} /> Checking for a link…
            </p>
          )}

          {phase.kind === "error" && (
            <div className="mt-4">
              <FormError message={phase.message} />
            </div>
          )}

          {phase.kind === "none" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void create()}
              className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-brand px-3.5 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-hover disabled:opacity-70"
            >
              {busy && <Spinner size={16} />}
              Create a view-only link
            </button>
          )}

          {phase.kind === "created" && (
            <>
              <div className="mt-3.5 flex gap-2">
                <input
                  readOnly
                  value={phase.url}
                  aria-label="Share link"
                  onFocus={(event) => event.currentTarget.select()}
                  className="min-w-0 flex-1 rounded-[10px] border border-line-input bg-[#F9FAFB] px-3 py-2.5 font-mono text-[13px] text-ink"
                />
                <button
                  type="button"
                  onClick={() => void copy(phase.url)}
                  className={cn(
                    "cursor-pointer rounded-[10px] px-3.5 py-2.5 text-sm font-semibold text-white transition active:scale-[0.98]",
                    copied ? "animate-pop bg-ok" : "bg-brand hover:bg-brand-hover",
                  )}
                >
                  {copied ? "Copied ✓" : "Copy"}
                </button>
              </div>
              <p className="mt-2 text-xs text-subtle">Copy it now: for safety, GSTMatch doesn’t keep the link itself, so it can’t be shown again later.</p>
            </>
          )}

          {phase.kind === "active" && (
            <div className="mt-3.5 rounded-[10px] border border-line bg-[#F9FAFB] p-3 text-sm">
              <p className="font-semibold">A view-only link is active</p>
              <p className="mt-0.5 text-subtle">
                It works until {longDate(phase.expiresAt)}
                {phase.viewCount > 0 ? ` · opened ${phase.viewCount} time${phase.viewCount === 1 ? "" : "s"}` : " · not opened yet"}. To copy it again, make a new link (the old one stops working).
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void create()}
                className="mt-2.5 inline-flex cursor-pointer items-center gap-2 rounded-[10px] bg-brand px-3 py-2 text-[13px] font-semibold text-white transition hover:bg-brand-hover disabled:opacity-70"
              >
                {busy && <Spinner size={14} />}
                Make a new link
              </button>
            </div>
          )}

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-subtle">
            <span>
              {phase.kind === "created" || phase.kind === "active" ? `Link expires on ${longDate(phase.expiresAt)}` : "Links expire after 30 days"}
            </span>
            <Link href={previewHref} className="font-semibold text-brand hover:text-brand-hover">
              Preview what they see →
            </Link>
          </div>
          {(phase.kind === "created" || phase.kind === "active") && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void stop()}
              className="mt-3 cursor-pointer text-[13px] font-semibold text-bad hover:underline disabled:opacity-60"
            >
              Stop sharing
            </button>
          )}
        </div>
      )}
    </>
  );
};
