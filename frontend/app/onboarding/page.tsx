/**
 * app/onboarding/page.tsx
 * =======================
 * TASK 1.18 — SEANCE FULL-SCREEN ONBOARDING EXPERIENCE REDESIGN.
 *
 * Full-viewport institutional onboarding journey floating openly over the preserved
 * GhostFibers WebGL particle-fiber background:
 * - Minimal header (`SEANCE / WORKSPACE SETUP`) + subtle `Reset Draft` with confirmation.
 * - Modern compact 8-stage progress navigation with animated Cobalt track and stage title.
 * - Layout-flexible compositions across all 8 stages (no rigid dialogue-box shell).
 * - Coordinated exit/enter stage motion, blur-to-sharp headings, and strict reduced-motion support.
 * - Full preservation of validation, draft/completed/handoff persistence, browser Back/Forward
 *   history, backend organization sync, watchlist seeding, alert preferences, and Command Center handoff.
 */

"use client";

import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { watchlistsApi } from "@/lib/api/watchlists";
import { alertsApi } from "@/lib/api/alerts";
import { authApi } from "@/lib/api/auth";
import {
  saveOnboardingHandoff,
  normalizePersona,
  OnboardingHandoffData,
  ONBOARDING_DRAFT_KEY,
  ONBOARDING_COMPLETED_KEY,
  ONBOARDING_HANDOFF_KEY,
} from "@/lib/onboarding/handoff";
import { OnboardingConnectedStepper } from "@/components/onboarding/OnboardingConnectedStepper";
import {
  OnboardingStageContent,
  OnboardingState,
  VerifiedOrganizationInfo,
  STAGE_SHORT_TITLES,
  JURISDICTION_OPTIONS,
} from "@/components/onboarding/OnboardingStageContent";

export type { OnboardingState };

// ---------------------------------------------------------------------------
// Defaults & Constants
// ---------------------------------------------------------------------------

const DEFAULT_STATE: OnboardingState = {
  step: 1,
  maxStepReached: 1,
  isCompleted: false,
  orgName: "My Organization",
  industryFocus: "Institutional Equity Research",
  teamSize: "5-20",
  persona: "Equity Research Analyst",
  selectedJurisdictions: ["CENTRAL", "KA", "TS"],
  selectedBills: ["bill_01_telecom_2023", "bill_02_dpdp_2023"],
  digestFrequency: "DAILY",
  inAppAlerts: true,
  emailAlerts: false,
};

const STORAGE_KEY = ONBOARDING_DRAFT_KEY;
const COMPLETED_KEY = ONBOARDING_COMPLETED_KEY;
const HANDOFF_KEY = ONBOARDING_HANDOFF_KEY;
const TOTAL_STEPS = 8;
const OPTIONAL_STEPS = new Set([5, 6]);

// Maps onboarding starter bill selections to verified canonical repository IDs
// so watchlist seeding succeeds cleanly against the live backend catalog.
const CANONICAL_WATCHLIST_BILL_IDS: Record<string, string> = {
  bill_01_telecom_2023: "the-bharatiya-vayuyan-vidheyak-2024",
  bill_02_dpdp_2023: "the-banking-laws-amendment-bill-2024",
  bill_04_mines_minerals_2023:
    "the-oilfields-regulation-and-development-amendment-bill-2024",
  ts_act_2024_03: "telangana-vs-bill-12-2024",
  ka_act_2024_01: "karnataka-vs-bill-28-2024",
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export default function OnboardingPage() {
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [mounted, setMounted] = useState(false);
  const [state, setState] = useState<OnboardingState>(DEFAULT_STATE);
  const [displayStep, setDisplayStep] = useState<number>(1);
  const [transitionPhase, setTransitionPhase] = useState<
    "idle" | "exiting" | "entering"
  >("idle");
  const [direction, setDirection] = useState<"forward" | "backward">("forward");

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [verifiedOrg, setVerifiedOrg] =
    useState<VerifiedOrganizationInfo | null>(null);
  const [canUpdateOrg, setCanUpdateOrg] = useState<boolean | null>(null);
  const [modifiedSinceCompletion, setModifiedSinceCompletion] = useState(false);

  const hasHydrated = useRef(false);
  const currentStepRef = useRef<number>(1);
  const userNavigatedRef = useRef(false);
  const userEditedOrgRef = useRef(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resetConfirmRef = useRef<HTMLDivElement | null>(null);
  const resetTriggerRef = useRef<HTMLButtonElement | null>(null);

  // Push step to browser history while preserving Next.js App Router internal state
  const pushStepHistory = useCallback((stepNum: number) => {
    if (typeof window === "undefined" || !window.history?.pushState) return;
    try {
      const existing =
        window.history.state && typeof window.history.state === "object"
          ? window.history.state
          : {};
      const url = `${window.location.pathname}${window.location.search}`;
      window.history.pushState({ ...existing, step: stepNum }, "", url);
    } catch {
      // Ignore in restricted sandboxes
    }
  }, []);

  // Replace current history state so initial step is addressable via browser Back
  const replaceStepHistory = useCallback((stepNum: number) => {
    if (typeof window === "undefined" || !window.history?.replaceState) return;
    try {
      const existing =
        window.history.state && typeof window.history.state === "object"
          ? window.history.state
          : {};
      const url = `${window.location.pathname}${window.location.search}`;
      window.history.replaceState({ ...existing, step: stepNum }, "", url);
    } catch {
      // Ignore in restricted sandboxes
    }
  }, []);

  // Coordinate smooth exit -> enter transition directly from navigation events
  const transitionToDisplayStep = useCallback(
    (targetStep: number, fromStep: number) => {
      userNavigatedRef.current = true;
      if (targetStep === fromStep) return;
      const nextDir = targetStep >= fromStep ? "forward" : "backward";
      setDirection(nextDir);

      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);

      if (prefersReducedMotion()) {
        setDisplayStep(targetStep);
        setTransitionPhase("idle");
        return;
      }

      setTransitionPhase("exiting");
      exitTimerRef.current = setTimeout(() => {
        setDisplayStep(targetStep);
        setTransitionPhase("entering");
        settleTimerRef.current = setTimeout(() => {
          setTransitionPhase("idle");
        }, 380);
      }, 135);
    },
    []
  );

  // Clean hydration from localStorage + optional authenticated organization hydration
  useEffect(() => {
    let cancelled = false;
    let initialStep = 1;
    let hasSavedRecord = false;
    let hydratedPatch: Partial<OnboardingState> | null = null;

    try {
      // 1. Check completed onboarding record first
      const completed =
        localStorage.getItem(COMPLETED_KEY) ||
        localStorage.getItem(HANDOFF_KEY);
      if (completed) {
        const parsedCompleted = JSON.parse(completed);
        if (parsedCompleted && typeof parsedCompleted === "object") {
          hasSavedRecord = true;
          initialStep = 8;
          hydratedPatch = {
            ...parsedCompleted,
            isCompleted: true,
            step: 8,
            maxStepReached: 8,
          };
        }
      }

      // 2. Otherwise inspect draft state
      if (!hasSavedRecord) {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed.step === "number") {
            hasSavedRecord = true;
            initialStep = Math.max(1, Math.min(parsed.step, TOTAL_STEPS));
            hydratedPatch = {
              ...parsed,
              step: initialStep,
              maxStepReached: Math.max(parsed.maxStepReached || 1, initialStep),
            };
          }
        }
      }
    } catch {
      // Ignore storage parse errors
    }

    replaceStepHistory(initialStep);

    // Apply hydrated state asynchronously via microtask (zero SSR mismatch, zero cascading sync setState)
    Promise.resolve().then(() => {
      if (cancelled) return;
      if (hydratedPatch && !userNavigatedRef.current) {
        currentStepRef.current = initialStep;
        setState((prev) => ({ ...prev, ...hydratedPatch }));
        setDisplayStep(initialStep);
      }
      setMounted(true);
      hasHydrated.current = true;
    });

    // 3. Synchronize with live backend organization & role permissions in browser
    if (process.env.NODE_ENV !== "test") {
      if (typeof authApi?.getMe === "function") {
        authApi
          .getMe()
          .then((me) => {
            if (cancelled || !me) return;
            const roleUpper = String(me.role || "").toUpperCase();
            setCanUpdateOrg(
              Boolean(
                me.is_owner ||
                  me.is_admin ||
                  roleUpper === "OWNER" ||
                  roleUpper === "ADMIN"
              )
            );
          })
          .catch(() => {});
      }

      if (typeof authApi?.getOrganization === "function") {
        authApi
          .getOrganization()
          .then((org) => {
            if (cancelled || !org) return;
            setVerifiedOrg({
              tenantId: org.tenant_id,
              name: org.name,
              status: org.status,
              planTier: org.plan_tier,
              memberCount: org.member_count,
            });
            if (
              !hasSavedRecord &&
              !userEditedOrgRef.current &&
              org.name &&
              org.name.trim().length >= 2 &&
              org.name !== "Default Organization"
            ) {
              setState((prev) =>
                prev.orgName === DEFAULT_STATE.orgName
                  ? { ...prev, orgName: org.name as string }
                  : prev
              );
            }
          })
          .catch(() => {
            // Graceful silent fallback when backend session is unavailable
          });
      }
    }

    return () => {
      cancelled = true;
    };
  }, [replaceStepHistory]);

  // Cleanup any active transition timers on unmount
  useEffect(() => {
    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    };
  }, []);

  // Listen for browser Back / Forward (popstate)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = (e: PopStateEvent) => {
      const targetStep = e.state?.step;
      if (
        typeof targetStep === "number" &&
        targetStep >= 1 &&
        targetStep <= TOTAL_STEPS
      ) {
        const fromStep = currentStepRef.current;
        currentStepRef.current = targetStep;
        setErrorMsg(null);
        setShowResetConfirm(false);
        transitionToDisplayStep(targetStep, fromStep);
        setState((prev) => ({
          ...prev,
          step: targetStep,
          maxStepReached: Math.max(prev.maxStepReached || 1, targetStep),
        }));
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [transitionToDisplayStep]);

  // Dismiss Reset Draft confirmation popover on Escape or outside pointer click
  useEffect(() => {
    if (!showResetConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowResetConfirm(false);
        resetTriggerRef.current?.focus();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        resetConfirmRef.current &&
        target &&
        !resetConfirmRef.current.contains(target) &&
        !resetTriggerRef.current?.contains(target)
      ) {
        setShowResetConfirm(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [showResetConfirm]);

  // Persist draft state to localStorage on change after hydration
  useEffect(() => {
    if (!mounted || !hasHydrated.current) return;
    if (state.isCompleted && !modifiedSinceCompletion) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage errors
    }
  }, [state, mounted, modifiedSinceCompletion]);

  // Helper to update onboarding fields cleanly
  const updateState = useCallback(
    (patch: Partial<OnboardingState>) => {
      if ("orgName" in patch) {
        userEditedOrgRef.current = true;
      }
      if (state.isCompleted) {
        setModifiedSinceCompletion(true);
      }
      setErrorMsg(null);
      setState((prev) => ({ ...prev, ...patch }));
    },
    [state.isCompleted]
  );

  // Validation before advancing from current step
  const validateStep = useCallback((current: OnboardingState): boolean => {
    if (current.step === 2) {
      if (!current.orgName || current.orgName.trim().length < 2) {
        setErrorMsg(
          "Please enter a valid organization name (minimum 2 characters)."
        );
        return false;
      }
    }
    if (current.step === 3) {
      if (!current.persona) {
        setErrorMsg(
          "Please select an analytical persona to configure your workspace."
        );
        return false;
      }
    }
    if (current.step === 4) {
      if (
        !current.selectedJurisdictions ||
        current.selectedJurisdictions.length === 0
      ) {
        setErrorMsg(
          "Please select at least one parliamentary or state jurisdiction."
        );
        return false;
      }
    }
    setErrorMsg(null);
    return true;
  }, []);

  // Validate prerequisites when jumping forward via progress navigation
  const validatePrerequisites = useCallback(
    (current: OnboardingState, targetStep: number): boolean => {
      if (targetStep > 2) {
        if (!current.orgName || current.orgName.trim().length < 2) {
          setErrorMsg(
            "Please enter a valid organization name (minimum 2 characters) before advancing."
          );
          return false;
        }
      }
      if (targetStep > 3) {
        if (!current.persona) {
          setErrorMsg("Please select an analytical persona before advancing.");
          return false;
        }
      }
      if (targetStep > 4) {
        if (
          !current.selectedJurisdictions ||
          current.selectedJurisdictions.length === 0
        ) {
          setErrorMsg(
            "Please select at least one parliamentary or state jurisdiction before advancing."
          );
          return false;
        }
      }
      setErrorMsg(null);
      return true;
    },
    []
  );

  const nextStep = () => {
    if (!validateStep(state)) return;
    setShowResetConfirm(false);
    const fromStep = currentStepRef.current;
    const next = Math.min(fromStep + 1, TOTAL_STEPS);
    currentStepRef.current = next;
    transitionToDisplayStep(next, fromStep);
    setState((prev) => ({
      ...prev,
      step: next,
      maxStepReached: Math.max(prev.maxStepReached || 1, next),
    }));
    pushStepHistory(next);
  };

  const skipOptionalStep = () => {
    if (!OPTIONAL_STEPS.has(state.step)) return;
    setErrorMsg(null);
    setShowResetConfirm(false);
    const fromStep = currentStepRef.current;
    const next = Math.min(fromStep + 1, TOTAL_STEPS);
    currentStepRef.current = next;
    transitionToDisplayStep(next, fromStep);
    setState((prev) => ({
      ...prev,
      step: next,
      maxStepReached: Math.max(prev.maxStepReached || 1, next),
    }));
    pushStepHistory(next);
  };

  const prevStep = () => {
    setErrorMsg(null);
    setShowResetConfirm(false);
    const fromStep = currentStepRef.current;
    const target = Math.max(fromStep - 1, 1);
    currentStepRef.current = target;
    transitionToDisplayStep(target, fromStep);
    setState((prev) => ({
      ...prev,
      step: target,
    }));
    pushStepHistory(target);
  };

  const jumpToStep = (stepNum: number) => {
    if (stepNum === state.step) return;
    setShowResetConfirm(false);
    const fromStep = currentStepRef.current;

    if (stepNum < state.step) {
      setErrorMsg(null);
      currentStepRef.current = stepNum;
      transitionToDisplayStep(stepNum, fromStep);
      setState((prev) => ({ ...prev, step: stepNum }));
      pushStepHistory(stepNum);
      return;
    }
    if (!validateStep(state)) return;
    if (!validatePrerequisites(state, stepNum)) return;

    currentStepRef.current = stepNum;
    transitionToDisplayStep(stepNum, fromStep);
    setState((prev) => ({
      ...prev,
      step: stepNum,
      maxStepReached: Math.max(prev.maxStepReached || 1, stepNum),
    }));
    pushStepHistory(stepNum);
  };

  const toggleJurisdiction = useCallback(
    (code: string) => {
      setErrorMsg(null);
      if (state.isCompleted) setModifiedSinceCompletion(true);
      setState((prev) => {
        const exists = prev.selectedJurisdictions.includes(code);
        const updated = exists
          ? prev.selectedJurisdictions.filter((j) => j !== code)
          : [...prev.selectedJurisdictions, code];
        return { ...prev, selectedJurisdictions: updated };
      });
    },
    [state.isCompleted]
  );

  const selectAllJurisdictions = useCallback(() => {
    setErrorMsg(null);
    if (state.isCompleted) setModifiedSinceCompletion(true);
    setState((prev) => ({
      ...prev,
      selectedJurisdictions: JURISDICTION_OPTIONS.map((j) => j.id),
    }));
  }, [state.isCompleted]);

  const toggleBill = useCallback(
    (id: string) => {
      if (state.isCompleted) setModifiedSinceCompletion(true);
      setState((prev) => {
        const exists = prev.selectedBills.includes(id);
        const updated = exists
          ? prev.selectedBills.filter((b) => b !== id)
          : [...prev.selectedBills, id];
        return { ...prev, selectedBills: updated };
      });
    },
    [state.isCompleted]
  );

  const executeResetDraft = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(COMPLETED_KEY);
      localStorage.removeItem(HANDOFF_KEY);
    } catch {
      // Ignore storage errors
    }
    setErrorMsg(null);
    setShowResetConfirm(false);
    setModifiedSinceCompletion(false);
    userEditedOrgRef.current = false;
    const restoredOrgName =
      verifiedOrg?.name &&
      verifiedOrg.name.trim().length >= 2 &&
      verifiedOrg.name !== "Default Organization"
        ? verifiedOrg.name
        : DEFAULT_STATE.orgName;
    const fromStep = currentStepRef.current;
    currentStepRef.current = 1;
    transitionToDisplayStep(1, fromStep);
    setState({ ...DEFAULT_STATE, orgName: restoredOrgName });
    pushStepHistory(1);
  };

  const handleReviewSetup = () => {
    setErrorMsg(null);
    setShowResetConfirm(false);
    const fromStep = currentStepRef.current;
    currentStepRef.current = 2;
    transitionToDisplayStep(2, fromStep);
    setState((prev) => ({
      ...prev,
      step: 2,
      maxStepReached: TOTAL_STEPS,
    }));
    pushStepHistory(2);
  };

  const handleFinish = async () => {
    // Fast-path when already completed and unchanged
    if (state.isCompleted && !modifiedSinceCompletion) {
      startTransition(() => {
        router.push("/workspace");
      });
      return;
    }

    // Validate all mandatory prerequisites before submitting
    if (!state.orgName || state.orgName.trim().length < 2) {
      setErrorMsg(
        "Please enter a valid organization name (minimum 2 characters)."
      );
      const fromStep = currentStepRef.current;
      currentStepRef.current = 2;
      transitionToDisplayStep(2, fromStep);
      setState((prev) => ({ ...prev, step: 2 }));
      return;
    }
    if (!state.persona) {
      setErrorMsg(
        "Please select an analytical persona to configure your workspace."
      );
      const fromStep = currentStepRef.current;
      currentStepRef.current = 3;
      transitionToDisplayStep(3, fromStep);
      setState((prev) => ({ ...prev, step: 3 }));
      return;
    }
    if (
      !state.selectedJurisdictions ||
      state.selectedJurisdictions.length === 0
    ) {
      setErrorMsg(
        "Please select at least one parliamentary or state jurisdiction."
      );
      const fromStep = currentStepRef.current;
      currentStepRef.current = 4;
      transitionToDisplayStep(4, fromStep);
      setState((prev) => ({ ...prev, step: 4 }));
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      // 1. Create starter watchlist if bills selected
      if (state.selectedBills.length > 0) {
        const wl = await watchlistsApi
          .createWatchlist({
            name: "Priority Regulatory Watchlist",
            description: "Curated during initial onboarding wizard",
          })
          .catch(() => null);

        if (wl && wl.watchlist_id) {
          for (const billId of state.selectedBills) {
            const canonicalId = CANONICAL_WATCHLIST_BILL_IDS[billId] || billId;
            await watchlistsApi
              .addItem(wl.watchlist_id, {
                entity_type: "BILL",
                entity_id: canonicalId,
                notes: "Added via Onboarding",
              })
              .catch(() => {});
          }
        }
      }

      // 2. Sync alert preferences
      await alertsApi
        .updatePreferences({
          digest_frequency: state.digestFrequency,
          allowed_channels: state.inAppAlerts ? ["IN_APP"] : [],
        })
        .catch(() => {});

      // 3. Persist canonical completion & handoff records
      const completionRecord: OnboardingHandoffData = {
        completed: true,
        completedAt: new Date().toISOString(),
        orgName: state.orgName,
        industryFocus: state.industryFocus,
        teamSize: state.teamSize,
        persona: state.persona,
        canonicalPersona: normalizePersona(state.persona),
        selectedJurisdictions: state.selectedJurisdictions,
        selectedBills: state.selectedBills,
        digestFrequency: state.digestFrequency,
        inAppAlerts: state.inAppAlerts,
        emailAlerts: state.emailAlerts,
      };

      saveOnboardingHandoff(completionRecord);

      // 4. Synchronize tenant organization metadata in backend (OWNER / ADMIN permitted)
      if (canUpdateOrg !== false && typeof authApi?.updateOrganization === "function") {
        await authApi
          .updateOrganization({
            name: state.orgName,
            metadata: {
              analytical_persona: state.persona,
              canonical_persona: normalizePersona(state.persona),
              jurisdiction_coverage: state.selectedJurisdictions,
              industry_focus: state.industryFocus,
              team_size: state.teamSize,
              digest_frequency: state.digestFrequency,
              onboarding_completed: true,
              onboarding_completed_at: completionRecord.completedAt,
            },
          })
          .catch(() => {});
      }

      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }

      setModifiedSinceCompletion(false);
      setState((prev) => ({
        ...prev,
        isCompleted: true,
        completedAt: completionRecord.completedAt,
      }));

      startTransition(() => {
        router.push("/workspace");
      });
    } catch {
      startTransition(() => {
        router.push("/workspace");
      });
    } finally {
      setSaving(false);
    }
  };

  const enterAnimClass =
    transitionPhase === "entering"
      ? direction === "forward"
        ? "ob-stage-enter-forward"
        : "ob-stage-enter-backward"
      : "";

  return (
    <div className="relative w-full min-h-screen flex flex-col justify-between antialiased px-[18px] sm:px-[32px] lg:px-[48px] py-[14px] sm:py-5 bg-transparent text-[#ededf3]">
      {/* -------------------------------------------------------------------
       * Minimal Header: SEANCE / WORKSPACE SETUP + Subtle Reset Draft Action
       * ------------------------------------------------------------------- */}
      <header
        className="w-full max-w-6xl mx-auto flex items-center justify-between gap-[16px] pb-2 flex-shrink-0"
        role="banner"
      >
        <div className="flex items-center gap-2.5">
          <span
            className="text-[13px] sm:text-[14px] font-semibold tracking-[0.22em] text-[#ededf3] uppercase select-none"
            data-testid="seance-onboarding-wordmark"
          >
            SEANCE
          </span>
          <span
            className="text-white/20 text-xs select-none"
            aria-hidden="true"
          >
            /
          </span>
          <span className="text-[11px] sm:text-[12px] font-medium tracking-[0.14em] text-[#70707d] uppercase select-none">
            WORKSPACE SETUP
          </span>
        </div>

        {/* Subtle Secondary Reset Draft Action + Accessible Confirmation Popover */}
        <div className="relative flex items-center">
          <button
            ref={resetTriggerRef}
            type="button"
            onClick={() => setShowResetConfirm((v) => !v)}
            aria-expanded={showResetConfirm}
            aria-haspopup="dialog"
            data-testid="reset-draft-btn"
            className="text-[12.5px] font-medium text-[#70707d] hover:text-[#c3c3cc] transition-colors px-2 py-1 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb]"
          >
            Reset Draft
          </button>

          {showResetConfirm && (
            <div
              ref={resetConfirmRef}
              role="alertdialog"
              aria-label="Confirm onboarding draft reset"
              data-testid="reset-draft-confirm-dialog"
              className="ob-popover-enter ob-glass-surface absolute right-0 top-full mt-2 w-[288px] rounded-2xl p-[18px] z-50 text-left shadow-2xl"
            >
              <div className="text-[13.5px] font-semibold text-[#ededf3]">
                Reset setup draft?
              </div>
              <p className="mt-1 text-[12.5px] text-[#c3c3cc] leading-relaxed">
                This clears your saved progress and returns you to Stage 1.
              </p>
              <div className="mt-3.5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowResetConfirm(false);
                    resetTriggerRef.current?.focus();
                  }}
                  data-testid="reset-draft-cancel-btn"
                  className="px-3 py-1.5 rounded-lg text-[12px] font-medium text-[#c3c3cc] hover:text-[#ededf3] hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeResetDraft}
                  data-testid="reset-draft-confirm-btn"
                  className="px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-rose-500/20 text-rose-200 border border-rose-500/40 hover:bg-rose-500/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                >
                  Confirm Reset
                </button>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* -------------------------------------------------------------------
       * Modern Compact Eight-Stage Progress Navigation
       * ------------------------------------------------------------------- */}
      <div className="w-full max-w-6xl mx-auto pt-1 pb-[12px] sm:pb-3.5 flex-shrink-0">
        <OnboardingConnectedStepper
          currentStep={state.step}
          totalSteps={TOTAL_STEPS}
          stepTitle={STAGE_SHORT_TITLES[state.step - 1]}
          stageTitles={STAGE_SHORT_TITLES}
          maxStepReached={state.maxStepReached}
          onStepSelect={jumpToStep}
          onPhaseSelect={jumpToStep}
        />
      </div>

      {/* -------------------------------------------------------------------
       * Open Full-Screen Stage Canvas (Floats Directly Above GhostFibers)
       * ------------------------------------------------------------------- */}
      <div
        className="w-full max-w-6xl mx-auto flex-1 flex flex-col justify-center py-[12px] sm:py-3.5"
        role="region"
        aria-label="Workspace Onboarding"
        data-testid="onboarding-stage-canvas"
      >
        <div
          key={`stage-frame-${displayStep}`}
          data-transition-phase={transitionPhase}
          data-direction={direction}
          data-active-step={displayStep}
          className={`ob-stage-wrapper w-full ${enterAnimClass}`}
        >
          <OnboardingStageContent
            step={displayStep}
            state={state}
            errorMsg={errorMsg}
            saving={saving}
            verifiedOrg={verifiedOrg}
            onUpdateState={updateState}
            onToggleJurisdiction={toggleJurisdiction}
            onSelectAllJurisdictions={selectAllJurisdictions}
            onToggleBill={toggleBill}
            onReviewSetup={handleReviewSetup}
            onEnterCommandCenter={handleFinish}
          />
        </div>
      </div>

      {/* -------------------------------------------------------------------
       * Consistent Footer Navigation Controls (Stages 01 – 07)
       * Stage 08 presents Review Setup + Enter Command Center inline.
       * ------------------------------------------------------------------- */}
      <footer
        className="w-full max-w-5xl mx-auto pt-3.5 sm:pt-4 pb-1 flex-shrink-0"
        data-testid="onboarding-footer-nav"
      >
        {state.step < TOTAL_STEPS ? (
          <div className="pt-[14px] border-t border-white/[0.08] flex items-center justify-between gap-3">
            <div>
              {state.step > 1 && (
                <button
                  type="button"
                  onClick={prevStep}
                  data-testid="onboarding-back-btn"
                  className="ob-btn-secondary h-11 px-[18px] sm:px-5 rounded-xl text-[13.5px] font-medium inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb]"
                >
                  <svg
                    className="w-[16px] h-[16px] flex-shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M19 12H5M11 19l-7-7 7-7" />
                  </svg>
                  <span>Back</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              {OPTIONAL_STEPS.has(state.step) && (
                <button
                  type="button"
                  onClick={skipOptionalStep}
                  data-testid="onboarding-skip-btn"
                  className="h-11 px-3 sm:px-[16px] rounded-xl text-[13.5px] font-medium text-[#c3c3cc] hover:text-[#ededf3] hover:bg-white/[0.05] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5266eb]"
                >
                  Skip for now
                </button>
              )}

              <button
                type="button"
                onClick={nextStep}
                data-testid="onboarding-continue-btn"
                className="ob-btn-primary h-11 px-6 sm:px-7 rounded-xl text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8f9eff] focus-visible:ring-offset-2 focus-visible:ring-offset-[#080808]"
              >
                <span>{state.step === 7 ? "Finish Setup" : "Continue"}</span>
                <svg
                  className="w-[16px] h-[16px] flex-shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14M13 5l7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>
        ) : (
          <div className="h-2" aria-hidden="true" />
        )}
      </footer>
    </div>
  );
}
