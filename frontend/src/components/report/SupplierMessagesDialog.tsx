"use client";

import { Copy, Mail, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { FormError } from "@/components/auth/FormError";
import { Button } from "@/components/ui/Button";
import { CloseButton, Dialog } from "@/components/ui/Dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { rupees } from "@/lib/matching";
import { copyText, mailtoHref, type SupplierGroup, type SupplierMessages, whatsappHref } from "@/lib/reports";
import { toast } from "@/lib/toast";

// "N suppliers to message": one message per supplier that covers all their
// bills this month. Copy it, or open it in WhatsApp or email. Nothing is sent
// from GSTMatch: the accountant picks the person in their own app.

type Props = { open: boolean; onClose: () => void; load: () => Promise<SupplierMessages> };

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: SupplierMessages };

export const SupplierMessagesDialog = ({ open, onClose, load }: Props) => {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    load()
      .then((data) => !cancelled && setState({ status: "ready", data }))
      .catch((cause: unknown) => !cancelled && setState({ status: "error", message: cause instanceof Error ? cause.message : "Couldn’t load the messages." }));
    return () => {
      cancelled = true;
    };
  }, [open, load, attempt]);

  return (
    <Dialog open={open} onClose={onClose} labelledBy="messages-title" className="sm:max-w-[760px]">
      <div className="flex max-h-[88vh] flex-col sm:max-h-[calc(100vh-9rem)]">
        <div className="flex items-start justify-between gap-4 border-b border-line p-5 sm:px-6">
          <div>
            <h2 id="messages-title" className="heading text-xl font-bold">
              Messages for suppliers
            </h2>
            <p className="mt-1 text-sm text-subtle">
              One message per supplier, covering every bill that needs a fix. Copy it, or open it in WhatsApp or your email app and pick the contact there.
            </p>
          </div>
          <CloseButton onClick={onClose} />
        </div>

        <div className="overflow-y-auto p-5 sm:px-6">
          {state.status === "loading" && (
            <div className="flex flex-col gap-3">
              {[0, 1, 2].map((key) => (
                <Skeleton key={key} className="h-36 w-full" />
              ))}
            </div>
          )}
          {state.status === "error" && (
            <div className="flex flex-col gap-3">
              <FormError message={state.message} />
              <Button
                variant="secondary"
                className="self-start"
                onClick={() => {
                  setState({ status: "loading" });
                  setAttempt((value) => value + 1);
                }}
              >
                Try again
              </Button>
            </div>
          )}
          {state.status === "ready" &&
            (state.data.suppliers.length === 0 ? (
              <p className="py-8 text-center text-sm text-subtle">No supplier needs a message this month.</p>
            ) : (
              <ol className="flex flex-col gap-3.5">
                {state.data.suppliers.map((group, index) => (
                  <SupplierCard key={group.key} group={group} index={index} />
                ))}
              </ol>
            ))}
        </div>
      </div>
    </Dialog>
  );
};

const SupplierCard = ({ group, index }: { group: SupplierGroup; index: number }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (await copyText(group.message)) {
      setCopied(true);
      toast.success(`Message for ${group.supplierName ?? "the supplier"} copied`);
      window.setTimeout(() => setCopied(false), 2400);
    } else {
      toast.error("Couldn’t copy. Select the text and copy it yourself.");
    }
  };
  const link = "inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] border border-line-input bg-white px-3 py-2 text-[13px] font-semibold text-ink transition hover:bg-canvas max-sm:flex-1 max-sm:justify-center";

  return (
    <li className="animate-fade-up rounded-[14px] border border-line p-4" style={{ animationDelay: `${Math.min(index, 8) * 0.04}s` }}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold [overflow-wrap:anywhere]">{group.supplierName ?? "Unknown supplier"}</p>
          <p className="tabular font-mono text-xs text-subtle">{group.supplierGstin ?? "No valid GSTIN in your books"}</p>
        </div>
        <p className="tabular text-right text-sm">
          {/* e.g. a mismatch where GSTR-2B shows more GST than the bill: nothing to lose, only a value to check */}
          {group.amountAtRisk > 0 ? <strong className="text-warn">{rupees(group.amountAtRisk)}</strong> : <span className="font-semibold text-subtle">No credit at risk</span>}
          <span className="block text-xs text-subtle">
            {group.issues.length} bill{group.issues.length === 1 ? "" : "s"}
          </span>
        </p>
      </div>
      <ul className="mt-2 flex flex-col gap-0.5 text-[13px] text-muted">
        {group.issues.map((issue) => (
          <li key={issue.resultId}>• {issue.plain}</li>
        ))}
      </ul>
      <details className="group mt-3 rounded-[10px] bg-canvas">
        <summary className="cursor-pointer list-none px-3 py-2 text-[13px] font-semibold text-brand marker:hidden hover:text-brand-hover">
          <span className="group-open:hidden">Show the message</span>
          <span className="hidden group-open:inline">Hide the message</span>
        </summary>
        <p className="px-3 pb-3 text-sm leading-relaxed whitespace-pre-line text-body">{group.message}</p>
      </details>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void copy()}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] px-3 py-2 text-[13px] font-semibold text-white transition active:scale-[0.98] max-sm:flex-[1_1_100%] max-sm:justify-center",
            copied ? "animate-pop bg-ok" : "bg-brand hover:bg-brand-hover",
          )}
        >
          {!copied && <Copy size={14} aria-hidden="true" />}
          {copied ? "Copied ✓" : "Copy message"}
        </button>
        <a href={whatsappHref(group.message)} target="_blank" rel="noopener noreferrer" className={link}>
          <MessageCircle size={14} aria-hidden="true" />
          Open in WhatsApp
        </a>
        <a href={mailtoHref(group.subject, group.message)} className={link}>
          <Mail size={14} aria-hidden="true" />
          Open in email
        </a>
      </div>
    </li>
  );
};
