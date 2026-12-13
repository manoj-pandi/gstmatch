import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// Join class names, skipping empty ones, and let later Tailwind classes win.
// cn("p-2", isOpen && "bg-white", "p-4")  ->  "bg-white p-4"
export function cn(...classes: ClassValue[]) {
  return twMerge(clsx(classes));
}
