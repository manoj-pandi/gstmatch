"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

// A modal window: centred on tablet/desktop, a bottom sheet on phones.
//
// Built on the browser's own <dialog> element, which already handles the hard
// parts: focus moves inside, Tab stays inside, Esc closes it, and the page
// behind can't be clicked. We only open/close it and style it.
//
//   const [open, setOpen] = useState(false);
//   <Dialog open={open} onClose={() => setOpen(false)} title="Add a client">…</Dialog>

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string; // e.g. a different max width
};

export function Dialog({ open, onClose, title, description, children, className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  // keep the real <dialog> in step with the `open` prop
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      // Esc or the close() call: tell the parent, so its state says "closed" too
      onClose={onClose}
      // a click on the dark backdrop (the dialog element itself, outside the panel) closes it
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        // phone: a sheet stuck to the bottom of the screen
        "m-0 mt-auto w-full max-w-none rounded-t-[20px] bg-white p-0 text-ink backdrop:bg-ink/45",
        // tablet+: a centred card
        "sm:m-auto sm:max-w-[480px] sm:rounded-[20px]",
        "open:animate-fade-up",
        className,
      )}
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="dialog-title" className="heading text-xl font-bold">
              {title}
            </h2>
            {description && <p className="mt-1 text-sm text-subtle">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mt-1 -mr-1 inline-flex size-9 flex-none cursor-pointer items-center justify-center rounded-lg text-xl text-subtle hover:bg-canvas hover:text-ink"
          >
            ×
          </button>
        </div>
        <div className="mt-5">{children}</div>
      </div>
    </dialog>
  );
}
