/**
 * app/page.tsx
 * ============
 * TASK 1.15K — Seance Landing Page Simplification, Visual Redesign & Animation.
 * Mercury-Inspired Minimal Fintech Experience.
 *
 * Architecture:
 * - Approved Welcome Hero preserved untouched (photographic backdrop + 3D WebGL atmosphere).
 * - Restored Mercury top navigation preserved untouched.
 * - Section 1 — How Seance Works: Minimal 3-step sequential workflow (Reference B).
 * - Section 2 — Platform Capabilities: Two-column split layout with interactive platform preview
 *   and animated market impact timeline (Reference C).
 * - Section 3 — Decision Intelligence for Stakeholders: 4 concise stakeholder perspectives
 *   with realistic device mockups (Investor mobile preview, compliance schedule, researcher diff).
 * - Section 4 — Trust & Research Principles: Compact 4-safeguard integrity framework.
 * - Section 5 — Final Call to Action & Institutional Directory Footer.
 */

"use client";

import React from "react";
import { Landing3DAtmosphere } from "@/components/landing/Landing3DAtmosphere";
import { LandingAmbientFlow } from "@/components/landing/LandingSectionFlow";
import { MercuryNavbar } from "@/components/landing/MercuryNavbar";
import { MercuryHero } from "@/components/landing/MercuryHero";
import { MercuryHowItWorksSection } from "@/components/landing/MercuryHowItWorksSection";
import { MercuryCapabilitiesSection } from "@/components/landing/MercuryCapabilitiesSection";
import { MercuryStakeholderSection } from "@/components/landing/MercuryStakeholderSection";
import { MercuryTrustSection } from "@/components/landing/MercuryTrustSection";
import { MercuryFooter } from "@/components/landing/MercuryFooter";

export default function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-[#171721] text-[#ededf3] selection:bg-[#5266eb] selection:text-white font-sans relative">
      {/* 1. Persistent Full-Page Scroll-Driven 3D WebGL Atmosphere */}
      <Landing3DAtmosphere />

      {/* 2. Continuous Unbroken Architectural Flow Weaving Across Sections */}
      <LandingAmbientFlow />

      {/* 3. Mercury Transparent-to-Frosted Top Navigation */}
      <MercuryNavbar />

      {/* 4. Main Page Content */}
      <main id="main-content" className="relative z-10">
        {/* Full-Bleed Photographic & 3D WebGL Hero (Untouched) */}
        <MercuryHero />

        {/* Section 1 — Three-Stage Methodology (How Seance Works - Reference B) */}
        <MercuryHowItWorksSection />

        {/* Section 2 — Platform Capabilities (Two-Column Split Layout - Reference C) */}
        <MercuryCapabilitiesSection />

        {/* Section 3 — Decision Intelligence for Stakeholders (Device Previews) */}
        <MercuryStakeholderSection />

        {/* Section 4 — Trust, Analytical Safeguards & Statutory Separation */}
        <MercuryTrustSection />
      </main>

      {/* 4. Section 5 — Final CTA and Institutional Footer */}
      <MercuryFooter />
    </div>
  );
}
