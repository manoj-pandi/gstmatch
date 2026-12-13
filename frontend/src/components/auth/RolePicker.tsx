import type { Role } from "@/lib/schemas/auth";
import { cn } from "@/lib/cn";

const ROLE_OPTIONS: { value: Role; label: string; hint: string }[] = [
  { value: "accountant", label: "Accountant", hint: "I file GST for clients" },
  { value: "owner", label: "Business owner", hint: "I check my own bills" },
];

type RolePickerProps = {
  value: Role;
  onChange: (role: Role) => void;
};

// Two cards: "Accountant" or "Business owner". The choice changes the wording
// across the app, and accountants get the client switcher.
export function RolePicker({ value, onChange }: RolePickerProps) {
  return (
    <fieldset className="grid animate-fade-up grid-cols-2 gap-2.5">
      <legend className="sr-only">How will you use GSTMatch?</legend>
      {ROLE_OPTIONS.map((option) => {
        const isSelected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={isSelected}
            className={cn(
              "cursor-pointer rounded-xl border-[1.5px] px-3.25 py-2.75 text-left transition-colors",
              isSelected ? "border-brand bg-brand-tint" : "border-line-input hover:border-brand-soft",
            )}
          >
            <span className="block text-sm font-semibold text-ink">{option.label}</span>
            <span className="mt-0.5 block text-xs text-subtle">{option.hint}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
