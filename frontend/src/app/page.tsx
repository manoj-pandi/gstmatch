import { BeforeAfter } from "@/components/landing/BeforeAfter";
import { Features } from "@/components/landing/Features";
import { FinalCta } from "@/components/landing/FinalCta";
import { Hero } from "@/components/landing/Hero";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { ProblemSection } from "@/components/landing/ProblemSection";
import { Security } from "@/components/landing/Security";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { SiteHeader } from "@/components/landing/SiteHeader";

// The public landing page ("/"). Each section is its own component in
// components/landing, in the same order as the design (GSTMatch-design/Main.dc.html).
export default function LandingPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <ProblemSection />
        <HowItWorks />
        <BeforeAfter />
        <Features />
        <Security />
        <FinalCta />
      </main>
      <SiteFooter />
    </>
  );
}
