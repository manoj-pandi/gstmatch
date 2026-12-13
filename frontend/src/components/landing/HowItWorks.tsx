"use client";

import { useState, type ComponentType } from "react";
import { useLoopingClock } from "@/hooks/useLoopingClock";
import { cn } from "@/lib/cn";
import { ExplainScene, MatchScene, ReadScene, UploadScene, type SceneProps } from "./HowItWorksScenes";

// Each step plays for 4.2 seconds, then the next one starts.
const STEP_MS = 4200;

type Step = { title: string; text: string; Scene: ComponentType<SceneProps> };

const STEPS: Step[] = [
  {
    title: "Upload",
    text: "Drop in the month’s GSTR-2B and your purchase bills: PDF, photos, Excel or CSV.",
    Scene: UploadScene,
  },
  {
    title: "AI reads every bill",
    text: "GSTIN, invoice number, date and tax are pulled out. Anything unclear goes to you to check.",
    Scene: ReadScene,
  },
  {
    title: "Smart matching",
    text: "Each bill is paired with GSTR-2B, even with different invoice formats, rounding gaps or a late month.",
    Scene: MatchScene,
  },
  {
    title: "Explain and share",
    text: "Every problem gets a plain reason, a ready message for the supplier, and Excel, PDF or a link.",
    Scene: ExplainScene,
  },
];

export function HowItWorks() {
  const [playing, setPlaying] = useState(true);
  const { ms, setMs, reducedMotion } = useLoopingClock(STEP_MS * STEPS.length, playing);

  const activeStep = Math.floor(ms / STEP_MS);
  const isRunning = playing && !reducedMotion;
  // how far through the active step we are (0 → 1). When paused, show it finished.
  const stepProgress = isRunning ? (ms % STEP_MS) / STEP_MS : 1;
  const ActiveScene = STEPS[activeStep].Scene;

  // clicking a step jumps to it and pauses, so people can look at it
  function pickStep(index: number) {
    setMs(index * STEP_MS);
    setPlaying(false);
  }

  return (
    <section id="how" className="mx-auto max-w-300 px-4 py-14 sm:px-6 lg:py-20">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-sm font-semibold tracking-[0.08em] text-brand uppercase">How it works</p>
          <h2 className="heading mt-2.5 text-[28px] font-bold sm:text-4xl">From a pile of bills to a clear report.</h2>
        </div>
        {!reducedMotion && (
          <button
            type="button"
            onClick={() => setPlaying(!playing)}
            aria-label={playing ? "Pause the walkthrough" : "Play the walkthrough"}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-line-input bg-white px-3.5 py-2 text-sm font-semibold"
          >
            {playing ? "❚❚ Pause" : "▶ Play"}
          </button>
        )}
      </div>

      <div className="mt-9 flex flex-wrap items-stretch gap-6">
        {/* left: the 4 steps; the active one fills a thin progress bar */}
        <ol className="flex flex-[1_1_340px] flex-col gap-2.5">
          {STEPS.map((step, index) => {
            const isActive = index === activeStep;
            return (
              <li key={step.title}>
                <button
                  type="button"
                  onClick={() => pickStep(index)}
                  aria-current={isActive ? "step" : undefined}
                  className={cn(
                    "block w-full cursor-pointer rounded-2xl border px-5 py-4.5 text-left transition duration-250 hover:border-brand-soft",
                    isActive
                      ? "border-brand-soft bg-white shadow-[0_18px_36px_-24px_rgba(79,70,229,0.55)]"
                      : "border-line bg-transparent",
                  )}
                >
                  <span className="flex items-start gap-3.5">
                    <span
                      className={cn(
                        "heading inline-flex size-8.5 flex-none items-center justify-center rounded-[10px] font-bold transition-colors",
                        isActive ? "bg-brand text-white" : "bg-brand-tint text-brand-hover",
                      )}
                    >
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("heading block text-lg font-semibold", isActive ? "text-ink" : "text-body")}>
                        {step.title}
                      </span>
                      <span className="mt-1 block text-[15px] leading-normal text-muted">{step.text}</span>
                    </span>
                  </span>
                  <span className={cn("mt-3.5 block h-0.75 overflow-hidden rounded-full", isActive && "bg-[#E0E7FF]")}>
                    <span
                      className="block h-full rounded-full bg-brand"
                      style={{ width: isActive ? `${stepProgress * 100}%` : "0%" }}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* right: a small animated scene for the active step */}
        <div className="relative flex min-h-105 min-w-0 flex-[1.3_1_460px] flex-col overflow-hidden rounded-[22px] border border-[#E0E7FF] bg-[linear-gradient(160deg,#EEF2FF,#F6F7F9_60%)] p-5 sm:p-7">
          <p className="tabular text-xs font-semibold tracking-[0.08em] text-brand">
            STEP {activeStep + 1} OF {STEPS.length}
          </p>
          {/* key={activeStep} makes React mount a fresh scene, so its animations start over */}
          <ActiveScene key={activeStep} stepMs={isRunning ? ms % STEP_MS : STEP_MS} />
        </div>
      </div>
    </section>
  );
}
