"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { useCoverage } from "@/hooks/useCoverage";
import { LandingMergeSection } from "@/components/landing/LandingSectionFlow";

interface FeatureRow {
  id: string;
  title: string;
  description: string;
  badge: string;
  icon: string;
  preferredTab: "market" | "network";
}

const CAPABILITY_ROWS: FeatureRow[] = [
  {
    id: "bills",
    title: "Legislative intelligence and bill analysis",
    description: "Section-by-section statutory provision extraction and amendment lineage across Parliament.",
    badge: "Central & State",
    icon: "§",
    preferredTab: "market",
  },
  {
    id: "companies",
    title: "Company and sector exposure mapping",
    description: "Deterministic enterprise linkage connecting statutory rules to 70 monitored Indian corporations.",
    badge: "13 Sectors",
    icon: "☵",
    preferredTab: "network",
  },
  {
    id: "predictions",
    title: "Quantitative market-impact analysis for eligible Central bills",
    description: "Statistically calibrated cumulative abnormal returns (CAR) across 5 standardized post-event windows.",
    badge: "NSE/BSE Quant",
    icon: "↗",
    preferredTab: "market",
  },
  {
    id: "states",
    title: "State legislative and statutory intelligence",
    description: "Sub-national gazette coverage across 4 major states dedicated to compliance with zero stock predictions.",
    badge: "Firewalled",
    icon: "⚖",
    preferredTab: "network",
  },
  {
    id: "anticipation",
    title: "Anticipation and pre-event information monitoring",
    description: "Empirical news diffusion tracking regulatory leaks and media momentum before official introduction.",
    badge: "Pre-Event",
    icon: "⚡",
    preferredTab: "market",
  },
  {
    id: "reports",
    title: "Evidence-backed reports and stakeholder insights",
    description: "Actionable institutional briefs synthesized with direct citations to official gazettes and debates.",
    badge: "Auditable",
    icon: "◈",
    preferredTab: "market",
  },
];

const HORIZONS = [
  { id: "t1", label: "[-1,+1]", windowLabel: "T+1 Immediate", car: "+1.18% (p < 0.05)" },
  { id: "t3", label: "[-3,+3]", windowLabel: "T+3 Short-Term", car: "+2.46% (p < 0.05)" },
  { id: "t5", label: "[-5,+5]", windowLabel: "T+5 Post-Assent", car: "+3.42% (p < 0.05)" },
  { id: "t10", label: "[-10,+10]", windowLabel: "T+10 Extended", car: "+4.08% (p < 0.05)" },
];

const PIPELINE_STEPS = ["Parse Gazette", "Map Entities", "Estimate CAR", "Verify Provenance"];

export function MercuryCapabilitiesSection() {
  const { ref, isRevealed } = useScrollReveal({ threshold: 0.12 });
  const [activeTab, setActiveTab] = useState<"market" | "network">("market");
  const [activeRowId, setActiveRowId] = useState<string>("predictions");
  const [horizonIdx, setHorizonIdx] = useState<number>(2); // Defaults to T+5 Post-Assent
  const { coverage } = useCoverage();

  const predCount = coverage?.central?.predictions_count ?? 4700;
  const quantCount = coverage?.company?.quantitative_companies ?? 47;
  const activeHorizon = HORIZONS[horizonIdx];
  const activeStageIndex = activeTab === "network" ? 1 : 2;

  const handleSelectRow = (row: FeatureRow) => {
    setActiveRowId(row.id);
    setActiveTab(row.preferredTab);
  };

  return (
    <section
      id="capabilities"
      data-testid="mercury-capabilities"
      ref={ref}
      className="py-[68px] sm:py-[84px] px-[24px] max-w-[1200px] mx-auto bg-transparent relative z-10"
      aria-label="Platform Capabilities"
    >
      <LandingMergeSection ambientAlign="right">
        {/* Structured Section Header + Cleanly Anchored Unified Decision Hubs Bar */}
        <div
          className={`max-w-[780px] mb-[44px] landing-header-reveal ${
            isRevealed ? "landing-header-reveal--visible" : ""
          }`}
        >
        <div className="inline-flex items-center gap-[8px] px-[14px] py-[5px] rounded-full seance-pill-track text-[11px] font-medium tracking-[0.16em] uppercase text-[#c3c3cc] mb-[16px]">
          <span className="w-[6px] h-[6px] rounded-full bg-[#5266eb]" aria-hidden="true" />
          <span>Platform Capabilities</span>
        </div>
        <h2 className="text-[32px] sm:text-[44px] font-[480] leading-[1.12] tracking-[-0.02em] text-[#ededf3] mb-[16px]">
          Institutional tools for complex legislative landscapes.
        </h2>
        <p className="text-[16px] sm:text-[18px] font-normal leading-[1.55] text-[#c3c3cc]">
          Seance bridges dense parliamentary records with financial reality through econometric
          event studies, deterministic corporate networks, and auditable evidence provenance.
        </p>

        {/* Structured Liquid Glass Decision Hubs Bar */}
        <div className="mt-[28px] inline-flex flex-wrap items-center gap-[6px] p-[6px] rounded-2xl sm:rounded-full seance-pill-track">
          <span className="px-[12px] py-[6px] text-[#9ea1b5] font-mono text-[10.5px] uppercase tracking-[0.12em]">
            Unified Decision Hubs:
          </span>
          <Link
            href="/workspace"
            className="inline-flex items-center h-[36px] px-[16px] rounded-full bg-[#5266eb] hover:bg-[#465ae0] text-white text-[13px] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_4px_14px_rgba(82,102,235,0.4)] transition-all whitespace-nowrap"
          >
            Legislative Workspace
          </Link>
          <Link
            href="/overview"
            className="inline-flex items-center h-[36px] px-[14px] rounded-full hover:bg-white/[0.09] text-[#ededf3]/90 hover:text-white text-[13px] font-medium transition-all whitespace-nowrap"
          >
            System Observatory
          </Link>
          <Link
            href="/portfolio"
            className="inline-flex items-center h-[36px] px-[14px] rounded-full hover:bg-white/[0.09] text-[#ededf3]/90 hover:text-white text-[13px] font-medium transition-all whitespace-nowrap"
          >
            Portfolio Legislative Exposure
          </Link>
        </div>
      </div>

      {/* Balanced Two-Column Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-[24px] lg:gap-[32px] items-stretch">
        {/* Left Column: Interactive Liquid Glass Capability Rows (5 cols) */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-[12px]">
          {CAPABILITY_ROWS.map((row, idx) => {
            const isSelected = activeRowId === row.id;
            return (
              <div
                key={row.id}
                tabIndex={0}
                onClick={() => handleSelectRow(row)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSelectRow(row);
                  }
                }}
                style={{ transitionDelay: `${(idx + 1) * 70}ms` }}
                className={`w-full text-left p-[16px] rounded-xl cursor-pointer transition-all duration-300 ease-out group relative overflow-hidden focus:outline-none focus:ring-2 focus:ring-[#5266eb]/50 ${
                  isSelected
                    ? "landing-glass-card landing-glass-card--active"
                    : "landing-glass-card"
                } ${
                  isRevealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
                }`}
              >
                {/* Active vertical accent rail */}
                <span
                  className={`absolute left-0 top-[12px] bottom-[12px] w-[3px] rounded-r-full transition-all duration-300 ${
                    isSelected ? "bg-[#5266eb] opacity-100" : "bg-white/20 opacity-0 group-hover:opacity-60"
                  }`}
                  aria-hidden="true"
                />

                <div className="flex items-start gap-[14px] pl-[4px]">
                  <div
                    className={`w-[36px] h-[36px] rounded-xl border flex items-center justify-center font-mono text-[14px] shrink-0 transition-all duration-200 ${
                      isSelected
                        ? "bg-[#5266eb]/25 border-[#5266eb]/50 text-[#c9d2ff]"
                        : "bg-white/[0.05] border-white/[0.12] text-[#8b9cff] group-hover:bg-white/[0.09]"
                    }`}
                  >
                    {row.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-[8px] mb-[4px]">
                      <h3 className="text-[14.5px] font-[480] text-[#ededf3] leading-snug group-hover:text-white transition-colors">
                        {row.title}
                      </h3>
                      <span
                        className={`text-[10px] font-mono uppercase tracking-wider px-[10px] py-[2px] rounded-full border shrink-0 transition-colors ${
                          isSelected
                            ? "bg-[#5266eb]/20 text-[#d3dcff] border-[#5266eb]/40"
                            : "bg-white/[0.05] text-[#c3c3cc] border-white/[0.10]"
                        }`}
                      >
                        {row.badge}
                      </span>
                    </div>
                    <p className="text-[12.5px] text-[#c3c3cc]/90 leading-relaxed">
                      {row.description}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Column: Full-Height Liquid Glass Observatory Stage (7 cols) */}
        <div
          className={`lg:col-span-7 landing-glass-stage rounded-2xl p-[24px] sm:p-[28px] flex flex-col justify-between transition-all duration-700 ease-out relative overflow-hidden ${
            isRevealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
          }`}
          style={{ transitionDelay: "260ms" }}
        >
          {/* Subtle Ambient Rim Glow */}
          <div
            className="absolute -top-[110px] -right-[110px] w-[320px] h-[320px] rounded-full bg-[#5266eb]/15 blur-3xl pointer-events-none"
            aria-hidden="true"
          />

          {/* Top Observatory Header & Unified Pill Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-[16px] pb-[20px] border-b border-white/[0.09] relative z-10">
            <div>
              <div className="flex items-center gap-[8px] mb-[6px]">
                <span className="relative flex h-[8px] w-[8px]" aria-hidden="true">
                  <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-[#7c8dff]" />
                  <span className="relative inline-flex rounded-full h-[8px] w-[8px] bg-[#5266eb]" />
                </span>
                <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#c3c3cc]">
                  Platform Observatory Preview
                </span>
              </div>
              <h4 className="text-[19px] font-[480] text-[#ededf3] tracking-[-0.01em]">
                {activeTab === "market"
                  ? "Quantitative Market-Response Curve"
                  : "Statutory Transmission & Exposure Network"}
              </h4>
            </div>

            {/* Unified Pill Segmented Control */}
            <div className="inline-flex items-center gap-[4px] p-[4px] rounded-full seance-pill-track self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setActiveTab("market")}
                className={`h-[34px] px-[16px] text-[12.5px] font-medium rounded-full transition-all duration-200 whitespace-nowrap ${
                  activeTab === "market"
                    ? "bg-[#5266eb] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_12px_rgba(82,102,235,0.45)]"
                    : "text-[#c3c3cc] hover:text-white hover:bg-white/[0.06]"
                }`}
              >
                Event Study
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("network")}
                className={`h-[34px] px-[16px] text-[12.5px] font-medium rounded-full transition-all duration-200 whitespace-nowrap ${
                  activeTab === "network"
                    ? "bg-[#5266eb] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_12px_rgba(82,102,235,0.45)]"
                    : "text-[#c3c3cc] hover:text-white hover:bg-white/[0.06]"
                }`}
              >
                Exposure Map
              </button>
            </div>
          </div>

          {/* Interactive Animated Stage Canvas */}
          <div className="py-[24px] flex-1 flex flex-col justify-center relative z-10">
            {activeTab === "market" ? (
              /* VISUALIZATION A: Animated Market Impact Timeline Chart */
              <div key="market-view" className="w-full space-y-[20px] animate-stage-enter">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-[8px] text-[12px]">
                  <span className="font-mono text-[#ededf3] font-medium">
                    The Banking Laws (Amendment) Act, 2024
                  </span>
                  <span className="text-[11px] font-mono text-[#9ea1b5] uppercase tracking-wider">
                    Illustrative Event Study · T+5 CAR
                  </span>
                </div>

                {/* SVG Line Chart with Animated Draw + Active Beacon */}
                <div className="relative h-[232px] w-full bg-[#12131d]/80 rounded-xl p-[18px] border border-white/[0.09] shadow-inner flex items-center justify-center overflow-hidden">
                  <svg
                    viewBox="0 0 500 164"
                    className="w-full h-full overflow-visible"
                    aria-label="Cumulative Abnormal Return Timeline Chart"
                  >
                    <defs>
                      <linearGradient id="curveGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#5266eb" stopOpacity="0.40" />
                        <stop offset="100%" stopColor="#5266eb" stopOpacity="0.0" />
                      </linearGradient>
                      <linearGradient id="bandGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#9fb0ff" stopOpacity="0.14" />
                        <stop offset="100%" stopColor="#9fb0ff" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {/* Horizontal Gridlines */}
                    <line x1="20" y1="30" x2="480" y2="30" stroke="#70707d" strokeOpacity="0.18" strokeDasharray="3 3" />
                    <line x1="20" y1="80" x2="480" y2="80" stroke="#70707d" strokeOpacity="0.30" />
                    <line x1="20" y1="130" x2="480" y2="130" stroke="#70707d" strokeOpacity="0.18" strokeDasharray="3 3" />

                    {/* Event Marker at T0 (x = 160) */}
                    <line x1="160" y1="14" x2="160" y2="146" stroke="#c9d2ff" strokeOpacity="0.45" strokeDasharray="3 3" />
                    <rect x="166" y="10" width="134" height="18" rx="9" fill="rgba(82,102,235,0.22)" stroke="rgba(130,149,255,0.4)" />
                    <text x="233" y="22" fill="#ededf3" fontSize="9.5" textAnchor="middle" fontFamily="monospace">
                      T0: Enactment Tabled
                    </text>

                    {/* Confidence Interval Band Area */}
                    <polygon
                      points="20,80 90,75 160,78 230,55 310,48 400,38 480,32 480,95 400,105 310,110 230,118 160,82 90,85 20,80"
                      fill="url(#bandGradient)"
                    />

                    {/* Area under curve */}
                    <polygon
                      points="20,80 90,79 160,80 230,68 310,58 400,45 480,38 480,80 20,80"
                      fill="url(#curveGradient)"
                    />

                    {/* Main CAR Curve Path */}
                    <path
                      d="M 20 80 Q 90 79 160 80 T 230 68 T 310 58 T 400 45 T 480 38"
                      fill="none"
                      stroke="#6d7ff7"
                      strokeWidth="2.75"
                      strokeLinecap="round"
                      style={{
                        strokeDasharray: 540,
                        strokeDashoffset: isRevealed ? 0 : 540,
                        transition: "stroke-dashoffset 1.3s cubic-bezier(0.16, 1, 0.3, 1)",
                      }}
                    />

                    {/* Animated Signal Flow Overlay on Curve */}
                    <path
                      d="M 20 80 Q 90 79 160 80 T 230 68 T 310 58 T 400 45 T 480 38"
                      fill="none"
                      stroke="#ffffff"
                      strokeOpacity="0.65"
                      strokeWidth="1.5"
                      strokeDasharray="6 18"
                      className="animate-dash-flow"
                    />

                    {/* Node Points */}
                    {[
                      { cx: 20, cy: 80, label: "T-1" },
                      { cx: 90, cy: 79, label: "T-0.5" },
                      { cx: 160, cy: 80, label: "T0" },
                      { cx: 230, cy: 68, label: "T+1" },
                      { cx: 310, cy: 58, label: "T+2" },
                      { cx: 400, cy: 45, label: "T+3" },
                      { cx: 480, cy: 38, label: "T+5" },
                    ].map((pt, i) => (
                      <g key={i}>
                        {pt.cx === 480 && (
                          <circle
                            cx={pt.cx}
                            cy={pt.cy}
                            r="9"
                            fill="rgba(82,102,235,0.28)"
                            className="animate-pulse"
                          />
                        )}
                        <circle
                          cx={pt.cx}
                          cy={pt.cy}
                          r={pt.cx === 160 || pt.cx === 480 ? 4.5 : 3}
                          fill={pt.cx === 160 ? "#ffffff" : "#6d7ff7"}
                          stroke="#12131d"
                          strokeWidth="2"
                        />
                        <text x={pt.cx} y="156" fill="#9ea1b5" fontSize="9.5" textAnchor="middle" fontFamily="monospace">
                          {pt.label}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>

                {/* Interactive Horizon Selector Pills */}
                <div className="flex flex-wrap items-center justify-between gap-[8px]">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#9ea1b5]">
                    Inspect Estimation Window
                  </span>
                  <div className="inline-flex items-center gap-[4px] p-[4px] rounded-full bg-white/[0.04] border border-white/[0.09]">
                    {HORIZONS.map((h, idx) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => setHorizonIdx(idx)}
                        className={`h-[28px] px-[10px] rounded-full font-mono text-[11px] transition-all ${
                          horizonIdx === idx
                            ? "bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]"
                            : "text-[#9ea1b5] hover:text-white"
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quantitative Metric Badges */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-[12px] text-center font-mono">
                  <div className="p-[12px] rounded-xl bg-white/[0.04] border border-white/[0.09]">
                    <div className="text-[10px] text-[#9ea1b5] uppercase tracking-wider mb-[2px]">Event Window</div>
                    <div className="text-[13px] text-[#ededf3] font-medium">{activeHorizon.windowLabel}</div>
                  </div>
                  <div className="p-[12px] rounded-xl bg-[#5266eb]/12 border border-[#5266eb]/30">
                    <div className="text-[10px] text-[#b4c1ff] uppercase tracking-wider mb-[2px]">Abnormal Return</div>
                    <div className="text-[13px] text-white font-medium">{activeHorizon.car}</div>
                  </div>
                  <div className="p-[12px] rounded-xl bg-white/[0.04] border border-white/[0.09]">
                    <div className="text-[10px] text-[#9ea1b5] uppercase tracking-wider mb-[2px]">Model Coverage</div>
                    <div className="text-[13px] text-[#ededf3] font-medium">47 Quant Securities</div>
                  </div>
                </div>
              </div>
            ) : (
              /* VISUALIZATION B: Animated Legislative-to-Company Exposure Network */
              <div key="network-view" className="w-full space-y-[20px] animate-stage-enter">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-mono text-[#ededf3] font-medium">Statutory Linkage Graph</span>
                  <span className="text-[11px] font-mono text-[#9ea1b5] uppercase tracking-wider">
                    Deterministic Entity Topology
                  </span>
                </div>

                {/* Interactive Animated Node Network Diagram */}
                <div className="h-[232px] w-full bg-[#12131d]/80 rounded-xl p-[20px] border border-white/[0.09] shadow-inner flex items-center justify-center relative overflow-hidden">
                  {/* Animated Flowing SVG Connector Beams Behind Nodes */}
                  <svg
                    viewBox="0 0 460 160"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    <path
                      d="M 118 80 L 185 80"
                      stroke="#6d7ff7"
                      strokeWidth="1.75"
                      strokeDasharray="5 5"
                      className="animate-dash-flow"
                    />
                    <path
                      d="M 275 80 C 305 80, 305 36, 336 36"
                      fill="none"
                      stroke="#6d7ff7"
                      strokeWidth="1.75"
                      strokeDasharray="5 5"
                      className="animate-dash-flow"
                    />
                    <path
                      d="M 275 80 L 336 80"
                      fill="none"
                      stroke="#6d7ff7"
                      strokeWidth="1.75"
                      strokeDasharray="5 5"
                      className="animate-dash-flow"
                    />
                    <path
                      d="M 275 80 C 305 80, 305 124, 336 124"
                      fill="none"
                      stroke="#70707d"
                      strokeOpacity="0.6"
                      strokeWidth="1.25"
                      strokeDasharray="3 4"
                    />
                  </svg>

                  <div className="w-full max-w-[440px] grid grid-cols-3 items-center gap-[16px] text-center relative z-10">
                    {/* Column 1: Bill Node */}
                    <div className="flex flex-col items-center">
                      <div className="w-[100px] py-[12px] px-[8px] rounded-xl bg-[#1f2338] border border-[#5266eb]/70 flex flex-col items-center justify-center shadow-[0_0_24px_rgba(82,102,235,0.28)]">
                        <span className="text-[10px] font-mono uppercase text-[#9fb0ff]">Act 18</span>
                        <span className="text-[11.5px] font-medium text-white leading-tight mt-[2px]">Banking Reform</span>
                      </div>
                      <span className="text-[10px] text-[#9ea1b5] font-mono mt-[6px]">Enacted Law</span>
                    </div>

                    {/* Column 2: Sector Vector */}
                    <div className="flex flex-col items-center">
                      <div className="w-full py-[10px] px-[12px] rounded-xl bg-white/[0.06] border border-white/[0.16] text-[11px] text-[#ededf3] flex items-center justify-center gap-[6px] backdrop-blur-md">
                        <span className="w-[6px] h-[6px] rounded-full bg-[#6d7ff7] animate-pulse" />
                        <span className="whitespace-nowrap">BFSI Transmission</span>
                      </div>
                      <span className="text-[10px] text-[#9ea1b5] font-mono mt-[6px]">Sector Vector</span>
                    </div>

                    {/* Column 3: Corporate Entities */}
                    <div className="space-y-[8px]">
                      <div className="px-[10px] py-[6px] rounded-lg bg-[#23263a] border border-[#5266eb]/35 text-[11px] text-[#ededf3] flex items-center justify-between gap-[8px]">
                        <span>SBI (SBIN)</span>
                        <span className="text-[9px] text-[#9fb0ff] font-mono">QUANT</span>
                      </div>
                      <div className="px-[10px] py-[6px] rounded-lg bg-[#23263a] border border-[#5266eb]/35 text-[11px] text-[#ededf3] flex items-center justify-between gap-[8px]">
                        <span>HDFC Bank</span>
                        <span className="text-[9px] text-[#9fb0ff] font-mono">QUANT</span>
                      </div>
                      <div className="px-[10px] py-[6px] rounded-lg bg-[#161722] border border-white/[0.10] text-[10px] text-[#c3c3cc] flex items-center justify-between gap-[8px] opacity-80">
                        <span>NABARD</span>
                        <span className="text-[8.5px] text-amber-300/80 font-mono">QUARANTINE</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Statutory Separation Notice */}
                <div className="p-[14px] rounded-xl bg-white/[0.04] border border-white/[0.09] text-[12px] text-[#c3c3cc] flex flex-col sm:flex-row sm:items-center justify-between gap-[8px]">
                  <span>Isolated 23 non-listed statutory entities from equity models</span>
                  <span className="px-[10px] py-[3px] rounded-full bg-[#5266eb]/15 border border-[#5266eb]/35 text-[#b4c1ff] font-mono text-[11px] shrink-0">
                    Strict Firewall Active
                  </span>
                </div>
              </div>
            )}

            {/* Onboarding-Style Analytical Workflow Mini-Stepper */}
            <div className="mt-[24px] pt-[16px] border-t border-white/[0.08]">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-[8px]">
                {PIPELINE_STEPS.map((label, sIdx) => {
                  const isDone = sIdx < activeStageIndex;
                  const isNow = sIdx === activeStageIndex;
                  return (
                    <div
                      key={label}
                      className={`px-[10px] py-[8px] rounded-xl border text-[11px] font-mono flex items-center gap-[8px] transition-colors ${
                        isNow
                          ? "bg-[#5266eb]/18 border-[#5266eb]/45 text-white"
                          : isDone
                          ? "bg-white/[0.05] border-white/[0.12] text-[#ededf3]/90"
                          : "bg-white/[0.02] border-white/[0.06] text-[#8d90a5]"
                      }`}
                    >
                      <span
                        className={`w-[18px] h-[18px] rounded-full text-[9.5px] flex items-center justify-center shrink-0 ${
                          isNow
                            ? "bg-[#5266eb] text-white"
                            : isDone
                            ? "bg-emerald-400/20 text-emerald-300"
                            : "bg-white/[0.07] text-[#8d90a5]"
                        }`}
                      >
                        {isDone ? "✓" : sIdx + 1}
                      </span>
                      <span className="truncate">{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Card Footer with Direct Structured Glass CTA */}
          <div className="pt-[20px] border-t border-white/[0.09] flex flex-col sm:flex-row sm:items-center justify-between gap-[16px] relative z-10 text-[13px]">
            <div className="flex flex-wrap items-center gap-[10px] text-[#c3c3cc] font-mono text-[12px]">
              <span>
                Coverage:{" "}
                <strong className="text-[#ededf3] font-medium">
                  {typeof predCount === "number" ? predCount.toLocaleString() : "4,700"}
                </strong>{" "}
                Predictions
              </span>
              <span className="text-[#70707d]" aria-hidden="true">·</span>
              <span>
                Universe:{" "}
                <strong className="text-[#ededf3] font-medium">{quantCount}</strong> Quant Securities
              </span>
            </div>

            <Link
              href="/predictions"
              className="seance-btn-glass h-[40px] px-[18px] text-[13px] shrink-0 group focus:outline-none focus:ring-2 focus:ring-[#5266eb]/50"
            >
              <span>Explore All Econometric Models</span>
              <svg
                className="w-[15px] h-[15px] flex-shrink-0 text-[#8b9cff] transition-transform duration-200 group-hover:translate-x-0.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
              </svg>
            </Link>
          </div>
        </div>
      </div>
      </LandingMergeSection>
    </section>
  );
}

export default MercuryCapabilitiesSection;
