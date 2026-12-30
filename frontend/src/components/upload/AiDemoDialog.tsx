"use client";

import { useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { api } from "@/lib/api";
import { DEMO_NOTE } from "@/lib/bills";

// Before the first AI upload: Gemini's free tier may use what we send to
// improve Google's products, so the user must confirm they'll use sample bills.
// Stored on the user; asked once.

type Props = {
  open: boolean;
  billCount: number;
  onAgreed: () => void;
  onClose: () => void;
};

export const AiDemoDialog = ({ open, billCount, onAgreed, onClose }: Props) => {
  const [ticked, setTicked] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const agree = async () => {
    setSending(true);
    setError(null);
    try {
      await api("/api/me/ai-demo", { method: "POST", body: { agree: true } });
      onAgreed();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Couldn’t save that. Please try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} labelledBy="ai-demo-title">
      <div className="p-5 sm:p-6">
        <span className="inline-flex size-11 items-center justify-center rounded-full bg-warn-bg text-warn" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M12 3l9 16H3l9-16z" strokeLinejoin="round" />
            <path d="M12 10v4M12 17h.01" strokeLinecap="round" />
          </svg>
        </span>
        <h2 id="ai-demo-title" className="heading mt-4 text-xl font-bold">
          AI reading is a demo
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed text-muted">{DEMO_NOTE}</p>
        <ul className="mt-3 flex flex-col gap-1.5 text-sm text-muted">
          <li>· Google may use what you upload to improve its products.</li>
          <li>· Bill files are kept only until you review them, and deleted within 24 hours.</li>
          <li>· Try it with the fake bills in the project’s samples/bills folder.</li>
        </ul>
        <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-warn-line bg-warn-bg p-3.5 text-sm font-semibold text-warn">
          <input
            type="checkbox"
            checked={ticked}
            onChange={(event) => setTicked(event.target.checked)}
            className="mt-0.5 size-4 flex-none accent-brand"
          />
          I’ll upload sample bills only, never real client bills.
        </label>
        {error && (
          <div className="mt-4">
            <FormError message={error} />
          </div>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void agree()} disabled={!ticked || sending}>
            {sending ? "Saving…" : `Continue${billCount > 0 ? ` with ${billCount} bill${billCount === 1 ? "" : "s"}` : ""}`}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
