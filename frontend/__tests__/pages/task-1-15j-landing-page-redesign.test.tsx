/**
 * __tests__/pages/task-1-15j-landing-page-redesign.test.tsx
 * ========================================================
 * Comprehensive test suite for TASK 1.15J:
 * SEANCE LANDING PAGE PREMIUM REDESIGN (Mercury Alpine Banking Style)
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import LandingPage from "@/app/page";
import { MercuryNavbar } from "@/components/landing/MercuryNavbar";
import { MercuryHero } from "@/components/landing/MercuryHero";
import { MercuryIntroSection } from "@/components/landing/MercuryIntroSection";
import { MercuryHowItWorksSection } from "@/components/landing/MercuryHowItWorksSection";
import { MercuryCapabilitiesSection } from "@/components/landing/MercuryCapabilitiesSection";
import { MercurySpecializedPerspectivesSection } from "@/components/landing/MercurySpecializedPerspectivesSection";
import { MercuryFeaturedIntelligenceSection } from "@/components/landing/MercuryFeaturedIntelligenceSection";
import { MercuryStakeholderSection } from "@/components/landing/MercuryStakeholderSection";
import { MercuryTrustSection } from "@/components/landing/MercuryTrustSection";
import { MercuryFooter } from "@/components/landing/MercuryFooter";

// Mock next/image
vi.mock("next/image", () => ({
  __esModule: true,
  default: ({ src, alt, className, onLoad }: any) => {
    // Call onLoad to simulate immediate image load in jsdom
    if (onLoad) setTimeout(onLoad, 0);
    return <img src={src} alt={alt} className={className} data-testid="next-image-mock" />;
  },
}));

// Mock useCoverage hook
vi.mock("@/hooks/useCoverage", () => ({
  useCoverage: () => ({
    coverage: {
      central: { production_bills: 20, predictions_count: 4700 },
      state: { state_bills_count: 44 },
      company: { quantitative_companies: 47, total_companies: 70 },
      unified: { total_corporate_exposures: 104 },
    },
    loading: false,
    error: null,
  }),
}));

describe("TASK 1.15J — Seance Landing Page Premium Redesign (Mercury Style)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("1. Removal of Internal Operational Status Strips", () => {
    it("strictly verifies operational status strips are NOT in the rendered UI", () => {
      render(<LandingPage />);

      // Must be completely absent from rendered DOM (not just hidden with CSS)
      expect(screen.queryByText(/PRODUCTION ENGINE ONLINE/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/SOC-2 Audit Trail: Active/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Statutory Firewalls Locked/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Central Event Studies: 20 Acts/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/State Coverage: 44 Acts \(AP, KA, KL, TS\)/i)).not.toBeInTheDocument();
    });
  });

  describe("2. Mercury-Inspired Top Navigation (MercuryNavbar)", () => {
    it("renders brand mark, 5 central hub menus, search, login, and Cobalt primary CTA", () => {
      render(<MercuryNavbar />);

      expect(screen.getByText("Seance")).toBeInTheDocument();

      // 5 central hubs
      expect(screen.getByRole("button", { name: /^Platform$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Legislation$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Markets & Risk$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Corporate Intelligence$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Resources$/i })).toBeInTheDocument();

      // Search & Actions
      expect(screen.getByRole("button", { name: /Search platform/i })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Log In/i })).toBeInTheDocument();

      const cta = screen.getAllByRole("link", { name: /Explore the Platform/i });
      expect(cta[0]).toBeInTheDocument();
      expect(cta[0]).toHaveAttribute("href", "/workspace");
    });

    it("opens and closes dropdown menus on user interaction", () => {
      render(<MercuryNavbar />);

      const legBtn = screen.getByRole("button", { name: /Legislation/i });
      expect(legBtn).toHaveAttribute("aria-expanded", "false");

      fireEvent.click(legBtn);
      expect(legBtn).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("menu", { name: /Legislation submenu/i })).toBeInTheDocument();
      expect(screen.getByText("Bills Registry")).toBeInTheDocument();
      expect(screen.getByText("State Assemblies")).toBeInTheDocument();

      // Escape dismisses dropdown
      fireEvent.keyDown(legBtn, { key: "Escape" });
      expect(screen.queryByRole("menu", { name: /Legislation submenu/i })).not.toBeInTheDocument();
    });

    it("toggles mobile menu drawer on mobile trigger click", () => {
      render(<MercuryNavbar />);

      const menuBtn = screen.getByRole("button", { name: /Open navigation menu/i });
      fireEvent.click(menuBtn);

      const drawer = screen.getByRole("dialog", { name: /Mobile navigation/i });
      expect(drawer).toBeInTheDocument();
      expect(screen.getByText("Search legislation, companies...")).toBeInTheDocument();
    });
  });

  describe("3. Cinematic Full-Bleed Hero & 3D WebGL Atmosphere", () => {
    it("renders Mercury eyebrow, display headline, description, and primary/secondary CTAs", () => {
      render(<MercuryHero />);

      expect(screen.getByText(/SEANCE — LEGISLATIVE INTELLIGENCE/i)).toBeInTheDocument();
      expect(screen.getByText(/Understand legislation./i)).toBeInTheDocument();
      expect(screen.getByText(/See its impact on markets./i)).toBeInTheDocument();

      const primaryCta = screen.getByRole("link", { name: /Explore the Platform/i });
      expect(primaryCta).toHaveAttribute("href", "/workspace");
      expect(primaryCta.className).toContain("bg-[#5266eb]");

      const secondaryCta = screen.getByRole("link", { name: /Discover How It Works/i });
      expect(secondaryCta).toHaveAttribute("href", "#how-it-works");

      // Verifies 3D atmosphere canvas wrapper is mounted
      expect(screen.getByTestId("hero-3d-atmosphere")).toBeInTheDocument();
    });
  });

  describe("4. Section A — Platform Architecture & Federal-State Scope", () => {
    it("renders the 5 interconnected architecture pillars with functional links", () => {
      render(<MercuryIntroSection />);

      expect(screen.getByText(/Bridging legislative enactments and financial reality./i)).toBeInTheDocument();
      expect(screen.getByText("Parliamentary Legislation")).toBeInTheDocument();
      expect(screen.getByText("State Legislation")).toBeInTheDocument();
      expect(screen.getByText("Corporate Exposure Networks")).toBeInTheDocument();
      expect(screen.getByText("Quantitative Market Research")).toBeInTheDocument();
      expect(screen.getByText("Stakeholder Impact Intelligence")).toBeInTheDocument();

      expect(screen.getByRole("link", { name: /Explore Central Acts/i })).toHaveAttribute("href", "/bills");
      expect(screen.getByRole("link", { name: /View State Gazettes/i })).toHaveAttribute("href", "/states");
    });
  });

  describe("5. Section B — How Seance Works (Three-Stage Methodology)", () => {
    it("renders the 3 sequential analytical stages with clean minimal descriptions", () => {
      render(<MercuryHowItWorksSection />);

      expect(screen.getByText(/How Seance works./i)).toBeInTheDocument();
      expect(screen.getByText("Understand legislation")).toBeInTheDocument();
      expect(screen.getByText("Connect economic exposure")).toBeInTheDocument();
      expect(screen.getByText("Explore decision intelligence")).toBeInTheDocument();

      expect(screen.getByText("01")).toBeInTheDocument();
      expect(screen.getByText("02")).toBeInTheDocument();
      expect(screen.getByText("03")).toBeInTheDocument();
    });
  });

  describe("6. Section C — Platform Capabilities", () => {
    it("renders split-layout feature rows and interactive platform preview", () => {
      render(<MercuryCapabilitiesSection />);

      expect(screen.getByText(/Institutional tools for complex legislative landscapes./i)).toBeInTheDocument();
      expect(screen.getByText("Legislative intelligence and bill analysis")).toBeInTheDocument();
      expect(screen.getByText("Company and sector exposure mapping")).toBeInTheDocument();
      expect(screen.getByText("Quantitative market-impact analysis for eligible Central bills")).toBeInTheDocument();
      expect(screen.getByText("State legislative and statutory intelligence")).toBeInTheDocument();
      expect(screen.getByText("Anticipation and pre-event information monitoring")).toBeInTheDocument();
      expect(screen.getByText("Evidence-backed reports and stakeholder insights")).toBeInTheDocument();
    });
  });

  describe("7. Section D — Specialized Perspectives (Unified Decision Hubs)", () => {
    it("renders 3 decision hubs and dynamic coverage invariant figures", () => {
      render(<MercurySpecializedPerspectivesSection />);

      expect(screen.getByText(/Unified Decision Hubs/i)).toBeInTheDocument();
      expect(screen.getByText("Legislative Workspace")).toBeInTheDocument();
      expect(screen.getByText("Platform Coverage Overview")).toBeInTheDocument();
      expect(screen.getByText("Portfolio Legislative Exposure")).toBeInTheDocument();

      // Coverage counts from hook
      expect(screen.getByText("20")).toBeInTheDocument();
      expect(screen.getByText("44")).toBeInTheDocument();
      expect(screen.getByText("47")).toBeInTheDocument();
      expect(screen.getByText("4,700")).toBeInTheDocument();
      expect(screen.getByText("70")).toBeInTheDocument();
      expect(screen.getByText("104")).toBeInTheDocument();
    });
  });

  describe("8. Section E — Featured Legislative Intelligence", () => {
    it("renders verified real Central bills without fabricated metrics", () => {
      render(<MercuryFeaturedIntelligenceSection />);

      expect(screen.getByText(/Featured Legislative Intelligence/i)).toBeInTheDocument();
      expect(screen.getByText(/The Banking Laws \(Amendment\) Bill, 2024/i)).toBeInTheDocument();
      expect(screen.getByText(/The Merchant Shipping Bill, 2024/i)).toBeInTheDocument();

      expect(screen.getByRole("link", { name: /Explore Complete Legislation Library/i })).toHaveAttribute("href", "/bills");
    });
  });

  describe("9. Section F — Tailored Stakeholder Value", () => {
    it("explains value proposition for Investors, Business Owners, Analysts, and Public", () => {
      render(<MercuryStakeholderSection />);

      expect(screen.getByText("Investors & Capital Allocators")).toBeInTheDocument();
      expect(screen.getByText("Business Owners & Corporate Counsel")).toBeInTheDocument();
      expect(screen.getByText("Analysts & Policy Researchers")).toBeInTheDocument();
      expect(screen.getByText("General Public & Civic Observers")).toBeInTheDocument();
    });
  });

  describe("10. Section G — Trust & Research Principles", () => {
    it("explains statutory separation and non-advisory principles in accessible terms", () => {
      render(<MercuryTrustSection />);

      expect(screen.getByText(/Research principles and analytical safeguards./i)).toBeInTheDocument();
      expect(screen.getByText("Zero State Stock Predictions")).toBeInTheDocument();
      expect(screen.getByText("Liquid Security Eligibility")).toBeInTheDocument();
      expect(screen.getByText("Non-Listed Entity Isolation")).toBeInTheDocument();
      expect(screen.getByText("Objective Decision Support, Non-Advisory")).toBeInTheDocument();
    });
  });

  describe("11. Section H — Final CTA and Institutional Footer", () => {
    it("renders strong final conversion moment, directory columns, and legal disclaimer", () => {
      render(<MercuryFooter />);

      expect(screen.getByText(/Turn legislation into understanding./i)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Explore Seance/i })).toHaveAttribute("href", "/workspace");
      expect(screen.getByRole("link", { name: /Sign In to Tenant/i })).toHaveAttribute("href", "/login");

      expect(screen.getByText(/Regulatory & Non-Advisory Notice:/i)).toBeInTheDocument();
      expect(screen.getByText(/© 2026 Seance Intelligence Systems. All rights reserved./i)).toBeInTheDocument();
    });
  });
});
