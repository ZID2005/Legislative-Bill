"use client";

import React from "react";
import Link from "next/link";
import { useCoverage } from "@/hooks/useCoverage";
import { formatNumber } from "@/lib/utils";

interface Perspective {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  description: string;
  actionText: string;
  href: string;
  highlights: string[];
}

const PERSPECTIVES: Perspective[] = [
  {
    id: "workspace",
    badge: "Personal Workbench",
    title: "Legislative Workspace",
    subtitle: "Custom active monitoring environment",
    description:
      "Your personalized monitoring desk with custom watchlists, monitored bills, tracked corporate exposures, real-time alert triggers, and Grounded AI Assistant.",
    actionText: "Launch Legislative Workspace",
    href: "/workspace",
    highlights: ["Monitored Bills", "Custom Watchlists", "Unread Alert Triggers"],
  },
  {
    id: "overview",
    badge: "System Observatory",
    title: "Platform Coverage Overview",
    subtitle: "System-wide statutory observatory",
    description:
      "Comprehensive platform-wide view across Central acts, 4 State Assemblies, corporate coverage tiers (L1/L2/L3), recent intake feeds, and analytical health.",
    actionText: "Open System Observatory",
    href: "/overview",
    highlights: ["Central & State Feeds", "Coverage Health", "Statutory Invariants"],
  },
  {
    id: "portfolio",
    badge: "Investor Focus",
    title: "Portfolio Legislative Exposure",
    subtitle: "Equity holdings exposure desk",
    description:
      "Assess direct and indirect portfolio equity sensitivity across 5 time horizons. Upload holdings CSV, inspect linkage rationales, and generate impact reports.",
    actionText: "Analyze Portfolio Legislative Exposure",
    href: "/portfolio",
    highlights: ["CSV Holdings Import", "5 Event Horizons", "Explainable Linkages"],
  },
];

export function MercurySpecializedPerspectivesSection() {
  const { coverage } = useCoverage();

  const centralCount = coverage?.central?.production_bills ?? 20;
  const stateCount = coverage?.state?.state_bills_count ?? 44;
  const quantCount = coverage?.company?.quantitative_companies ?? 47;
  const predCount = coverage?.central?.predictions_count ?? 4700;
  const compCount = coverage?.company?.total_companies ?? 70;
  const exposureCount = coverage?.unified?.total_corporate_exposures ?? 104;

  return (
    <section
      id="perspectives"
      data-testid="mercury-perspectives"
      className="py-[72px] px-6 max-w-[1200px] mx-auto bg-transparent relative z-10"
      aria-label="Unified Decision Hubs"
    >
      {/* Atmospheric smooth merging light aura */}
      <div
        className="absolute -top-20 left-1/2 -translate-x-1/2 w-[600px] sm:w-[900px] h-[200px] bg-gradient-to-b from-[#5266eb]/10 via-[#5266eb]/[0.02] to-transparent rounded-[100%] blur-3xl pointer-events-none -z-10"
        aria-hidden="true"
      />
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-4">
        <div>
          <div className="text-[12px] font-medium tracking-[0.14em] uppercase text-[#c3c3cc] mb-3">
            Tailored Workflows
          </div>
          <h2 className="text-[32px] sm:text-[42px] font-[480] leading-[1.15] text-[#ededf3]">
            Unified Decision Hubs
          </h2>
        </div>
        <p className="text-[15px] text-[#c3c3cc] max-w-[460px] leading-relaxed">
          Three specialized interfaces calibrated for individual workflow priorities: operational monitoring,
          macro-level observatory, and equity portfolio impact.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        {PERSPECTIVES.map((item) => (
          <div
            key={item.id}
            className="bg-[#1e1e2a] rounded-[12px] p-8 flex flex-col justify-between hover:bg-[#232332] transition-colors"
          >
            <div>
              <div className="flex items-center justify-between mb-5">
                <span className="text-[11px] uppercase tracking-wider text-[#c3c3cc] px-2.5 py-0.5 rounded-[40px] bg-[#272735]">
                  {item.badge}
                </span>
                <span className="text-[12px] font-mono text-[#70707d]">Perspective</span>
              </div>

              <h3 className="text-[22px] font-[480] text-[#ededf3] mb-2 leading-snug">
                {item.title}
              </h3>

              <div className="text-[13px] text-[#70707d] mb-4 font-normal">
                {item.subtitle}
              </div>

              <p className="text-[14px] text-[#c3c3cc] leading-relaxed mb-6">
                {item.description}
              </p>

              {/* Highlights tags */}
              <div className="flex flex-wrap gap-1.5 mb-8">
                {item.highlights.map((h, i) => (
                  <span
                    key={i}
                    className="text-[11px] text-[#ededf3]/80 px-2.5 py-1 rounded-[40px] bg-[#171721] border border-[#70707d]/20"
                  >
                    {h}
                  </span>
                ))}
              </div>
            </div>

            <Link
              href={item.href}
              className="inline-flex items-center justify-between w-full px-5 py-2.5 rounded-[32px] border border-[#70707d]/35 hover:border-[#ededf3] text-[#ededf3] text-[14px] font-medium transition-all group"
            >
              <span>{item.actionText}</span>
              <span className="transition-transform group-hover:translate-x-1">→</span>
            </Link>
          </div>
        ))}
      </div>

      {/* Coverage Invariants & Scale Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-[12px] bg-[#1e1e2a] text-center border border-[#70707d]/15">
          <div className="text-[26px] font-[480] font-mono text-[#ededf3]">{centralCount}</div>
          <div className="text-[12px] text-[#c3c3cc] mt-0.5 font-normal">Central Acts</div>
        </div>
        <div className="p-4 rounded-[12px] bg-[#1e1e2a] text-center border border-[#70707d]/15">
          <div className="text-[26px] font-[480] font-mono text-[#ededf3]">{stateCount}</div>
          <div className="text-[12px] text-[#c3c3cc] mt-0.5 font-normal">State Acts</div>
        </div>
        <div className="p-4 rounded-[12px] bg-[#1e1e2a] text-center border border-[#70707d]/15">
          <div className="text-[26px] font-[480] font-mono text-[#ededf3]">{quantCount}</div>
          <div className="text-[12px] text-[#c3c3cc] mt-0.5 font-normal">Quant Securities</div>
        </div>
        <div className="p-4 rounded-[12px] bg-[#1e1e2a] text-center border border-[#70707d]/15">
          <div className="text-[26px] font-[480] font-mono text-[#ededf3]">{formatNumber(predCount)}</div>
          <div className="text-[12px] text-[#c3c3cc] mt-0.5 font-normal">Predictions</div>
        </div>
        <div className="p-4 rounded-[12px] bg-[#1e1e2a] text-center border border-[#70707d]/15">
          <div className="text-[26px] font-[480] font-mono text-[#ededf3]">{compCount}</div>
          <div className="text-[12px] text-[#c3c3cc] mt-0.5 font-normal">Companies</div>
        </div>
        <div className="p-4 rounded-[12px] bg-[#1e1e2a] text-center border border-[#70707d]/15">
          <div className="text-[26px] font-[480] font-mono text-[#ededf3]">{exposureCount}</div>
          <div className="text-[12px] text-[#c3c3cc] mt-0.5 font-normal">Corporate Exposures</div>
        </div>
      </div>
    </section>
  );
}

export default MercurySpecializedPerspectivesSection;
