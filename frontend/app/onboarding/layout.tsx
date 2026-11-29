/**
 * app/onboarding/layout.tsx
 * =========================
 * Dedicated full-screen layout for Seance's eight-stage onboarding experience.
 *
 * TASK 1.18 — Preserves GhostFibersBackground unchanged at the route layout level
 * (zero remounts, zero modifications to WebGL rendering or animation parameters).
 * Provides an open, full-viewport foreground canvas floating naturally above the
 * living particle-fiber field.
 */

import React from "react";
import type { Metadata } from "next";
import { GhostFibersBackground } from "@/components/onboarding/GhostFibersBackground";

export const metadata: Metadata = {
  title: "Workspace Setup · Seance",
  description:
    "Configure your Seance workspace for Indian legislative bill impact, corporate exposure, and econometric decision intelligence.",
};

export default function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative min-h-screen w-full bg-[#080808] text-[#ededf3] flex flex-col selection:bg-[#5266eb]/30 selection:text-[#ededf3] overflow-x-hidden">
      {/* Unmodified full-viewport Ghost Fibers animated canvas behind all foreground surfaces */}
      <GhostFibersBackground />

      {/* Open full-screen foreground onboarding layer */}
      <div className="relative z-10 flex flex-col flex-1 w-full min-h-screen">
        {children}
      </div>
    </div>
  );
}
