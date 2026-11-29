"use client";

import React from "react";
import Link from "next/link";

interface FeaturedBill {
  id: string;
  title: string;
  actCode: string;
  stage: string;
  summary: string;
  exposures: string;
  signalDirection: string;
  dossierHref: string;
  eventStudyHref: string;
}

const FEATURED_BILLS: FeaturedBill[] = [
  {
    id: "banking-laws-2024",
    title: "The Banking Laws (Amendment) Bill, 2024",
    actCode: "Act 18 of 2024 · Central Level 1",
    stage: "Assented",
    summary:
      "Reforms corporate governance, nominee protections, and cooperative bank lending limits across public and private scheduled commercial banks.",
    exposures: "14 Quant Banks (State Bank of India, HDFC Bank, ICICI Bank, Kotak Mahindra, Axis Bank)",
    signalDirection: "Modelled Statistically Across T+5 Horizon",
    dossierHref: "/bills/the-banking-laws-amendment-bill-2024",
    eventStudyHref: "/predictions?search=Banking",
  },
  {
    id: "merchant-shipping-2024",
    title: "The Merchant Shipping Bill, 2024",
    actCode: "Act 21 of 2024 · Central Level 1",
    stage: "Assented",
    summary:
      "Modernizes maritime governance, repeals the 1958 Act, and establishes revised safety, cabotage, and vessel registration norms for Indian-flagged vessels.",
    exposures: "Shipping Corporation of India, Adani Ports & Special Economic Zone Ltd",
    signalDirection: "Modelled Statistically Across [-1,+1] Horizon",
    dossierHref: "/bills/the-merchant-shipping-bill-2024",
    eventStudyHref: "/predictions?search=Shipping",
  },
];

export function MercuryFeaturedIntelligenceSection() {
  return (
    <section
      id="featured-intelligence"
      data-testid="mercury-featured-intelligence"
      className="py-[72px] px-6 max-w-[1200px] mx-auto bg-transparent relative z-10"
      aria-label="Featured Legislative Intelligence"
    >
      {/* Atmospheric smooth merging light aura */}
      <div
        className="absolute -top-20 left-1/2 -translate-x-1/2 w-[600px] sm:w-[900px] h-[200px] bg-gradient-to-b from-[#5266eb]/10 via-[#5266eb]/[0.02] to-transparent rounded-[100%] blur-3xl pointer-events-none -z-10"
        aria-hidden="true"
      />
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 gap-4">
        <div>
          <div className="text-[12px] font-medium tracking-[0.14em] uppercase text-[#c3c3cc] mb-3">
            High-Impact Legislative Radar
          </div>
          <h2 className="text-[32px] sm:text-[42px] font-[480] leading-[1.15] text-[#ededf3]">
            Featured Legislative Intelligence
          </h2>
        </div>
        <Link
          href="/bills"
          className="inline-flex items-center gap-1.5 text-[15px] font-medium text-[#ededf3] hover:text-[#5266eb] transition-colors group shrink-0"
        >
          <span>Explore Complete Legislation Library</span>
          <span className="transition-transform group-hover:translate-x-1">→</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {FEATURED_BILLS.map((bill) => (
          <div
            key={bill.id}
            className="bg-[#1e1e2a] rounded-[12px] p-8 flex flex-col justify-between hover:bg-[#232332] transition-colors"
          >
            <div>
              {/* Header Badges */}
              <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] uppercase tracking-wider font-medium text-[#ededf3] px-2.5 py-0.5 rounded-[40px] bg-[#272735]">
                    {bill.stage}
                  </span>
                  <span className="text-[12px] font-mono text-[#70707d]">
                    {bill.actCode}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-[#c3c3cc]">
                  {bill.signalDirection}
                </span>
              </div>

              {/* Title */}
              <h3 className="text-[22px] font-[480] text-[#ededf3] mb-3 leading-snug">
                <Link
                  href={bill.dossierHref}
                  className="hover:text-white transition-colors"
                >
                  {bill.title}
                </Link>
              </h3>

              {/* Summary */}
              <p className="text-[14px] text-[#c3c3cc] leading-relaxed mb-6">
                {bill.summary}
              </p>

              {/* Corporate Exposures */}
              <div className="p-3.5 rounded-[8px] bg-[#171721] border border-[#70707d]/15 mb-6">
                <div className="text-[11px] uppercase tracking-wider text-[#70707d] mb-1 font-mono">
                  Corporate Exposure
                </div>
                <div className="text-[13px] text-[#ededf3] font-normal leading-snug">
                  {bill.exposures}
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="pt-4 border-t border-[#70707d]/15 flex items-center justify-between gap-4">
              <Link
                href={bill.dossierHref}
                className="text-[14px] font-medium text-[#ededf3] hover:text-[#5266eb] transition-colors flex items-center gap-1 group"
              >
                <span>Inspect Bill Dossier</span>
                <span className="transition-transform group-hover:translate-x-1">→</span>
              </Link>

              <Link
                href={bill.eventStudyHref}
                className="text-[14px] font-normal text-[#c3c3cc] hover:text-[#ededf3] transition-colors"
              >
                View Event Study
              </Link>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default MercuryFeaturedIntelligenceSection;
