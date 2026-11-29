"use client";

import React from "react";
import Link from "next/link";

interface Pillar {
  number: string;
  title: string;
  category: string;
  description: string;
  linkText: string;
  href: string;
}

const PILLARS: Pillar[] = [
  {
    number: "01",
    category: "Federal Scope",
    title: "Parliamentary Legislation",
    description:
      "Continuous tracking and statutory provision parsing across Lok Sabha and Rajya Sabha acts, gazette notifications, and standing committee amendment lineages.",
    linkText: "Explore Central Acts",
    href: "/bills",
  },
  {
    number: "02",
    category: "Sub-National Coverage",
    title: "State Legislation",
    description:
      "Comprehensive state assembly coverage across Andhra Pradesh, Karnataka, Kerala, and Telangana, dedicated exclusively to regulatory compliance and business intelligence.",
    linkText: "View State Gazettes",
    href: "/states",
  },
  {
    number: "03",
    category: "Enterprise Linkage",
    title: "Corporate Exposure Networks",
    description:
      "Deterministic mapping linking statutory provisions to 70 monitored Indian corporations, supply chains, tax obligations, and sector transmission vectors.",
    linkText: "Inspect Companies",
    href: "/companies",
  },
  {
    number: "04",
    category: "Empirical Rigor",
    title: "Quantitative Market Research",
    description:
      "Rigorous econometric event studies modeling cumulative abnormal returns (CAR) across 5 standardized post-event windows with statistical confidence intervals.",
    linkText: "Review Event Studies",
    href: "/predictions",
  },
  {
    number: "05",
    category: "Verifiable Clarity",
    title: "Stakeholder Impact Intelligence",
    description:
      "Translating dense legal text into objective, explainable insights tailored for institutional investors, corporate leadership, policy researchers, and the public.",
    linkText: "Browse Reports",
    href: "/reports",
  },
];

export function MercuryIntroSection() {
  return (
    <section
      id="platform-intro"
      data-testid="mercury-intro-section"
      className="py-[72px] px-6 max-w-[1200px] mx-auto bg-transparent relative z-10"
      aria-label="Platform Architecture Overview"
    >
      {/* Header */}
      <div className="max-w-[760px] mb-12">
        <div className="text-[12px] font-medium tracking-[0.14em] uppercase text-[#c3c3cc] mb-3">
          Platform Architecture
        </div>
        <h2 className="text-[32px] sm:text-[42px] font-[480] leading-[1.15] text-[#ededf3] mb-4">
          Bridging legislative enactments and financial reality.
        </h2>
        <p className="text-[16px] sm:text-[18px] font-normal leading-[1.5] text-[#c3c3cc]">
          Democratic legislation creates structural economic consequences. Seance establishes an unbroken,
          verifiable chain from legislative text to corporate exposure and quantitative market impact.
        </p>
      </div>

      {/* 5-Pillar Architecture Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {PILLARS.map((pillar, idx) => (
          <div
            key={pillar.number}
            className={`bg-[#1e1e2a] rounded-[12px] p-8 flex flex-col justify-between transition-colors hover:bg-[#232332] ${
              idx === 4 ? "md:col-span-2 lg:col-span-1" : ""
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span className="text-[12px] font-mono text-[#70707d]">
                  {pillar.number}
                </span>
                <span className="text-[11px] uppercase tracking-wider text-[#c3c3cc] px-2.5 py-0.5 rounded-[40px] bg-[#272735]">
                  {pillar.category}
                </span>
              </div>
              <h3 className="text-[21px] font-[480] leading-[1.3] text-[#ededf3] mb-3">
                {pillar.title}
              </h3>
              <p className="text-[15px] font-normal leading-[1.5] text-[#c3c3cc] mb-6">
                {pillar.description}
              </p>
            </div>

            <Link
              href={pillar.href}
              className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#ededf3] hover:text-[#5266eb] transition-colors group"
            >
              <span>{pillar.linkText}</span>
              <span className="transition-transform group-hover:translate-x-1">→</span>
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}

export default MercuryIntroSection;

