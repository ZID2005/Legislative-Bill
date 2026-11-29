/**
 * __tests__/pages/task-1-15k-landing-page-simplification.test.tsx
 * ==============================================================
 * Comprehensive verification test suite for TASK 1.15K:
 * LANDING PAGE SIMPLIFICATION, VISUAL REDESIGN & ANIMATION
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import LandingPage from "@/app/page";
import { MercuryNavbar } from "@/components/landing/MercuryNavbar";
import { MercuryHero } from "@/components/landing/MercuryHero";
import { MercuryHowItWorksSection } from "@/components/landing/MercuryHowItWorksSection";
import { MercuryCapabilitiesSection } from "@/components/landing/MercuryCapabilitiesSection";
import { MercuryStakeholderSection } from "@/components/landing/MercuryStakeholderSection";
import { MercuryTrustSection } from "@/components/landing/MercuryTrustSection";
import { MercuryFooter } from "@/components/landing/MercuryFooter";

// Mock next/image
vi.mock("next/image", () => ({
  __esModule: true,
  default: ({ src, alt, className, onLoad }: any) => {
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

describe("TASK 1.15K — Landing Page Simplification, Visual Redesign & Animation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("1. Absolute Preservation of Welcome Hero & Header", () => {
    it("preserves untouched welcome hero headline, description, and primary/secondary CTAs", () => {
      render(<MercuryHero />);

      expect(screen.getByText(/SEANCE — LEGISLATIVE INTELLIGENCE/i)).toBeInTheDocument();
      expect(screen.getByText(/Understand legislation./i)).toBeInTheDocument();
      expect(screen.getByText(/See its impact on markets./i)).toBeInTheDocument();
      expect(
        screen.getByText(
          /Transform complex Indian legislation into clear, evidence-backed intelligence about companies,/i
        )
      ).toBeInTheDocument();

      const exploreCta = screen.getByRole("link", { name: /Explore the Platform/i });
      expect(exploreCta).toHaveAttribute("href", "/workspace");
      expect(exploreCta.className).toContain("bg-[#5266eb]");

      const howItWorksCta = screen.getByRole("link", { name: /Discover How It Works/i });
      expect(howItWorksCta).toHaveAttribute("href", "#how-it-works");

      expect(screen.getByTestId("hero-3d-atmosphere")).toBeInTheDocument();
    });

    it("preserves untouched top navigation with 5 hubs and command palette trigger", () => {
      render(<MercuryNavbar />);

      expect(screen.getByRole("link", { name: /Seance · Home/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Platform$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Legislation$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Markets & Risk$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Corporate Intelligence$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Resources$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Search platform/i })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Log In/i })).toHaveAttribute("href", "/login");
    });
  });

  describe("2. Section 1 — How Seance Works (Reference B Minimal 3-Step)", () => {
    it("presents exactly 3 sequential stages with circular indicators and a single CTA", () => {
      render(<MercuryHowItWorksSection />);

      expect(screen.getByText(/How Seance works./i)).toBeInTheDocument();
      expect(screen.getByText("Understand legislation")).toBeInTheDocument();
      expect(screen.getByText("Seance processes bills and extracts their important provisions.")).toBeInTheDocument();

      expect(screen.getByText("Connect economic exposure")).toBeInTheDocument();
      expect(
        screen.getByText("Identify relevant sectors, companies, stakeholders, and statutory implications.")
      ).toBeInTheDocument();

      expect(screen.getByText("Explore decision intelligence")).toBeInTheDocument();
      expect(screen.getByText("Present evidence-backed quantitative and qualitative insights.")).toBeInTheDocument();

      expect(screen.getByText("01")).toBeInTheDocument();
      expect(screen.getByText("02")).toBeInTheDocument();
      expect(screen.getByText("03")).toBeInTheDocument();

      const cta = screen.getByRole("link", { name: /Explore Verified Legislation/i });
      expect(cta).toHaveAttribute("href", "/bills");
    });
  });

  describe("3. Section 2 — Platform Capabilities (Reference C Split Layout & Visual Storytelling)", () => {
    it("renders concise feature rows on one side and an interactive platform preview on the other", () => {
      render(<MercuryCapabilitiesSection />);

      expect(screen.getByText("Legislative intelligence and bill analysis")).toBeInTheDocument();
      expect(screen.getByText("Company and sector exposure mapping")).toBeInTheDocument();
      expect(screen.getByText("Quantitative market-impact analysis for eligible Central bills")).toBeInTheDocument();
      expect(screen.getByText("State legislative and statutory intelligence")).toBeInTheDocument();
      expect(screen.getByText("Anticipation and pre-event information monitoring")).toBeInTheDocument();
      expect(screen.getByText("Evidence-backed reports and stakeholder insights")).toBeInTheDocument();

      // Platform preview & SVG chart
      expect(screen.getByText(/Quantitative Market-Response Curve/i)).toBeInTheDocument();
      expect(screen.getByText(/Illustrative Event Study · T\+5 CAR/i)).toBeInTheDocument();

      // Switch to Exposure Map view
      const mapBtn = screen.getByRole("button", { name: /Exposure Map/i });
      fireEvent.click(mapBtn);
      expect(screen.getByText(/Statutory Transmission & Exposure Network/i)).toBeInTheDocument();
      expect(screen.getByText(/BFSI Transmission/i)).toBeInTheDocument();
      expect(screen.getByText(/Strict Firewall Active/i)).toBeInTheDocument();
    });

    it("provides quick workflow connectivity to Unified Decision Hubs with coverage invariants", () => {
      render(<MercuryCapabilitiesSection />);

      expect(screen.getByRole("link", { name: /Legislative Workspace/i })).toHaveAttribute("href", "/workspace");
      expect(screen.getByRole("link", { name: /System Observatory/i })).toHaveAttribute("href", "/overview");
      expect(screen.getByRole("link", { name: /Portfolio Legislative Exposure/i })).toHaveAttribute("href", "/portfolio");

      expect(screen.getByText("4,700")).toBeInTheDocument();
      expect(screen.getByText("47")).toBeInTheDocument();
    });
  });

  describe("4. Section 3 — Decision Intelligence for Stakeholders (Device Mockups)", () => {
    it("renders four stakeholder groups with clean benefits and toggles device previews", () => {
      render(<MercuryStakeholderSection />);

      expect(screen.getByText("Investors & Capital Allocators")).toBeInTheDocument();
      expect(screen.getByText("Business Owners & Corporate Counsel")).toBeInTheDocument();
      expect(screen.getByText("Analysts & Policy Researchers")).toBeInTheDocument();
      expect(screen.getByText("General Public & Civic Observers")).toBeInTheDocument();

      // Default investor mobile preview
      expect(screen.getByText(/PORTFOLIO RADAR/i)).toBeInTheDocument();
      expect(screen.getByText(/Banking Laws Amendment/i)).toBeInTheDocument();

      // Toggle to researcher desktop preview
      const researcherBtn = screen.getByRole("button", { name: /Analysts & Policy Researchers/i });
      fireEvent.click(researcherBtn);
      expect(screen.getByText("seance.intelligence/bills/compare")).toBeInTheDocument();
      expect(screen.getByText(/STATUTORY DIFF VIEWER/i)).toBeInTheDocument();

      // Toggle to general public summary
      const publicBtn = screen.getByRole("button", { name: /General Public & Civic Observers/i });
      fireEvent.click(publicBtn);
      expect(screen.getByText(/PLAIN-LANGUAGE CIVIC SUMMARY/i)).toBeInTheDocument();
      expect(screen.getByText("The Merchant Shipping Act, 2024")).toBeInTheDocument();
    });
  });

  describe("5. Section 4 — Trust and Research Principles (Compact 4 Safeguards)", () => {
    it("renders the 4 core safeguards concisely without excessive card walls", () => {
      render(<MercuryTrustSection />);

      expect(screen.getByText(/Research principles and analytical safeguards./i)).toBeInTheDocument();
      expect(screen.getByText("Liquid Security Eligibility")).toBeInTheDocument();
      expect(screen.getByText("Zero State Stock Predictions")).toBeInTheDocument();
      expect(screen.getByText("Non-Listed Entity Isolation")).toBeInTheDocument();
      expect(screen.getByText("Objective Decision Support, Non-Advisory")).toBeInTheDocument();

      const coverageLink = screen.getByRole("link", { name: /View Coverage Baseline/i });
      expect(coverageLink).toHaveAttribute("href", "/coverage");
    });
  });

  describe("6. Section 5 — Final Call to Action & Institutional Footer", () => {
    it("renders minimal closing conversion block and complete directory links", () => {
      render(<MercuryFooter />);

      expect(screen.getByText(/Turn legislation into understanding./i)).toBeInTheDocument();
      expect(
        screen.getByText(
          /Navigate India's legislative landscape with institutional precision, empirical evidence,/i
        )
      ).toBeInTheDocument();

      const primaryCta = screen.getByRole("link", { name: /Explore Seance/i });
      expect(primaryCta).toHaveAttribute("href", "/workspace");
      expect(primaryCta.className).toContain("bg-[#5266eb]");

      const secondaryCta = screen.getByRole("link", { name: /Sign In to Tenant/i });
      expect(secondaryCta).toHaveAttribute("href", "/login");

      expect(screen.getByText(/Regulatory & Non-Advisory Notice:/i)).toBeInTheDocument();
      expect(screen.getByText(/© 2026 Seance Intelligence Systems. All rights reserved./i)).toBeInTheDocument();
    });
  });

  describe("7. Full Landing Page Integration & DOM Cleanliness", () => {
    it("renders the simplified landing page with persistent 3D atmosphere and zero operational clutter", () => {
      render(<LandingPage />);

      expect(screen.getByTestId("landing-3d-atmosphere")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-hero")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-how-it-works")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-capabilities")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-stakeholders")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-trust-section")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-footer")).toBeInTheDocument();

      // Verifies internal operational telemetry strips remain strictly absent
      expect(screen.queryByText(/PRODUCTION ENGINE ONLINE/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/SOC-2 Audit Trail: Active/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Statutory Firewalls Locked/i)).not.toBeInTheDocument();
    });
  });
});

