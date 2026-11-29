"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { LandingMergeSection } from "@/components/landing/LandingSectionFlow";

interface Step {
  step: string;
  stageTag: string;
  title: string;
  description: string;
  flowLabel: string;
  flowTokens: string[];
  outputMetric: string;
}

const STEPS: Step[] = [
  {
    step: "01",
    stageTag: "Ingest & Parse",
    title: "Understand legislation",
    description: "Seance processes bills and extracts their important provisions.",
    flowLabel: "Statutory Extraction Flow",
    flowTokens: ["Lok Sabha & Gazette PDF", "Clause Segmentation", "Amendments & Citations"],
    outputMetric: "66 Central & State Enactments",
  },
  {
    step: "02",
    stageTag: "Map Exposure",
    title: "Connect economic exposure",
    description: "Identify relevant sectors, companies, stakeholders, and statutory implications.",
    flowLabel: "Transmission Mapping Flow",
    flowTokens: ["Statutory Provisions", "13-Sector Ontology", "70 Monitored Enterprises"],
    outputMetric: "104 Verified Corporate Linkages",
  },
  {
    step: "03",
    stageTag: "Decision Output",
    title: "Explore decision intelligence",
    description: "Present evidence-backed quantitative and qualitative insights.",
    flowLabel: "Intelligence Synthesis Flow",
    flowTokens: ["5 Event Horizons", "Anticipation & CAR Audit", "Stakeholder Briefs"],
    outputMetric: "4,700 Calibrated Predictions",
  },
];

const STEP_DURATION_MS = 4800;

export function MercuryHowItWorksSection() {
  const { ref, isRevealed } = useScrollReveal({ threshold: 0.15 });
  const [activeStep, setActiveStep] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  // Auto-advance through the 3 onboarding stages smoothly when visible
  useEffect(() => {
    if (!isRevealed || isPaused) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % STEPS.length);
    }, STEP_DURATION_MS);

    return () => window.clearInterval(timer);
  }, [isRevealed, isPaused]);

  const currentStage = STEPS[activeStep];
  const progressPercent = activeStep === 0 ? 16 : activeStep === 1 ? 52 : 100;

  return (
    <section
      id="how-it-works"
      data-testid="mercury-how-it-works"
      ref={ref}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="pt-[36px] sm:pt-[56px] pb-[68px] sm:pb-[84px] px-[24px] max-w-[1200px] mx-auto bg-transparent relative z-10"
      aria-label="How Seance Works"
    >
      <LandingMergeSection ambientAlign="center">
        {/* Centered Header */}
        <div
          className={`max-w-[700px] mx-auto text-center mb-[48px] sm:mb-[56px] landing-header-reveal ${
            isRevealed ? "landing-header-reveal--visible" : ""
          }`}
        >
        <div className="inline-flex items-center gap-[8px] px-[14px] py-[5px] rounded-full seance-pill-track text-[11px] font-medium tracking-[0.16em] uppercase text-[#c3c3cc] mb-[16px]">
          <span className="w-[6px] h-[6px] rounded-full bg-[#5266eb]" aria-hidden="true" />
          <span>Methodology</span>
        </div>
        <h2 className="text-[32px] sm:text-[44px] font-[480] leading-[1.12] tracking-[-0.02em] text-[#ededf3] mb-[16px]">
          How Seance works.
        </h2>
        <p className="text-[16px] sm:text-[18px] font-normal leading-[1.55] text-[#c3c3cc] max-w-[590px] mx-auto">
          An auditable three-stage intelligence pipeline transforming complex parliamentary
          enactments into verifiable economic exposure.
        </p>
      </div>

      {/* Onboarding-Style Connected Progress Rail Above Cards (Desktop) */}
      <div
        className={`hidden md:flex items-center justify-between max-w-[820px] mx-auto mb-[28px] px-[16px] transition-opacity duration-700 ${
          isRevealed ? "opacity-100" : "opacity-0"
        }`}
        aria-hidden="true"
      >
        {STEPS.map((s, idx) => {
          const isActive = idx === activeStep;
          const isDone = idx < activeStep;
          return (
            <React.Fragment key={`rail-${s.step}`}>
              {idx > 0 && (
                <div className="relative flex-1 h-[2px] mx-[14px] rounded-full bg-white/[0.10] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#5266eb] via-[#7f92ff] to-[#c9d2ff] transition-all duration-700 ease-out rounded-full"
                    style={{
                      width:
                        idx === 1
                          ? activeStep >= 1
                            ? "100%"
                            : "0%"
                          : activeStep >= 2
                          ? "100%"
                          : "0%",
                    }}
                  />
                  {idx === activeStep && (
                    <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/90 to-transparent animate-flow-beam" />
                  )}
                </div>
              )}
              <div
                className={`flex items-center gap-[8px] px-[12px] py-[5px] rounded-full border text-[11px] font-mono uppercase tracking-[0.1em] transition-all duration-300 ${
                  isActive
                    ? "bg-[#5266eb]/25 border-[#5266eb]/60 text-white shadow-[0_0_20px_rgba(82,102,235,0.35)]"
                    : isDone
                    ? "bg-white/[0.08] border-white/[0.20] text-[#ededf3]"
                    : "bg-white/[0.03] border-white/[0.08] text-[#8d90a5]"
                }`}
              >
                <span
                  className={`w-[6px] h-[6px] rounded-full ${
                    isActive
                      ? "bg-[#8b9cff] animate-pulse"
                      : isDone
                      ? "bg-emerald-400"
                      : "bg-white/25"
                  }`}
                />
                <span>{s.stageTag}</span>
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {/* Three Equal-Height Liquid Glass Step Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-[20px] mb-[20px] relative z-10">
        {STEPS.map((step, idx) => {
          const isActive = idx === activeStep;
          const isCompleted = idx < activeStep;

          return (
            <button
              key={step.step}
              type="button"
              onClick={() => {
                setActiveStep(idx);
                setIsPaused(true);
              }}
              aria-current={isActive ? "step" : undefined}
              style={{ transitionDelay: `${(idx + 1) * 110}ms` }}
              className={`group text-left rounded-2xl p-[24px] sm:p-[28px] flex flex-col justify-between relative overflow-hidden focus:outline-none focus:ring-2 focus:ring-[#5266eb]/60 transition-all duration-500 ${
                isActive
                  ? "landing-glass-card landing-glass-card--active -translate-y-1"
                  : "landing-glass-card hover:-translate-y-0.5"
              } ${
                isRevealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
              }`}
            >
              {/* Top Row: Numbered Indicator + Stage Status */}
              <div>
                <div className="flex items-center justify-between gap-[12px] mb-[24px]">
                  <div
                    className={`relative w-[46px] h-[46px] rounded-full flex items-center justify-center text-[15px] font-mono font-medium transition-all duration-300 flex-shrink-0 ${
                      isActive
                        ? "bg-[#5266eb] text-white border border-white/30 shadow-[0_0_24px_rgba(82,102,235,0.55)]"
                        : isCompleted
                        ? "bg-[#5266eb]/20 text-[#ededf3] border border-[#5266eb]/50"
                        : "bg-white/[0.06] text-[#c3c3cc] border border-white/[0.14] group-hover:border-white/[0.26] group-hover:text-white"
                    }`}
                  >
                    <span>{step.step}</span>
                    {isActive && (
                      <span
                        className="absolute -inset-[5px] rounded-full border border-[#7c8dff]/60 animate-pulse-ring pointer-events-none"
                        aria-hidden="true"
                      />
                    )}
                  </div>

                  <span
                    className={`px-[12px] py-[4px] rounded-full text-[10.5px] font-mono tracking-wider uppercase border transition-colors ${
                      isActive
                        ? "bg-[#5266eb]/20 text-[#d3dcff] border-[#5266eb]/40"
                        : isCompleted
                        ? "bg-emerald-500/10 text-emerald-300/90 border-emerald-400/25"
                        : "bg-white/[0.04] text-[#c3c3cc]/80 border-white/[0.10]"
                    }`}
                  >
                    {isCompleted ? `✓ Complete` : isActive ? "Active Stage" : "Stage"}
                  </span>
                </div>

                {/* Step Title */}
                <h3 className="text-[20px] sm:text-[21px] font-[480] leading-[1.28] text-[#ededf3] group-hover:text-white mb-[10px] transition-colors">
                  {step.title}
                </h3>

                {/* Step Description */}
                <p className="text-[14px] sm:text-[15px] font-normal leading-[1.55] text-[#c3c3cc]">
                  {step.description}
                </p>
              </div>

              {/* Output Metric Footnote */}
              <div className="mt-[24px] pt-[16px] border-t border-white/[0.08] flex items-center justify-between text-[11.5px] font-mono">
                <span className={isActive ? "text-[#9fb0ff]" : "text-[#9295a8]"}>
                  {step.outputMetric}
                </span>
                <span
                  className={`transition-transform duration-200 ${
                    isActive ? "text-white translate-x-0.5" : "text-[#70707d] group-hover:translate-x-0.5"
                  }`}
                  aria-hidden="true"
                >
                  →
                </span>
              </div>

              {/* Animated Onboarding Step Progress Bar along bottom edge */}
              <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.05]" aria-hidden="true">
                {isActive && !isPaused ? (
                  <div
                    key={`progress-${activeStep}`}
                    style={{ "--step-duration": `${STEP_DURATION_MS}ms` } as React.CSSProperties}
                    className="h-full w-full bg-gradient-to-r from-[#5266eb] via-[#8b9cff] to-white/90 animate-step-progress"
                  />
                ) : isActive || isCompleted ? (
                  <div className="h-full w-full bg-gradient-to-r from-[#5266eb]/85 to-[#8b9cff]/70" />
                ) : null}
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive Live Pipeline Trace Strip + Structured Liquid Glass CTA */}
      <div
        className={`landing-glass-stage rounded-2xl p-[18px] sm:p-[22px] flex flex-col lg:flex-row lg:items-center justify-between gap-[16px] transition-all duration-700 ease-out ${
          isRevealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
        }`}
        style={{ transitionDelay: "380ms" }}
      >
        {/* Animated Active Stage Flow Tokens */}
        <div
          key={`trace-${activeStep}`}
          className="flex flex-col sm:flex-row sm:items-center gap-[12px] min-w-0 animate-stage-enter"
        >
          <span className="inline-flex items-center gap-[8px] text-[11px] font-mono uppercase tracking-[0.12em] text-[#9fb0ff] shrink-0">
            <span className="w-[7px] h-[7px] rounded-full bg-[#5266eb] animate-pulse" aria-hidden="true" />
            <span>{currentStage.flowLabel}</span>
          </span>

          <div className="flex flex-wrap items-center gap-[8px] text-[12px]">
            {currentStage.flowTokens.map((token, tokenIdx) => (
              <React.Fragment key={token}>
                <span className="px-[12px] py-[5px] rounded-full bg-white/[0.06] border border-white/[0.11] text-[#ededf3] whitespace-nowrap">
                  {token}
                </span>
                {tokenIdx < currentStage.flowTokens.length - 1 && (
                  <span className="text-[#7c8dff] font-mono text-[11px]" aria-hidden="true">
                    →
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Structured Glass CTA */}
        <Link
          href="/bills"
          className="seance-btn-glass h-[44px] px-[22px] text-[14px] shrink-0 group focus:outline-none focus:ring-2 focus:ring-[#5266eb]/50"
        >
          <span>Explore Verified Legislation</span>
          <svg
            className="w-[16px] h-[16px] flex-shrink-0 text-[#8b9cff] transition-transform duration-200 group-hover:translate-x-0.5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
          </svg>
        </Link>
      </div>

      {/* Subtle overall progress bar indicator for mobile */}
      <div className="md:hidden mt-[12px] h-[2px] w-full bg-white/[0.08] rounded-full overflow-hidden" aria-hidden="true">
        <div
          className="h-full bg-gradient-to-r from-[#5266eb] to-[#a7b4ff] transition-all duration-500"
          style={{ width: `${progressPercent}%` }}
        />
      </div>
      </LandingMergeSection>
    </section>
  );
}

export default MercuryHowItWorksSection;
