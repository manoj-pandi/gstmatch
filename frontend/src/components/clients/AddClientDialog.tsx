"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { FormError } from "@/components/auth/FormError";
import { CloseButton, Dialog } from "@/components/ui/Dialog";
import { buttonStyles } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { inputStyles } from "@/components/ui/TextField";
import { api } from "@/lib/api";
import { type Client, clientNameSchema, previousMonthName, uploadHref } from "@/lib/clients";
import { cn } from "@/lib/cn";
import { GSTIN_LENGTH, gstinHint } from "@/lib/gstin";
import type { Role } from "@/lib/schemas/auth";

// "Add a client" (accountants) or "Add your business" (owners), per
// GSTMatch-design/AddClient.dc.html: name + GSTIN with live help, then a
// "{name} is added" view. A modal on tablet/desktop, a bottom sheet on phones.

const WORDING: Record<Role, { title: string; text: string; button: string; busy: string; next: string }> = {
  accountant: {
    title: "Add a client",
    text: "Their business name and GSTIN. You can change these later.",
    button: "Add client",
    busy: "Adding…",
    next: "Next, upload this month’s GSTR-2B and their purchase bills.",
  },
  owner: {
    title: "Add your business",
    text: "Your business name and GSTIN. You can change these later.",
    button: "Add business",
    busy: "Adding…",
    next: "Next, upload this month’s GSTR-2B and your purchase bills.",
  },
};

const NAME_HINT = "Add the business name too.";

type AddClientDialogProps = {
  role: Role;
  sample: boolean;
  onClose: () => void;
  onLeave: () => void; // a link inside is navigating away
  onAdded: (client: Client) => void;
};

// Only what can be typed in a GSTIN: pasted spaces, dashes and lower case are cleaned up.
const cleanGstin = (value: string) =>
  value
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .slice(0, GSTIN_LENGTH);

export const AddClientDialog = ({ role, sample, onClose, onLeave, onAdded }: AddClientDialogProps) => {
  const ids = useId();
  const words = WORDING[role];
  const [name, setName] = useState("");
  const [gstin, setGstin] = useState("");
  const [tried, setTried] = useState(false); // pressed Add at least once
  const [shake, setShake] = useState<{ name: boolean; gstin: boolean }>({ name: false, gstin: false });
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [added, setAdded] = useState<Client | null>(null);

  const hint = gstinHint(gstin);
  const nameOk = clientNameSchema.safeParse(name).success;
  const gstinOk = hint.kind === "valid";
  const ready = nameOk && gstinOk;

  // one line under the GSTIN: what to do next, a mistake, or "Looks right."
  let hintText = hint.kind === "empty" ? "Type the 15-character GSTIN. We read the state and PAN from it." : hint.message;
  let hintTone = hint.kind === "error" ? "text-bad" : gstinOk ? "text-ok" : "text-subtle";
  if (tried && !nameOk && hint.kind !== "error") {
    hintText = name.trim().length === 0 ? NAME_HINT : (clientNameSchema.safeParse(name).error?.issues[0]?.message ?? NAME_HINT);
    hintTone = "text-bad";
  }

  const barColor = (index: number) =>
    index >= gstin.length ? "bg-[#EAECF0]" : hint.kind === "error" ? "bg-bad-dot" : gstinOk ? "bg-ok-dot" : "bg-brand";

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    setServerError(null);
    // not ready: the field that's wrong wiggles instead of saving
    if (!ready) {
      setTried(true);
      setShake({ name: !nameOk, gstin: !gstinOk });
      return;
    }
    if (sample) {
      setServerError("Sample mode doesn’t save anything. Create a free account to add your real clients.");
      return;
    }
    setSubmitting(true);
    try {
      const { client } = await api<{ client: Client }>("/api/clients", { method: "POST", body: { name, gstin } });
      onAdded(client);
      setAdded(client);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : "Couldn’t add the client. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const addAnother = () => {
    setName("");
    setGstin("");
    setTried(false);
    setServerError(null);
    setAdded(null);
  };

  return (
    <Dialog open onClose={onClose} labelledBy={`${ids}-title`} className="sm:max-w-[520px]">
      {added ? (
        <div className="animate-fade-up px-7 py-9 text-center">
          <span className="inline-flex size-16 animate-pop-in items-center justify-center rounded-full bg-ok-bg text-[30px] font-extrabold text-ok-dot">
            ✓
          </span>
          <h2 id={`${ids}-title`} className="heading mt-4 text-[22px] font-bold break-words">
            {added.name} is added
          </h2>
          <p className="mt-1.5 text-[15px] text-subtle">{words.next}</p>
          <div className="mt-5.5 flex flex-wrap justify-center gap-2.5">
            {role === "accountant" && (
              <button type="button" onClick={addAnother} className={buttonStyles("secondary", "md", "px-4 py-2.75 text-sm")}>
                Add another
              </button>
            )}
            <Link
              href={uploadHref(added.id)}
              onClick={onLeave}
              autoFocus
              className={buttonStyles("primary", "md", "px-4.5 py-2.75 text-sm")}
            >
              Upload {previousMonthName()}’s files →
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate>
          <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6 sm:pt-6">
            <div>
              <h2 id={`${ids}-title`} className="heading text-[22px] font-bold">
                {words.title}
              </h2>
              <p className="mt-1 text-sm text-subtle">{words.text}</p>
            </div>
            <CloseButton onClick={onClose} />
          </div>

          <div className="flex flex-col gap-4 px-5 py-5 sm:px-6">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Business name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                onAnimationEnd={() => setShake((prev) => ({ ...prev, name: false }))}
                placeholder="e.g. Sri Murugan Hardware"
                autoComplete="organization"
                autoFocus
                maxLength={150}
                aria-invalid={tried && !nameOk ? true : undefined}
                className={cn(
                  inputStyles,
                  "font-normal",
                  tried && !nameOk ? "border-bad-dot" : "border-line-input",
                  shake.name && "animate-shake",
                )}
              />
            </label>

            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              GSTIN
              <input
                value={gstin}
                onChange={(event) => setGstin(cleanGstin(event.target.value))}
                onAnimationEnd={() => setShake((prev) => ({ ...prev, gstin: false }))}
                placeholder="15 characters, e.g. 27AAPFU0939F1ZV"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                inputMode="text"
                aria-invalid={hint.kind === "error" ? true : undefined}
                aria-describedby={`${ids}-hint`}
                className={cn(
                  inputStyles,
                  "font-mono text-base font-semibold tracking-[0.06em] uppercase",
                  "placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:normal-case",
                  hint.kind === "error" ? "border-bad-dot" : gstinOk ? "border-ok-dot" : "border-line-input",
                  shake.gstin && "animate-shake",
                )}
              />
            </label>

            {/* one bar per character: indigo while typing, green when right, red on a mistake */}
            <div className="flex gap-1" aria-hidden="true">
              {Array.from({ length: GSTIN_LENGTH }, (_, index) => (
                <span key={index} className={cn("h-1 flex-1 rounded-full transition-colors", barColor(index))} />
              ))}
            </div>

            {hint.kind === "valid" && (
              <div className="grid animate-pop-in grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-[#E0E7FF] bg-[#F5F7FF] p-3">
                  <p className="text-xs text-subtle">State</p>
                  <p className="mt-0.5 text-[15px] font-semibold">{hint.stateName}</p>
                </div>
                <div className="rounded-xl border border-[#E0E7FF] bg-[#F5F7FF] p-3">
                  <p className="text-xs text-subtle">PAN</p>
                  <p className="mt-0.5 font-mono text-[15px] font-semibold">{hint.pan}</p>
                </div>
              </div>
            )}

            <p id={`${ids}-hint`} role="status" className={cn("-mt-1 text-[13px]", hintTone)}>
              {hintText}
            </p>

            {serverError && (
              <div>
                <FormError message={serverError} />
                {sample && (
                  <Link href="/signup" onClick={onLeave} className="mt-2 inline-block text-sm font-semibold">
                    Create a free account →
                  </Link>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2.5 border-t border-[#EEF0F3] bg-[#F9FAFB] px-5 py-4 sm:px-6">
            <button type="button" onClick={onClose} className={buttonStyles("secondary", "md", "px-4 py-2.75 text-sm")}>
              Cancel
            </button>
            <button
              type="submit"
              aria-disabled={!ready || submitting}
              className={buttonStyles(
                "primary",
                "md",
                cn("px-4.5 py-2.75 text-sm", !ready && "cursor-not-allowed bg-[#A5B4FC] hover:bg-[#A5B4FC] hover:shadow-none"),
              )}
            >
              {submitting && <Spinner size={16} />}
              {submitting ? words.busy : words.button}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
};
