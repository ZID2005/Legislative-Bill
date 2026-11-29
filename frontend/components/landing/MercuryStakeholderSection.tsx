"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { LandingMergeSection } from "@/components/landing/LandingSectionFlow";

interface Stakeholder {
  id: "investors" | "business" | "researchers" | "public";
  stepCode: string;
  role: string;
  shortTitle: string;
  explanation: string;
  benefit: string;
  linkText: string;
  href: string;
}

const STAKEHOLDERS: Stakeholder[] = [
  {
    id: "investors",
    stepCode: "01",
    role: "Investors & Capital Allocators",
    shortTitle: "Investors",
    explanation: "Econometric market-impact forecasting and portfolio sensitivity across 5 post-event horizons.",
    benefit: "Isolate price-forming statutory events with statistically calibrated cumulative abnormal returns.",
    linkText: "Launch Portfolio Desk",
    href: "/portfolio",
  },
  {
    id: "business",
    stepCode: "02",
    role: "Business Owners & Corporate Counsel",
    shortTitle: "Corporate Counsel",
    explanation: "Proactive compliance schedules, statutory mandates, and sub-national state assembly tracking.",
    benefit: "Anticipate regulatory liabilities and licensing shifts before official enforcement deadlines.",
    linkText: "Explore State Gazettes",
    href: "/states",
  },
  {
    id: "researchers",
    stepCode: "03",
    role: "Analysts & Policy Researchers",
    shortTitle: "Policy Researchers",
    explanation: "Clause-by-clause statutory diffs, amendment lineages, and parliamentary debate transcripts.",
    benefit: "Verify complete empirical evidence provenance directly to official gazette notifications.",
    linkText: "Compare Legislation",
    href: "/bills/compare",
  },
  {
    id: "public",
    stepCode: "04",
    role: "General Public & Civic Observers",
    shortTitle: "General Public",
    explanation: "Plain-language statutory summaries and objective democratic transparency.",
    benefit: "Understand regional governance changes and consumer protections without dense legal jargon.",
    linkText: "Browse Explorer",
    href: "/explorer",
  },
];

const PERSONA_CYCLE_MS = 6000;

export function MercuryStakeholderSection() {
  const { ref, isRevealed } = useScrollReveal({ threshold: 0.12 });
  const [activeId, setActiveId] = useState<"investors" | "business" | "researchers" | "public">("investors");
  const [isPaused, setIsPaused] = useState(false);

  const activeIdx = STAKEHOLDERS.findIndex((s) => s.id === activeId);
  const activeStakeholder = STAKEHOLDERS[activeIdx] || STAKEHOLDERS[0];

  // Auto-step onboarding walkthrough across the 4 perspectives when idle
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
      setActiveId((curr) => {
        const idx = STAKEHOLDERS.findIndex((s) => s.id === curr);
        return STAKEHOLDERS[(idx + 1) % STAKEHOLDERS.length].id;
      });
    }, PERSONA_CYCLE_MS);

    return () => window.clearInterval(timer);
  }, [isRevealed, isPaused]);

  const handleStep = (delta: number) => {
    setIsPaused(true);
    const nextIdx = (activeIdx + delta + STAKEHOLDERS.length) % STAKEHOLDERS.length;
    setActiveId(STAKEHOLDERS[nextIdx].id);
  };

  return (
    <section
      id="stakeholders"
      data-testid="mercury-stakeholders"
      ref={ref}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="py-[68px] sm:py-[84px] px-[24px] max-w-[1200px] mx-auto bg-transparent relative z-10"
      aria-label="Stakeholder Intelligence"
    >
      <LandingMergeSection ambientAlign="left">
        {/* Section Header */}
        <div
          className={`max-w-[720px] mb-[44px] landing-header-reveal ${
            isRevealed ? "landing-header-reveal--visible" : ""
          }`}
        >
        <div className="inline-flex items-center gap-[8px] px-[14px] py-[5px] rounded-full seance-pill-track text-[11px] font-medium tracking-[0.16em] uppercase text-[#c3c3cc] mb-[16px]">
          <span className="w-[6px] h-[6px] rounded-full bg-[#5266eb]" aria-hidden="true" />
          <span>Stakeholder Value</span>
        </div>
        <h2 className="text-[32px] sm:text-[44px] font-[480] leading-[1.12] tracking-[-0.02em] text-[#ededf3] mb-[16px]">
          Tailored clarity for every decision-maker.
        </h2>
        <p className="text-[16px] sm:text-[18px] font-normal leading-[1.55] text-[#c3c3cc]">
          Legislation affects stakeholders differently. Seance delivers specialized perspectives calibrated
          for investment desks, corporate leadership, policy researchers, and citizens.
        </p>
      </div>

      {/* Balanced Grid: 4 Interactive Persona Step Cards + Anchored Liquid Glass Showcase Stage */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-[24px] lg:gap-[32px] items-stretch">
        {/* Left Column: 4 Liquid Glass Persona Selector Cards (6 cols) */}
        <div className="lg:col-span-6 flex flex-col justify-between gap-[14px]">
          {STAKEHOLDERS.map((s, idx) => {
            const isSelected = activeId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setActiveId(s.id);
                  setIsPaused(true);
                }}
                aria-pressed={isSelected}
                style={{ transitionDelay: `${(idx + 1) * 80}ms` }}
                className={`w-full text-left p-[20px] sm:p-[22px] rounded-2xl transition-all duration-400 ease-out relative overflow-hidden group focus:outline-none focus:ring-2 focus:ring-[#5266eb]/60 ${
                  isSelected
                    ? "landing-glass-card landing-glass-card--active"
                    : "landing-glass-card"
                } ${
                  isRevealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-5"
                }`}
              >
                {/* Active Left Rail */}
                <span
                  className={`absolute left-0 top-[16px] bottom-[16px] w-[3px] rounded-r-full transition-all duration-300 ${
                    isSelected ? "bg-[#5266eb] opacity-100" : "bg-white/20 opacity-0 group-hover:opacity-50"
                  }`}
                  aria-hidden="true"
                />

                <div className="pl-[6px]">
                  <div className="flex items-center justify-between gap-[12px] mb-[8px]">
                    <h3 className="text-[16.5px] sm:text-[17px] font-[480] text-[#ededf3] group-hover:text-white flex items-center gap-[10px] transition-colors">
                      <span
                        className={`w-[26px] h-[26px] rounded-full font-mono text-[11px] flex items-center justify-center border transition-all shrink-0 ${
                          isSelected
                            ? "bg-[#5266eb] border-white/25 text-white shadow-[0_0_12px_rgba(82,102,235,0.5)]"
                            : "bg-white/[0.05] border-white/[0.12] text-[#9ea1b5]"
                        }`}
                      >
                        {s.stepCode}
                      </span>
                      <span>{s.role}</span>
                    </h3>

                    <span
                      className={`text-[11px] font-mono px-[10px] py-[3px] rounded-full border shrink-0 transition-all ${
                        isSelected
                          ? "bg-[#5266eb]/20 text-[#c9d2ff] border-[#5266eb]/40"
                          : "bg-white/[0.04] text-[#9ea1b5] border-white/[0.09] group-hover:text-white"
                      }`}
                    >
                      {isSelected ? "Active" : "Preview →"}
                    </span>
                  </div>

                  <p className="text-[13.5px] text-[#c3c3cc] leading-relaxed mb-[12px]">
                    {s.explanation}
                  </p>

                  <div className="px-[14px] py-[10px] rounded-xl bg-white/[0.035] border border-white/[0.07] text-[12.5px] leading-snug">
                    <span className="text-[#8b9cff] font-medium mr-[6px]">Benefit:</span>
                    <span className="text-[#ededf3]/90">{s.benefit}</span>
                  </div>
                </div>

                {/* Animated Progress Line on Active Card */}
                <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.04]" aria-hidden="true">
                  {isSelected && !isPaused ? (
                    <div
                      key={`persona-bar-${activeId}`}
                      style={{ "--step-duration": `${PERSONA_CYCLE_MS}ms` } as React.CSSProperties}
                      className="h-full w-full bg-gradient-to-r from-[#5266eb] via-[#8b9cff] to-white/90 animate-step-progress"
                    />
                  ) : isSelected ? (
                    <div className="h-full w-full bg-gradient-to-r from-[#5266eb]/85 to-[#8b9cff]/70" />
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>

        {/* Right Column: Full-Height Anchored Liquid Glass Showcase Stage (6 cols) */}
        <div
          className={`lg:col-span-6 landing-glass-stage rounded-2xl p-[22px] sm:p-[28px] flex flex-col justify-between relative overflow-hidden transition-all duration-700 ease-out ${
            isRevealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
          }`}
          style={{ transitionDelay: "260ms" }}
        >
          {/* Ambient Luminous Stage Backdrop */}
          <div
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] h-[360px] rounded-full bg-[#5266eb]/16 blur-3xl pointer-events-none"
            aria-hidden="true"
          />

          {/* Stage Top Bar: Onboarding-Style Perspective Indicator + Controls */}
          <div className="flex items-center justify-between gap-[12px] pb-[16px] border-b border-white/[0.09] relative z-10">
            <div className="flex items-center gap-[10px] min-w-0">
              <span className="px-[10px] py-[3px] rounded-full bg-[#5266eb]/20 border border-[#5266eb]/40 text-[10.5px] font-mono uppercase tracking-wider text-[#c9d2ff] shrink-0">
                Step {activeStakeholder.stepCode} / 04
              </span>
              <span className="text-[13.5px] font-medium text-[#ededf3] truncate">
                {activeStakeholder.shortTitle} Lens
              </span>
            </div>

            <div className="flex items-center gap-[8px] shrink-0">
              <button
                type="button"
                onClick={() => handleStep(-1)}
                aria-label="Previous stakeholder perspective"
                className="w-[34px] h-[34px] rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.14] text-[#ededf3] flex items-center justify-center text-[13px] transition-colors"
              >
                ←
              </button>
              <button
                type="button"
                onClick={() => handleStep(1)}
                aria-label="Next stakeholder perspective"
                className="w-[34px] h-[34px] rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.14] text-[#ededf3] flex items-center justify-center text-[13px] transition-colors"
              >
                →
              </button>
            </div>
          </div>

          {/* Center Interactive Device / Window Preview */}
          <div className="py-[28px] flex-1 flex items-center justify-center relative z-10">
            <div key={activeId} className="w-full max-w-[430px] mx-auto animate-stage-enter">
              {activeId === "investors" && (
                /* INVESTOR MOBILE PREVIEW */
                <div className="w-[310px] sm:w-[336px] mx-auto rounded-[38px] bg-gradient-to-b from-[#1a1c2b] to-[#11121c] border border-white/[0.18] ring-4 ring-black/40 shadow-[0_28px_64px_-12px_rgba(0,0,0,0.8)] p-[18px] overflow-hidden relative">
                  {/* Phone Status Bar + Dynamic Island */}
                  <div className="flex items-center justify-between px-[6px] mb-[16px] text-[10px] font-mono text-[#c3c3cc]/80">
                    <span>9:41</span>
                    <div className="w-[84px] h-[18px] bg-[#090a10] rounded-full border border-white/[0.08]" />
                    <span>5G · 96%</span>
                  </div>

                  {/* Mobile Content */}
                  <div className="space-y-[12px]">
                    <div className="flex items-center justify-between text-[10.5px] font-mono text-[#9ea1b5] px-[2px]">
                      <span>SEANCE MOBILE</span>
                      <span className="text-[#8b9cff] flex items-center gap-[6px]">
                        <span className="w-[6px] h-[6px] rounded-full bg-[#5266eb] animate-pulse" />
                        PORTFOLIO RADAR
                      </span>
                    </div>

                    {/* Card 1: Bill Impact Alert */}
                    <div className="p-[14px] rounded-2xl bg-white/[0.05] border border-white/[0.11] space-y-[8px]">
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className="px-[8px] py-[2px] rounded-full bg-[#5266eb]/25 text-[#c9d2ff] border border-[#5266eb]/40">
                          EVENT T+5
                        </span>
                        <span className="text-[#c3c3cc]">Act 18/2024</span>
                      </div>
                      <div className="text-[14.5px] font-[480] text-[#ededf3] leading-snug">
                        Banking Laws Amendment
                      </div>
                      <div className="flex items-center justify-between pt-[8px] border-t border-white/[0.08] text-[11.5px]">
                        <span className="text-[#c3c3cc]">Portfolio Exposure:</span>
                        <span className="font-mono text-[#8b9cff] font-semibold">+3.42% CAR</span>
                      </div>
                    </div>

                    {/* Card 2: Affected Holdings */}
                    <div className="p-[14px] rounded-2xl bg-white/[0.035] border border-white/[0.09] space-y-[8px]">
                      <div className="text-[11px] font-medium text-[#c3c3cc]">Affected Monitored Holdings</div>
                      <div className="flex items-center justify-between text-[12px] font-mono text-[#ededf3]">
                        <span>SBIN · State Bank</span>
                        <span className="text-emerald-400">+4.1%</span>
                      </div>
                      <div className="flex items-center justify-between text-[12px] font-mono text-[#ededf3]">
                        <span>HDFCBANK · HDFC</span>
                        <span className="text-emerald-400">+2.8%</span>
                      </div>
                    </div>

                    {/* Confidence Pill */}
                    <div className="text-center py-[8px] px-[12px] rounded-xl bg-white/[0.04] border border-white/[0.07] text-[9.5px] text-[#9ea1b5] font-mono">
                      ILLUSTRATIVE PREVIEW · 95% STATISTICAL CONFIDENCE
                    </div>

                    <Link
                      href="/portfolio"
                      className="seance-btn-primary bg-[#5266eb] w-full h-[44px] px-[20px] text-[13.5px]"
                    >
                      Open Portfolio Workspace →
                    </Link>
                  </div>
                </div>
              )}

              {activeId === "business" && (
                /* BUSINESS OWNER MOBILE PREVIEW */
                <div className="w-[310px] sm:w-[336px] mx-auto rounded-[38px] bg-gradient-to-b from-[#1a1c2b] to-[#11121c] border border-white/[0.18] ring-4 ring-black/40 shadow-[0_28px_64px_-12px_rgba(0,0,0,0.8)] p-[18px] overflow-hidden relative">
                  <div className="flex items-center justify-between px-[6px] mb-[16px] text-[10px] font-mono text-[#c3c3cc]/80">
                    <span>9:41</span>
                    <div className="w-[84px] h-[18px] bg-[#090a10] rounded-full border border-white/[0.08]" />
                    <span>5G · 96%</span>
                  </div>

                  <div className="space-y-[12px]">
                    <div className="flex items-center justify-between text-[10.5px] font-mono text-[#9ea1b5] px-[2px]">
                      <span>COMPLIANCE RADAR</span>
                      <span className="text-[#8b9cff]">STATE &amp; CENTRAL</span>
                    </div>

                    <div className="p-[14px] rounded-2xl bg-white/[0.05] border border-white/[0.11] space-y-[8px]">
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className="px-[8px] py-[2px] rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30">
                          DEADLINE IN 90 DAYS
                        </span>
                        <span className="text-[#c3c3cc]">Karnataka Gazette</span>
                      </div>
                      <div className="text-[14.5px] font-[480] text-[#ededf3] leading-snug">
                        Industrial Employment Standing Orders
                      </div>
                      <p className="text-[11.5px] text-[#c3c3cc] leading-normal">
                        Mandates revised shift scheduling and digital workplace compliance records.
                      </p>
                    </div>

                    <div className="p-[14px] rounded-2xl bg-white/[0.035] border border-white/[0.09] space-y-[4px] text-[11.5px]">
                      <div className="text-[10px] text-[#9ea1b5] font-mono uppercase">Operational Impact</div>
                      <div className="text-[#ededf3]">Manufacturing &amp; Logistics Supply Chain</div>
                    </div>

                    <div className="text-center py-[8px] px-[12px] rounded-xl bg-white/[0.04] border border-white/[0.07] text-[9.5px] text-[#9ea1b5] font-mono">
                      ILLUSTRATIVE PREVIEW · STATUTORY INTELLIGENCE ONLY
                    </div>

                    <Link
                      href="/states"
                      className="seance-btn-primary bg-[#5266eb] w-full h-[44px] px-[20px] text-[13.5px]"
                    >
                      View State Gazettes →
                    </Link>
                  </div>
                </div>
              )}

              {activeId === "researchers" && (
                /* RESEARCHER DESKTOP BROWSER MOCKUP */
                <div className="w-full rounded-2xl bg-[#12131d]/95 border border-white/[0.15] shadow-[0_28px_64px_-12px_rgba(0,0,0,0.8)] overflow-hidden">
                  {/* Browser Titlebar */}
                  <div className="px-[16px] py-[12px] bg-white/[0.04] border-b border-white/[0.09] flex items-center gap-[8px]">
                    <div className="flex items-center gap-[6px]">
                      <span className="w-[10px] h-[10px] rounded-full bg-rose-400/75" />
                      <span className="w-[10px] h-[10px] rounded-full bg-amber-400/75" />
                      <span className="w-[10px] h-[10px] rounded-full bg-emerald-400/75" />
                    </div>
                    <div className="flex-1 max-w-[260px] mx-auto px-[12px] py-[4px] rounded-full bg-black/35 border border-white/[0.08] text-[10.5px] font-mono text-[#c3c3cc] text-center truncate">
                      seance.intelligence/bills/compare
                    </div>
                  </div>

                  {/* Browser Body */}
                  <div className="p-[20px] space-y-[16px]">
                    <div className="text-[11px] font-mono text-[#9ea1b5] flex items-center justify-between">
                      <span>STATUTORY DIFF VIEWER</span>
                      <span className="px-[8px] py-[2px] rounded-full bg-[#5266eb]/20 text-[#c9d2ff] border border-[#5266eb]/35">
                        100% PROVENANCE
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-[12px] text-[11.5px] font-mono">
                      <div className="p-[14px] rounded-xl bg-white/[0.03] border border-white/[0.09]">
                        <div className="text-[#9ea1b5] mb-[6px] text-[10.5px]">Lok Sabha Draft (Sec 12)</div>
                        <div className="text-[#ededf3]/80 leading-relaxed text-[11px]">
                          Nominee limits restricted to 2 persons per public account.
                        </div>
                      </div>
                      <div className="p-[14px] rounded-xl bg-[#5266eb]/12 border border-[#5266eb]/40">
                        <div className="text-[#b4c1ff] mb-[6px] text-[10.5px]">Assented Act (Sec 12)</div>
                        <div className="text-white leading-relaxed text-[11px]">
                          Expanded to 4 nominees with distinct percentage entitlements.
                        </div>
                      </div>
                    </div>

                    <div className="p-[12px] rounded-xl bg-white/[0.04] border border-white/[0.08] text-[11px] text-[#c3c3cc] flex items-center justify-between">
                      <span>Official Gazette Ref: No. 18 of 2024</span>
                      <span className="text-emerald-400 font-mono">Verified Citation ✓</span>
                    </div>

                    <Link
                      href="/bills/compare"
                      className="seance-btn-primary bg-[#5266eb] w-full h-[44px] px-[20px] text-[13.5px]"
                    >
                      Launch Statutory Comparison →
                    </Link>
                  </div>
                </div>
              )}

              {activeId === "public" && (
                /* GENERAL PUBLIC SUMMARY PREVIEW */
                <div className="w-full rounded-2xl bg-[#151624]/95 border border-white/[0.15] shadow-[0_28px_64px_-12px_rgba(0,0,0,0.8)] p-[24px] space-y-[16px]">
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#9ea1b5]">
                    <span>PLAIN-LANGUAGE CIVIC SUMMARY</span>
                    <span className="px-[10px] py-[2px] rounded-full bg-[#5266eb]/20 text-[#c9d2ff] border border-[#5266eb]/35">
                      CENTRAL BILL
                    </span>
                  </div>

                  <div className="space-y-[8px]">
                    <h4 className="text-[18px] font-[480] text-[#ededf3]">
                      The Merchant Shipping Act, 2024
                    </h4>
                    <p className="text-[13.5px] text-[#c3c3cc] leading-relaxed">
                      Replaces maritime rules from 1958 with stronger passenger ferry safety standards,
                      fair wages for Indian crew members, and streamlined coastal transport permits.
                    </p>
                  </div>

                  <div className="space-y-[10px] pt-[12px] border-t border-white/[0.09]">
                    <div className="text-[10.5px] font-mono uppercase tracking-wider text-[#9ea1b5]">
                      Who Is Affected?
                    </div>
                    <div className="flex flex-wrap gap-[8px] text-[12px]">
                      <span className="px-[12px] py-[4px] rounded-full bg-white/[0.07] border border-white/[0.12] text-[#ededf3]">
                        Coastal Commuters
                      </span>
                      <span className="px-[12px] py-[4px] rounded-full bg-white/[0.07] border border-white/[0.12] text-[#ededf3]">
                        Merchant Seafarers
                      </span>
                      <span className="px-[12px] py-[4px] rounded-full bg-white/[0.07] border border-white/[0.12] text-[#ededf3]">
                        Small Vessel Owners
                      </span>
                    </div>
                  </div>

                  <Link
                    href="/explorer"
                    className="seance-btn-primary bg-[#5266eb] w-full h-[44px] px-[20px] text-[13.5px]"
                  >
                    Explore Public Bill Summaries →
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* Stage Footer: Interactive Onboarding Step Pills */}
          <div className="pt-[16px] border-t border-white/[0.09] flex flex-wrap items-center justify-center gap-[8px] relative z-10">
            {STAKEHOLDERS.map((s) => {
              const isCurrent = s.id === activeId;
              return (
                <button
                  key={`stage-pill-${s.id}`}
                  type="button"
                  onClick={() => {
                    setActiveId(s.id);
                    setIsPaused(true);
                  }}
                  aria-label={`Show ${s.shortTitle} preview`}
                  className={`h-[34px] px-[14px] rounded-full text-[12px] font-medium transition-all ${
                    isCurrent
                      ? "bg-white/[0.14] text-white border border-white/[0.22] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
                      : "bg-white/[0.03] text-[#9ea1b5] border border-transparent hover:text-white hover:bg-white/[0.07]"
                  }`}
                >
                  {s.shortTitle}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      </LandingMergeSection>
    </section>
  );
}

export default MercuryStakeholderSection;
