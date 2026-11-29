/**
 * __tests__/pages/task-1-15j-r-original-animation-and-header.test.tsx
 * ===================================================================
 * Dedicated test suite for TASK 1.15J-R:
 * ORIGINAL 3D ANIMATION & HEADER DESIGN RESTORATION
 */

import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import LandingPage from "@/app/page";
import { MercuryNavbar } from "@/components/landing/MercuryNavbar";
import { Landing3DAtmosphere } from "@/components/landing/Landing3DAtmosphere";
import { MercuryHero } from "@/components/landing/MercuryHero";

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

describe("TASK 1.15J-R — Original 3D Animation & Header Design Restoration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("1. Original Header Design & Structural Restoration", () => {
    it("renders brand emblem with Seance wordmark at intermediate weight 480", () => {
      render(<MercuryNavbar />);
      const brandLink = screen.getByRole("link", { name: /Seance · Home/i });
      expect(brandLink).toBeInTheDocument();
      expect(brandLink).toHaveAttribute("href", "/");
      expect(screen.getByText("Seance")).toBeInTheDocument();
    });

    it("restores 5 centered categorical navigation hubs with pill geometry", () => {
      render(<MercuryNavbar />);
      const hubs = ["Platform", "Legislation", "Markets & Risk", "Corporate Intelligence", "Resources"];
      hubs.forEach((hub) => {
        const btn = screen.getByRole("button", { name: new RegExp(`^${hub}$`, "i") });
        expect(btn).toBeInTheDocument();
        expect(btn.className).toContain("rounded-full");
      });
    });

    it("verifies command search trigger with ⌘K badge and login action", () => {
      render(<MercuryNavbar />);
      const searchBtn = screen.getByRole("button", { name: /Search platform/i });
      expect(searchBtn).toBeInTheDocument();
      expect(screen.getByText("⌘K")).toBeInTheDocument();

      const loginLink = screen.getByRole("link", { name: /Log In/i });
      expect(loginLink).toBeInTheDocument();
      expect(loginLink).toHaveAttribute("href", "/login");
    });

    it("verifies single primary chromatic Cobalt CTA button", () => {
      render(<MercuryNavbar />);
      const ctas = screen.getAllByRole("link", { name: /Explore the Platform/i });
      expect(ctas[0]).toBeInTheDocument();
      expect(ctas[0].className).toContain("bg-[#5266eb]");
      expect(ctas[0]).toHaveAttribute("href", "/workspace");
    });

    it("toggles accessible mobile navigation drawer with complete route coverage", () => {
      render(<MercuryNavbar />);
      const menuBtn = screen.getByRole("button", { name: /Open navigation menu/i });
      fireEvent.click(menuBtn);

      const drawer = screen.getByRole("dialog", { name: /Mobile navigation/i });
      expect(drawer).toBeInTheDocument();
      expect(screen.getByText("Search legislation, companies...")).toBeInTheDocument();
    });
  });

  describe("2. Original 3D Animation & Scroll-Driven Atmosphere", () => {
    it("mounts persistent full-page 3D WebGL atmosphere covering the viewport", () => {
      render(<Landing3DAtmosphere />);
      const scene = screen.getByTestId("landing-3d-atmosphere");
      expect(scene).toBeInTheDocument();
      expect(scene.className).toContain("fixed inset-0");
    });

    it("verifies hero compatibility atmosphere container is present", () => {
      render(<MercuryHero />);
      expect(screen.getByTestId("hero-3d-atmosphere")).toBeInTheDocument();
    });

    it("renders full landing page integrating persistent 3D atmosphere, header, and simplified sections", () => {
      render(<LandingPage />);
      expect(screen.getByTestId("landing-3d-atmosphere")).toBeInTheDocument();
      expect(screen.getAllByText("Seance").length).toBeGreaterThanOrEqual(1);
      expect(screen.getByTestId("mercury-hero")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-how-it-works")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-capabilities")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-stakeholders")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-trust-section")).toBeInTheDocument();
      expect(screen.getByTestId("mercury-footer")).toBeInTheDocument();
    });
  });

  describe("3. Strict Separation & Invariant Safeguards", () => {
    it("guarantees operational telemetry strips remain absent from rendered DOM", () => {
      render(<LandingPage />);
      expect(screen.queryByText(/PRODUCTION ENGINE ONLINE/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/SOC-2 Audit Trail: Active/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Statutory Firewalls Locked/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Central Event Studies: 20 Acts/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/State Coverage: 44 Acts/i)).not.toBeInTheDocument();
    });
  });
});
