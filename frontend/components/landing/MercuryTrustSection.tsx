"use client";

import React from "react";
import Link from "next/link";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { LandingMergeSection } from "@/components/landing/LandingSectionFlow";

interface Safeguard {
  number: string;
  title: string;
  summary: string;
  badge: string;
}

const SAFEGUARDS: Safeguard[] = [
  {
    number: "01",
    title: "Liquid Security Eligibility",
    summary:
      "Central Parliamentary enactments undergo econometric modeling exclusively on liquid securities listed on NSE and BSE.",
    badge: "Central Eligibility",
  },
  {
    number: "02",
    title: "Zero State Stock Predictions",
    summary:
      "Sub-national State legislation (AP, KA, KL, TS) provides statutory compliance and regulatory foresight with zero equity predictions.",
    badge: "Strict Firewall",
  },
  {
    number: "03",
    title: "Non-Listed Entity Isolation",
    summary:
      "Private enterprises and statutory bodies (23 monitored entities) are permanently quarantined from equity price forecasting tables.",
    badge: "Entity Quarantine",
  },
  {
    number: "04",
    title: "Objective Decision Support, Non-Advisory",
    summary:
      "Every analytical finding links directly to official gazettes and parliamentary transcripts, strictly adhering to non-advisory neutrality.",
    badge: "Evidence Provenance",
  },
];

export function MercuryTrustSection() {
  const { ref, isRevealed } = useScrollReveal({ threshold: 0.12 });

  return (
    <section
      id="research-principles"
      data-testid="mercury-trust-section"
      ref={ref}
      className="py-[68px] sm:py-[84px] px-[24px] max-w-[1200px] mx-auto bg-transparent relative z-10"
      aria-label="Trust and Research Principles"
    >
      <LandingMergeSection ambientAlign="balanced">
        {/* Section Header */}
        <div
          className={`max-w-[720px] mb-[44px] landing-header-reveal ${
            isRevealed ? "landing-header-reveal--visible" : ""
          }`}
        >
        <div className="inline-flex items-center gap-[8px] px-[14px] py-[5px] rounded-full seance-pill-track text-[11px] font-medium tracking-[0.16em] uppercase text-[#c3c3cc] mb-[16px]">
          <span className="w-[6px] h-[6px] rounded-full bg-[#5266eb]" aria-hidden="true" />
          <span>Institutional Safeguards</span>
        </div>
        <h2 className="text-[32px] sm:text-[44px] font-[480] leading-[1.12] tracking-[-0.02em] text-[#ededf3] mb-[16px]">
          Research principles and analytical safeguards.
        </h2>
        <p className="text-[16px] sm:text-[18px] font-normal leading-[1.55] text-[#c3c3cc]">
          Credibility requires boundaries. Seance enforces strict structural firewalls to ensure
          statutory facts and econometric forecasts remain disciplined, transparent, and verifiable.
        </p>
      </div>

      {/* Liquid Glass 4-Safeguard Grid (2x2 on desktop, 1-col on mobile) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-[20px] mb-[24px]">
        {SAFEGUARDS.map((item, idx) => (
          <div
            key={item.number}
            style={{ transitionDelay: `${(idx + 1) * 100}ms` }}
            className={`landing-glass-card rounded-2xl p-[24px] sm:p-[28px] flex flex-col justify-between group relative overflow-hidden transition-all duration-700 ease-out hover:-translate-y-0.5 ${
              isRevealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-5"
            }`}
          >
            {/* Subtle top hover highlight */}
            <div
              className="pointer-events-none absolute inset-x-[24px] top-0 h-px bg-gradient-to-r from-transparent via-[#7c8dff]/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300"
              aria-hidden="true"
            />

            <div>
              <div className="flex items-center justify-between gap-[12px] mb-[18px]">
                <span className="w-[36px] h-[36px] rounded-full bg-white/[0.06] border border-white/[0.12] group-hover:border-[#5266eb]/50 group-hover:bg-[#5266eb]/15 text-[12px] font-mono text-[#c3c3cc] group-hover:text-white font-medium flex items-center justify-center transition-all flex-shrink-0">
                  {item.number}
                </span>
                <span className="text-[10.5px] font-mono uppercase tracking-wider text-[#c9d2ff] px-[12px] py-[4px] rounded-full bg-white/[0.05] border border-white/[0.11]">
                  {item.badge}
                </span>
              </div>
              <h3 className="text-[19px] font-[480] text-[#ededf3] group-hover:text-white mb-[10px] leading-snug transition-colors">
                {item.title}
              </h3>
              <p className="text-[14px] text-[#c3c3cc] leading-relaxed">
                {item.summary}
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Liquid Glass Governance Verification Bar */}
      <div
        className={`landing-glass-stage rounded-2xl p-[20px] sm:p-[24px] flex flex-col sm:flex-row items-center justify-between gap-[16px] transition-all duration-700 ease-out ${
          isRevealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
        }`}
        style={{ transitionDelay: "420ms" }}
      >
        <div className="flex items-center gap-[14px] text-center sm:text-left">
          <div className="hidden sm:flex w-[42px] h-[42px] rounded-full bg-[#5266eb]/15 border border-[#5266eb]/35 text-[#9fb0ff] items-center justify-center shrink-0">
            <svg className="w-[20px] h-[20px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.75}
                d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
              />
            </svg>
          </div>
          <div>
            <span className="text-[14.5px] text-[#ededf3] font-medium block sm:inline">
              Review data governance specifications and backtested Brier scores.
            </span>
            <span className="hidden sm:inline text-[#9ea1b5] text-[14px]">
              {" "}
              — Auditable methodology documentation.
            </span>
          </div>
        </div>

        <Link
          href="/coverage"
          className="seance-btn-glass h-[44px] px-[20px] text-[13.5px] shrink-0 group focus:outline-none focus:ring-2 focus:ring-[#5266eb]/50"
        >
          <span>View Coverage Baseline</span>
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
      </LandingMergeSection>
    </section>
  );
}

export default MercuryTrustSection;
