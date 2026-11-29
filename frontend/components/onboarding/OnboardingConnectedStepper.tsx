/**
 * components/onboarding/OnboardingConnectedStepper.tsx
 * ====================================================
 * TASK 1.18 — Modern Restrained Eight-Stage Progress Navigation.
 *
 * Design Principles:
 * - Eight visually balanced stage markers connected by a smooth animated Cobalt track.
 * - Distinct states for completed (check), active (highlighted Cobalt indicator), and upcoming.
 * - Displays the current stage title calmly without mechanical completion percentages ("100%").
 * - Compact footprint floating naturally over GhostFibers on desktop, tablet, and mobile.
 * - Full keyboard accessibility, aria-current="step", and clickable revisit for completed/visited steps.
 */

"use client";

import React from "react";
import { cn } from "@/lib/utils";

// Backward-compatible metadata export (not rendered visually as heavy phase cards)
export interface OnboardingPhase {
  id: number;
  label: string;
  category: string;
  description: string;
  steps: number[];
}

export const ONBOARDING_PHASES: OnboardingPhase[] = [
  {
    id: 1,
    category: "FOUNDATION",
    label: "Workspace Foundation",
    description: "Establish your institutional workspace and analytical scope.",
    steps: [1, 2, 3],
  },
  {
    id: 2,
    category: "PREFERENCES",
    label: "Intelligence Preferences",
    description: "Configure the intelligence and monitoring experience.",
    steps: [4, 5, 6, 7],
  },
  {
    id: 3,
    category: "LAUNCH",
    label: "Workspace Launch",
    description: "Review your configuration and enter Seance.",
    steps: [8],
  },
];

export const DEFAULT_STAGE_LABELS = [
  "Welcome",
  "Organization Profile",
  "Analytical Persona",
  "Jurisdiction Coverage",
  "Starter Watchlist",
  "Alert Preferences",
  "Platform Overview",
  "Workspace Ready",
];

export interface OnboardingConnectedStepperProps {
  currentStep: number; // 1..8
  totalSteps?: number; // default 8
  stepTitle?: string;
  stageTitles?: string[];
  onPhaseSelect?: (step: number) => void;
  onStepSelect?: (step: number) => void;
  className?: string;
  maxStepReached?: number;
}

export function OnboardingConnectedStepper({
  currentStep,
  totalSteps = 8,
  stepTitle,
  stageTitles = DEFAULT_STAGE_LABELS,
  onPhaseSelect,
  onStepSelect,
  className,
  maxStepReached,
}: OnboardingConnectedStepperProps) {
  const handleSelect = onStepSelect || onPhaseSelect;
  const steps = Array.from({ length: totalSteps }, (_, i) => i + 1);
  const clampedStep = Math.max(1, Math.min(currentStep, totalSteps));
  const trackProgress =
    totalSteps > 1 ? ((clampedStep - 1) / (totalSteps - 1)) * 100 : 100;

  const resolvedStageTitle =
    stepTitle || stageTitles[clampedStep - 1] || `Stage ${clampedStep}`;

  return (
    <nav
      className={cn("w-full max-w-2xl mx-auto px-1 flex-shrink-0", className)}
      aria-label="Onboarding Progress Navigation"
      data-testid="onboarding-progress-indicator"
    >
      <div
        className="flex flex-col items-center gap-2.5"
        data-testid="onboarding-progress-stepper"
      >
        {/* Connected 8-stage horizontal rail */}
        <div className="relative w-full flex items-center justify-between">
          {/* Continuous base track */}
          <div
            aria-hidden="true"
            className="absolute left-3.5 right-3.5 top-1/2 -translate-y-1/2 h-[1.5px] bg-white/[0.10] rounded-full overflow-hidden pointer-events-none"
          >
            {/* Animated Mercury Cobalt active progress fill */}
            <div
              data-testid="onboarding-progress-track-fill"
              className="h-full bg-gradient-to-r from-[#5266eb] via-[#6e80f5] to-[#8f9eff] rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
              style={{ width: `${trackProgress}%` }}
            />
          </div>

          {steps.map((stepNum) => {
            const isCompleted = stepNum < clampedStep;
            const isActive = stepNum === clampedStep;
            const isVisited =
              typeof maxStepReached === "number" && stepNum <= maxStepReached;
            const isClickable = Boolean(
              handleSelect && (isCompleted || isActive || isVisited)
            );
            const labelForStep =
              stageTitles[stepNum - 1] || `Stage ${stepNum}`;

            return (
              <button
                key={stepNum}
                type="button"
                onClick={() => isClickable && handleSelect?.(stepNum)}
                disabled={!isClickable}
                title={labelForStep}
                aria-label={`Step ${stepNum} of ${totalSteps}: ${labelForStep}${
                  isCompleted
                    ? " (Completed)"
                    : isActive
                    ? " (Current)"
                    : " (Upcoming)"
                }`}
                aria-current={isActive ? "step" : undefined}
                data-testid={`step-indicator-${stepNum}`}
                data-step-state={
                  isCompleted ? "completed" : isActive ? "active" : "upcoming"
                }
                className={cn(
                  "relative z-10 w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-medium tabular-nums transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb] focus-visible:ring-offset-2 focus-visible:ring-offset-[#080808] flex-shrink-0",
                  isClickable ? "cursor-pointer" : "cursor-default",
                  isCompleted
                    ? "bg-[#5266eb] text-white border border-[#7283f5]/60 shadow-[0_2px_10px_-2px_rgba(82,102,235,0.65)] hover:bg-[#6073f0]"
                    : isActive
                    ? "bg-[#1e1e2a] text-[#ededf3] border-[1.5px] border-[#5266eb] shadow-[0_0_0_4px_rgba(82,102,235,0.22)] font-semibold scale-110"
                    : isVisited
                    ? "bg-[#1e1e2a]/90 text-[#c3c3cc] border border-white/[0.22] hover:border-white/[0.38] hover:text-[#ededf3]"
                    : "bg-[#171721]/85 text-[#70707d] border border-white/[0.12]"
                )}
              >
                {isCompleted ? (
                  <svg
                    className="w-3.5 h-3.5 text-white"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2.75}
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                ) : (
                  <span>{stepNum}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Calm Current Stage Context Line (zero mechanical percentages) */}
        <div
          className="flex items-center justify-center gap-2 text-xs text-[#c3c3cc]"
          data-testid="onboarding-current-stage-label"
        >
          <span className="text-[#70707d] tabular-nums">
            Step {clampedStep} of {totalSteps}
          </span>
          <span className="text-white/20" aria-hidden="true">
            ·
          </span>
          <span className="font-medium text-[#ededf3] tracking-[-0.01em]">
            {resolvedStageTitle}
          </span>
        </div>
      </div>
    </nav>
  );
}

// Named alias for semantic clarity & backward compatibility
export const MinimalNumberedStepper = OnboardingConnectedStepper;

export default OnboardingConnectedStepper;
