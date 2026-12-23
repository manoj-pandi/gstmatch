import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import { Toaster } from "@/components/ui/Toaster";
import "./globals.css";

// IBM Plex Sans for the UI, IBM Plex Mono for GSTINs and file names.
// next/font downloads them at build time, so the browser never calls Google.
const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: {
    default: "GSTMatch: every purchase bill, matched to GSTR-2B",
    template: "%s · GSTMatch",
  },
  description:
    "GSTMatch reads purchase bills with AI, matches them against GSTR-2B and explains every mismatch in plain words.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${plexSans.variable} ${plexMono.variable}`}>
      <body className="min-h-screen">
        {children}
        {/* toasts for every page (lib/toast.ts) */}
        <Toaster />
      </body>
    </html>
  );
}
