"use client";

import React from "react";
import Link from "next/link";
import { BrandEmblem } from "@/components/brand/BrandEmblem";
import { useScrollReveal } from "@/hooks/useScrollReveal";
import { LandingMergeSection } from "@/components/landing/LandingSectionFlow";

export function MercuryFooter() {
  const { ref, isRevealed } = useScrollReveal({ threshold: 0.15 });

  return (
    <footer
      data-testid="mercury-footer"
      className="bg-transparent relative z-10 text-[#c3c3cc]"
      aria-label="Site Footer"
    >
      {/* ------------------------------------------------------------------ */}
      {/* 1. FINAL CALL TO ACTION — LIQUID GLASS FEATURE PANEL               */}
      {/* ------------------------------------------------------------------ */}
      <div
        ref={ref}
        className="pt-[28px] pb-[64px] px-[24px] max-w-[1200px] mx-auto"
      >
        <LandingMergeSection ambientAlign="center">
        <div
          className={`landing-glass-stage rounded-[28px] px-[24px] sm:px-[48px] py-[60px] sm:py-[76px] text-center flex flex-col items-center relative overflow-hidden transition-[opacity,transform] duration-700 ease-out ${
            isRevealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
        >
          {/* Specular Top Edge */}
          <div
            className="pointer-events-none absolute inset-x-[48px] top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent"
            aria-hidden="true"
          />
          {/* Zenith Radial Glow */}
          <div
            className="pointer-events-none absolute -top-[110px] left-1/2 -translate-x-1/2 w-[480px] h-[240px] rounded-full bg-[#5266eb]/20 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col items-center">
            <div className="inline-flex items-center gap-[8px] px-[14px] py-[5px] rounded-full seance-pill-track text-[11px] font-medium tracking-[0.16em] uppercase text-[#c9d2ff] mb-[22px]">
              <span className="w-[6px] h-[6px] rounded-full bg-[#5266eb]" aria-hidden="true" />
              <span>Begin Your Analysis</span>
            </div>

            <h2 className="text-[34px] sm:text-[46px] lg:text-[54px] font-[480] leading-[1.1] tracking-[-0.02em] text-[#ededf3] mb-[18px] max-w-[720px]">
              Turn legislation into understanding.
            </h2>

            <p className="text-[16px] sm:text-[18px] text-[#c3c3cc] max-w-[560px] mb-[36px] leading-[1.55]">
              Navigate India&apos;s legislative landscape with institutional precision, empirical evidence,
              and verifiable corporate linkages.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-[14px] w-full sm:w-auto">
              <Link
                href="/workspace"
                className="seance-btn-primary bg-[#5266eb] w-full sm:w-auto sm:min-w-[224px] h-[48px] px-[28px] text-[15px] group focus:outline-none focus:ring-2 focus:ring-[#5266eb]/60"
              >
                <span>Explore Seance</span>
                <svg
                  className="w-[16px] h-[16px] flex-shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </Link>
              <Link
                href="/login"
                className="seance-btn-glass w-full sm:w-auto sm:min-w-[224px] h-[48px] px-[28px] text-[15px] focus:outline-none focus:ring-2 focus:ring-white/30"
              >
                Sign In to Tenant
              </Link>
            </div>
          </div>
        </div>
        </LandingMergeSection>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 2. INSTITUTIONAL LINK DIRECTORY                                    */}
      {/* ------------------------------------------------------------------ */}
      <div className="pt-[24px] pb-[56px] px-[24px] max-w-[1200px] mx-auto relative">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-[32px] mb-[48px]">
          {/* Brand Info */}
          <div className="col-span-2 md:col-span-1 space-y-[12px]">
            <Link href="/" className="inline-flex items-center gap-[10px] group">
              <span className="w-[32px] h-[32px] rounded-full bg-white/[0.06] border border-white/[0.12] flex items-center justify-center flex-shrink-0">
                <BrandEmblem size={18} variant="monochrome" className="text-[#ededf3] group-hover:text-white" />
              </span>
              <span className="text-[17px] font-[480] text-[#ededf3] group-hover:text-white transition-colors">
                Seance
              </span>
            </Link>
            <p className="text-[13px] text-[#9ea1b5] leading-relaxed">
              India Legislative Intelligence &amp; Market Impact Platform.
            </p>
          </div>

          {/* Platform */}
          <div className="space-y-[12px]">
            <div className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#ededf3]">
              Platform
            </div>
            <ul className="space-y-[10px] text-[14px]">
              <li>
                <Link href="/workspace" className="hover:text-white transition-colors">
                  Workspace
                </Link>
              </li>
              <li>
                <Link href="/overview" className="hover:text-white transition-colors">
                  System Overview
                </Link>
              </li>
              <li>
                <Link href="/portfolio" className="hover:text-white transition-colors">
                  Portfolio Exposure
                </Link>
              </li>
              <li>
                <Link href="/onboarding" className="hover:text-white transition-colors">
                  Interactive Tour
                </Link>
              </li>
            </ul>
          </div>

          {/* Legislation */}
          <div className="space-y-[12px]">
            <div className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#ededf3]">
              Legislation
            </div>
            <ul className="space-y-[10px] text-[14px]">
              <li>
                <Link href="/bills" className="hover:text-white transition-colors">
                  Bills Registry
                </Link>
              </li>
              <li>
                <Link href="/explorer" className="hover:text-white transition-colors">
                  Legislative Explorer
                </Link>
              </li>
              <li>
                <Link href="/states" className="hover:text-white transition-colors">
                  State Assemblies
                </Link>
              </li>
              <li>
                <Link href="/latest-bills" className="hover:text-white transition-colors">
                  Latest Enactments
                </Link>
              </li>
              <li>
                <Link href="/bills/compare" className="hover:text-white transition-colors">
                  Bill Comparison
                </Link>
              </li>
            </ul>
          </div>

          {/* Markets & Risk */}
          <div className="space-y-[12px]">
            <div className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#ededf3]">
              Markets &amp; Risk
            </div>
            <ul className="space-y-[10px] text-[14px]">
              <li>
                <Link href="/predictions" className="hover:text-white transition-colors">
                  Market Predictions
                </Link>
              </li>
              <li>
                <Link href="/risk" className="hover:text-white transition-colors">
                  Risk Matrix
                </Link>
              </li>
              <li>
                <Link href="/anticipation" className="hover:text-white transition-colors">
                  Anticipation Intelligence
                </Link>
              </li>
              <li>
                <Link href="/companies" className="hover:text-white transition-colors">
                  Corporate Universe
                </Link>
              </li>
              <li>
                <Link href="/sectors" className="hover:text-white transition-colors">
                  Economic Sectors
                </Link>
              </li>
            </ul>
          </div>

          {/* Governance & System */}
          <div className="space-y-[12px]">
            <div className="text-[11px] uppercase tracking-[0.14em] font-semibold text-[#ededf3]">
              Governance
            </div>
            <ul className="space-y-[10px] text-[14px]">
              <li>
                <a href="#research-principles" className="hover:text-white transition-colors">
                  Research Principles
                </a>
              </li>
              <li>
                <Link href="/coverage" className="hover:text-white transition-colors">
                  Platform Coverage
                </Link>
              </li>
              <li>
                <Link href="/latest-bills" className="hover:text-white transition-colors">
                  Latest Developments
                </Link>
              </li>
              <li>
                <Link href="/reports" className="hover:text-white transition-colors">
                  Institutional Reports
                </Link>
              </li>
              <li>
                <Link href="/settings" className="hover:text-white transition-colors">
                  Settings &amp; RBAC
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* ------------------------------------------------------------------ */}
        {/* 3. LEGAL & REGULATORY DISCLAIMER                                   */}
        {/* ------------------------------------------------------------------ */}
        <div className="pt-[20px] relative text-[12px] text-[#8d90a5] space-y-[12px] leading-relaxed">
          <p>
            <strong className="text-[#c3c3cc]">Regulatory &amp; Non-Advisory Notice:</strong> Seance provides
            quantitative legislative intelligence and econometric event-study research for analytical and
            educational purposes only. Nothing on this platform constitutes financial, investment, legal, or tax advice.
            Central and State legislative data are synthesized from public gazette records and parliamentary proceedings.
            Historical cumulative abnormal returns (CAR) are non-speculative statistical models and do not guarantee future performance.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-between pt-[16px] gap-[16px] text-[12px]">
            <div>© 2026 Seance Intelligence Systems. All rights reserved.</div>
            <div className="flex items-center gap-[24px]">
              <a href="#research-principles" className="hover:text-white transition-colors">
                Research Integrity
              </a>
              <Link href="/coverage" className="hover:text-white transition-colors">
                Coverage Provenance
              </Link>
              <Link href="/settings" className="hover:text-white transition-colors">
                Tenant Isolation
              </Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default MercuryFooter;
