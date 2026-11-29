/**
 * components/landing/MercuryHero.tsx
 * ==================================
 * TASK 1.15J-R — Full-Bleed Atmospheric Hero Section.
 * Mercury Alpine Banking Aesthetic.
 *
 * Visual & Structural Invariants:
 * - 92–100vh full-bleed atmospheric landscape backdrop with minimalist contemporary workspace.
 * - Layered radial dark gradient overlay providing WCAG AAA text legibility without obscuring atmosphere.
 * - Smooth feathering into Onyx Canvas (#171721).
 * - Preserves hero-3d-atmosphere test container.
 * - Headline copy in arcadiaDisplay font-[480] line-height 1.1.
 * - Primary Cobalt pill CTA (#5266eb) & Secondary Ghost Outline CTA (#ededf3).
 */

"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useHeroScrollMerge } from "@/components/landing/LandingSectionFlow";

export function MercuryHero() {
  const [imageLoaded, setImageLoaded] = useState(false);
  const heroContentRef = useHeroScrollMerge();

  return (
    <section
      data-testid="mercury-hero"
      className="relative min-h-[88vh] sm:min-h-[94vh] w-full flex items-center justify-center overflow-x-clip bg-transparent pt-[88px] pb-[44px]"
      aria-label="Hero Introduction"
    >
      {/* ------------------------------------------------------------------ */}
      {/* 1. CINEMATIC ATMOSPHERIC PHOTOGRAPHIC BACKGROUND                   */}
      {/*    Multi-stop cubic ease-out alpha mask dissolves cleanly to 0     */}
      {/*    before the lower fold so Hero merges invisibly into the 3D      */}
      {/*    GhostFibers canvas and the rising Methodology section.          */}
      {/* ------------------------------------------------------------------ */}
      <div
        className="absolute inset-0 w-full h-full overflow-hidden select-none pointer-events-none z-0"
        style={{
          WebkitMaskImage:
            "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 36%, rgba(0,0,0,0.92) 50%, rgba(0,0,0,0.72) 63%, rgba(0,0,0,0.42) 75%, rgba(0,0,0,0.16) 85%, rgba(0,0,0,0.03) 92%, rgba(0,0,0,0) 97%)",
          maskImage:
            "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,1) 36%, rgba(0,0,0,0.92) 50%, rgba(0,0,0,0.72) 63%, rgba(0,0,0,0.42) 75%, rgba(0,0,0,0.16) 85%, rgba(0,0,0,0.03) 92%, rgba(0,0,0,0) 97%)",
        }}
      >
        <Image
          src="/images/mercury-hero-alpine.jpg"
          alt="Misty alpine mountains at blue hour with minimalist contemporary workspace"
          fill
          priority
          sizes="100vw"
          className={`object-cover object-center transition-opacity duration-1000 ${
            imageLoaded ? "opacity-58" : "opacity-0"
          }`}
          onLoad={() => setImageLoaded(true)}
        />

        {/* Deep dark atmospheric gradient overlay for WCAG AAA text legibility */}
        <div
          className="absolute inset-0 bg-radial-[circle_at_50%_40%] from-[#171721]/52 via-[#171721]/78 to-[#171721]/92"
          aria-hidden="true"
        />

        {/* Subtle alpine blue-hour ambient light rim */}
        <div
          className="absolute top-0 inset-x-0 h-[360px] bg-gradient-to-b from-[#5266eb]/12 via-[#1e1e2a]/18 to-transparent pointer-events-none"
          aria-hidden="true"
        />
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 2. 3D ATMOSPHERE COMPATIBILITY CONTAINER                           */}
      {/* ------------------------------------------------------------------ */}
      <div
        className="absolute inset-0 w-full h-full z-1 pointer-events-none opacity-45 mix-blend-screen"
        aria-hidden="true"
        data-testid="hero-3d-atmosphere"
      />

      {/* ------------------------------------------------------------------ */}
      {/* 3. HERO CONTENT STACK (MAX-WIDTH 700PX)                            */}
      {/* ------------------------------------------------------------------ */}
      <div
        ref={heroContentRef}
        className="relative z-10 w-full max-w-[700px] mx-auto px-[24px] text-center flex flex-col items-center will-change-transform"
      >
        {/* Liquid Glass Eyebrow Pill */}
        <div className="inline-flex items-center gap-[10px] mb-[28px] px-[16px] py-[7px] rounded-full seance-pill-track animate-fade-in">
          <span className="relative flex h-[8px] w-[8px]" aria-hidden="true">
            <span className="animate-pulse-ring absolute inline-flex h-full w-full rounded-full bg-[#7c8dff]" />
            <span className="relative inline-flex rounded-full h-[8px] w-[8px] bg-[#5266eb]" />
          </span>
          <span className="text-[11px] sm:text-[12px] font-medium tracking-[0.16em] uppercase text-[#ededf3]/90">
            SEANCE — LEGISLATIVE INTELLIGENCE
          </span>
        </div>

        {/* Main Headline */}
        <h1 className="text-[40px] sm:text-[54px] lg:text-[66px] font-[480] leading-[1.08] tracking-[-0.025em] text-[#ffffff] mb-[24px] animate-slide-up">
          Understand legislation.<br />
          <span className="bg-gradient-to-b from-[#ffffff] via-[#ededf3] to-[#b8bcd4] bg-clip-text text-transparent">
            See its impact on markets.
          </span>
        </h1>

        {/* Supporting Description */}
        <p className="text-[16px] sm:text-[18px] font-normal leading-[1.55] text-[#c3c3cc] max-w-[580px] mb-[40px] animate-slide-up animate-stagger-2">
          Transform complex Indian legislation into clear, evidence-backed intelligence about companies,
          industries, markets, and the people they affect.
        </p>

        {/* Structured Paired Action Controls */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-[14px] w-full sm:w-auto animate-slide-up animate-stagger-3">
          {/* Primary Cobalt CTA */}
          <Link
            href="/workspace"
            className="seance-btn-primary bg-[#5266eb] w-full sm:w-auto sm:min-w-[232px] h-[48px] px-[28px] text-[15px] group focus:outline-none focus:ring-2 focus:ring-[#5266eb]/60"
          >
            <span>Explore the Platform</span>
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

          {/* Secondary Liquid Glass CTA */}
          <a
            href="#how-it-works"
            className="seance-btn-glass w-full sm:w-auto sm:min-w-[232px] h-[48px] px-[28px] text-[15px] group focus:outline-none focus:ring-2 focus:ring-white/30"
          >
            <span>Discover How It Works</span>
            <svg
              className="w-[16px] h-[16px] flex-shrink-0 opacity-80 transition-transform duration-200 group-hover:translate-y-0.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M19 9l-7 7-7-7" />
            </svg>
          </a>
        </div>
      </div>
    </section>
  );
}

export default MercuryHero;
