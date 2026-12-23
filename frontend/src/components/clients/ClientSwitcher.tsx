"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useCurrentUser } from "@/components/app/CurrentUser";
import { Skeleton } from "@/components/ui/Skeleton";
import { inputStyles } from "@/components/ui/TextField";
import { type Client, clientInitials, clientMatches, STATUS_PILL } from "@/lib/clients";
import { cn } from "@/lib/cn";
import type { Preview } from "@/lib/preview";
import { SAMPLE } from "@/lib/sample-data";
import { useClients } from "./ClientsProvider";

// The "which business" box at the top of the sidebar
// (GSTMatch-design/Sidebar.dc.html + ClientSwitcher.dc.html).
//   accountant: the picked client; opens a searchable list of all clients
//   owner:      their own business (no list: they have exactly one)
//   sample:     the made-up sample client, as before; no API calls
//
// Its list is positioned against the sidebar (<aside> is sticky, so it is the
// containing block), at the three spots the design uses.

const boxStyles = cn(
  "flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-line bg-canvas px-2.5 py-1.5 text-left",
  "sm:size-11 sm:flex-none sm:justify-center sm:p-0",
  "lg:h-auto lg:w-full lg:justify-start lg:px-3 lg:py-2.5",
);

type BoxProps = {
  label: string;
  name: ReactNode;
  initials: string;
  chevron?: boolean;
};

// What's inside the box: initials on the tablet rail, label + name elsewhere.
const BoxContent = ({ label, name, initials, chevron }: BoxProps) => (
  <>
    <span className="hidden size-7.5 flex-none items-center justify-center rounded-lg bg-brand-tint text-xs font-bold text-brand-hover sm:inline-flex lg:hidden">
      {initials}
    </span>
    <span className="min-w-0 flex-1 sm:hidden lg:block">
      <span className="block text-[11px] tracking-[0.08em] text-[#667085] uppercase">{label}</span>
      <span className="mt-0.5 block truncate text-sm font-semibold text-ink">{name}</span>
    </span>
    {chevron && (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#98A2B3" strokeWidth="2" className="flex-none sm:hidden lg:inline" aria-hidden="true">
        <path d="M7 9l5-5 5 5M7 15l5 5 5-5" />
      </svg>
    )}
  </>
);

export const ClientSwitcher = ({ preview }: { preview: Preview }) => {
  const { status: userStatus, user } = useCurrentUser();
  const isAccountant = preview.role === "accountant";
  const label = isAccountant ? "Client" : "Your business";
  const live = !preview.isSample && userStatus === "in" && user !== null;
  const clients = useClients(live);

  // sample mode (or a visitor): the sample business, exactly as before
  if (preview.isSample || userStatus === "out") {
    const name = preview.isSample ? `${SAMPLE.clientName} · Demo` : isAccountant ? "Add your first client" : "Set up your business";
    return (
      <div aria-label={`${label}: ${name}`} className={boxStyles}>
        <BoxContent label={label} name={name} initials={preview.isSample ? clientInitials(SAMPLE.clientName) : "+"} chevron={isAccountant} />
      </div>
    );
  }

  // still finding out who is logged in, or loading their clients
  if (!live || clients.status === "idle" || clients.status === "loading") {
    return (
      <div aria-busy="true" aria-label={`${label}: loading`} className={boxStyles}>
        <BoxContent label={label} name={<Skeleton className="mt-1 h-3.5 w-32" />} initials="" />
      </div>
    );
  }

  if (clients.status === "error") {
    return (
      <button type="button" onClick={clients.retry} title={clients.error ?? undefined} className={cn(boxStyles, "cursor-pointer")}>
        <BoxContent label={label} name={<span className="text-bad">Couldn’t load. Try again</span>} initials="!" />
      </button>
    );
  }

  // nothing yet: the box itself opens the Add dialog
  if (!clients.current) {
    const name = isAccountant ? "Add your first client" : "Set up your business";
    return (
      <button
        type="button"
        onClick={() => clients.openAdd({ role: preview.role })}
        aria-label={name}
        className={cn(boxStyles, "cursor-pointer transition-colors hover:border-brand-soft")}
      >
        <BoxContent label={label} name={<span className="text-brand">{name}</span>} initials="+" />
      </button>
    );
  }

  // an owner's one business: shown, nothing to switch
  if (!isAccountant) {
    return (
      <div aria-label={`${label}: ${clients.current.name}`} title={clients.current.name} className={boxStyles}>
        <BoxContent label={label} name={clients.current.name} initials={clientInitials(clients.current.name)} />
      </div>
    );
  }

  return <Switcher current={clients.current} />;
};

// The accountant's switcher: the box is a button; the list is a search box
// (combobox) with a listbox under it. Arrows move, Enter picks, Esc closes.
const Switcher = ({ current }: { current: Client }) => {
  const clients = useClients(true);
  const ids = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const matches = clients.clients.filter((client) => clientMatches(client, query));

  const openList = () => {
    setQuery("");
    // start on the picked client
    setActive(Math.max(0, clients.clients.findIndex((client) => client.id === current.id)));
    setOpen(true);
  };

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  const choose = (client: Client) => {
    close();
    void clients.pick(client.id);
  };

  // a click anywhere outside the box and the list closes it
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popupRef.current?.contains(target) && !buttonRef.current?.contains(target)) close(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // keep the highlighted option in view while using the arrows
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (matches.length === 0) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index + step + matches.length) % matches.length);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setActive(event.key === "Home" ? 0 : Math.max(0, matches.length - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (matches[active]) choose(matches[active]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      close(false);
    }
  };

  const optionId = (index: number) => `${ids}-option-${index}`;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (open ? close() : openList())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            openList();
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Client: ${current.name}. Switch client`}
        title={current.name}
        className={cn(boxStyles, "cursor-pointer transition-colors hover:border-brand-soft", open && "border-brand-soft")}
      >
        <BoxContent label="Client" name={current.name} initials={clientInitials(current.name)} chevron />
      </button>

      {clients.pickError && (
        <p role="alert" className="absolute top-full right-3 left-3 z-30 mt-1 rounded-lg bg-bad-bg px-2.5 py-1.5 text-xs text-bad sm:right-auto sm:left-21 sm:w-64 sm:top-16 lg:top-[148px] lg:left-3.5">
          {clients.pickError}
        </p>
      )}

      {open && (
        <div
          ref={popupRef}
          className={cn(
            "absolute z-30 animate-drop overflow-hidden rounded-2xl border border-line bg-white shadow-[0_28px_56px_-24px_rgba(17,24,39,0.4)]",
            // phone: under the top bar, full width
            "top-15 right-3 left-3 origin-top",
            // tablet: to the right of the icon rail
            "sm:top-16 sm:right-auto sm:left-21 sm:w-80 sm:origin-top-left",
            // desktop: under the box in the full sidebar
            "lg:top-[148px] lg:left-3.5",
          )}
        >
          <div className="border-b border-[#EEF0F3] p-2.5">
            <input
              autoFocus
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="Search by name or GSTIN"
              aria-label="Search clients"
              role="combobox"
              aria-expanded="true"
              aria-controls={`${ids}-list`}
              aria-autocomplete="list"
              aria-activedescendant={matches[active] ? optionId(active) : undefined}
              className={cn(inputStyles, "border-line-input px-3 py-2.5 text-sm")}
            />
          </div>

          <ul ref={listRef} id={`${ids}-list`} role="listbox" aria-label="Clients" className="max-h-80 overflow-auto p-1.5">
            {matches.map((client, index) => {
              const picked = client.id === current.id;
              return (
                <li
                  key={client.id}
                  id={optionId(index)}
                  data-index={index}
                  role="option"
                  aria-selected={picked}
                  onClick={() => choose(client)}
                  onPointerMove={() => setActive(index)}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-[10px] p-2.5 transition-colors",
                    picked ? "bg-[#F5F7FF]" : "hover:bg-[#F5F7FF]",
                    index === active && "outline-2 -outline-offset-2 outline-brand/40",
                  )}
                >
                  <span
                    className={cn(
                      "heading inline-flex size-8.5 flex-none items-center justify-center rounded-[10px] text-[13px] font-bold",
                      picked ? "bg-brand text-white" : "bg-brand-tint text-brand-hover",
                    )}
                  >
                    {clientInitials(client.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">{client.name}</span>
                    <span className="block font-mono text-xs text-[#667085]">{client.gstin}</span>
                  </span>
                  <span className={cn("rounded-full px-2 py-0.75 text-[11px] font-semibold whitespace-nowrap", STATUS_PILL[client.status])}>
                    {client.status}
                  </span>
                </li>
              );
            })}
            {matches.length === 0 && <li className="px-2.5 py-4 text-sm text-subtle">No client matches “{query.trim()}”.</li>}
          </ul>

          <button
            type="button"
            onClick={() => {
              close(false);
              clients.openAdd({ role: "accountant" });
            }}
            className="flex w-full cursor-pointer items-center gap-2.5 border-t border-[#EEF0F3] px-4 py-3 text-sm font-semibold text-brand hover:bg-[#F5F7FF] hover:text-brand-hover"
          >
            <span className="inline-flex size-6 items-center justify-center rounded-lg bg-brand-tint" aria-hidden="true">
              +
            </span>
            Add client
          </button>
        </div>
      )}
    </>
  );
};
