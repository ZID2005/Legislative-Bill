/**
 * components/workspace/ScrollRevealSection.tsx
 * ============================================
 * Task 1.17-V / 1.17-W — Viewport-Triggered Mercury Scroll Reveal System.
 *
 * Capabilities:
 * - Uses IntersectionObserver to trigger entrance animations when a section or item scrolls into view.
 * - Exposes RevealContext so child staggered cards, blur-to-sharp titles, delayed descriptions,
 *   timeline rails, SVG path drawings, and numeric reveals animate ONLY when visible.
 * - Exports:
 *   1. ScrollRevealSection — section-level observer & RevealContext provider.
 *   2. ScrollRevealItem — lightweight per-item observer for progressive list reveals (e.g. bills).
 *   3. AnimatedMetricValue — one-shot rAF numeric reveal synchronized with RevealContext.
 * - Settles once so scrolling upward never flickers or re-hides content.
 * - Respects `prefers-reduced-motion: reduce` (instantly visible, zero blur/movement).
 * - Cleans up all IntersectionObservers, animation frames, and timers on unmount.
 * - Safe in SSR and Vitest JSDOM environments.
 */

"use client";

import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const RevealContext = createContext<boolean>(true);

export function useScrollRevealState(): boolean {
  return useContext(RevealContext);
}

export interface ScrollRevealSectionProps {
  children: React.ReactNode;
  className?: string;
  /** Set true for above-the-fold elements that should reveal smoothly on initial mount. */
  immediate?: boolean;
  /** Defer arming IntersectionObserver until layout data has loaded (prevents premature reveal during loading skeletons). */
  ready?: boolean;
  /** IntersectionObserver threshold (0 to 1). */
  threshold?: number;
  /** IntersectionObserver rootMargin. */
  rootMargin?: string;
  /** Optional delay in ms before settling after visibility triggers. */
  delayMs?: number;
  "data-testid"?: string;
}

export function isJsdomEnv(): boolean {
  return typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent);
}

export function shouldSkipMotionClient(): boolean {
  if (typeof window === "undefined") return false;
  if (isJsdomEnv()) return true;
  if (typeof window.matchMedia === "function") {
    try {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch {
      // ignore
    }
  }
  if (!("IntersectionObserver" in window)) return true;
  return false;
}

export function ScrollRevealSection({
  children,
  className,
  immediate = false,
  ready = true,
  threshold = 0.08,
  rootMargin = "0px 0px -36px 0px",
  delayMs = 0,
  "data-testid": testId,
}: ScrollRevealSectionProps) {
  const ref = useRef<HTMLDivElement>(null);
  // Consistent initial state across Next.js SSR and browser hydration (instant in JSDOM tests)
  const [revealed, setRevealed] = useState<boolean>(() => isJsdomEnv());

  useEffect(() => {
    if (shouldSkipMotionClient()) {
      setRevealed(true);
      return;
    }

    if (revealed || !ready) return;

    const el = ref.current;
    if (!el) return;

    let rafId: number | null = null;
    let armRafId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let observer: IntersectionObserver | null = null;

    const triggerReveal = () => {
      if (delayMs > 0) {
        timerId = setTimeout(() => setRevealed(true), delayMs);
      } else {
        rafId = requestAnimationFrame(() => setRevealed(true));
      }
    };

    if (immediate) {
      triggerReveal();
      return () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        if (timerId !== null) clearTimeout(timerId);
      };
    }

    // Arm on next animation frame after `ready` so final layout positions are committed
    armRafId = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      // Reveal immediately if comfortably inside viewport (or already scrolled past above)
      if ((rect.top < window.innerHeight * 0.86 && rect.bottom > 0) || rect.bottom < 0) {
        triggerReveal();
        return;
      }

      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              triggerReveal();
              observer?.unobserve(entry.target);
              observer?.disconnect();
              break;
            }
          }
        },
        { threshold, rootMargin }
      );

      observer.observe(el);
    });

    return () => {
      observer?.disconnect();
      if (armRafId !== null) cancelAnimationFrame(armRafId);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [immediate, ready, revealed, threshold, rootMargin, delayMs]);

  return (
    <RevealContext.Provider value={revealed}>
      <div
        ref={ref}
        data-testid={testId}
        data-reveal-state={revealed ? "visible" : "hidden"}
        className={cn("ws-reveal-block", className)}
      >
        {children}
      </div>
    </RevealContext.Provider>
  );
}

export interface ScrollRevealItemProps {
  children: React.ReactNode;
  className?: string;
  /** Optional tag/semantic wrapper */
  as?: "div" | "article" | "li";
  /** Defer arming until container is expanded/ready */
  ready?: boolean;
  /** Optional stagger delay when intersecting */
  delayMs?: number;
  threshold?: number;
  rootMargin?: string;
  "data-testid"?: string;
}

/**
 * ScrollRevealItem
 * ----------------
 * Lightweight per-element viewport observer for progressive item reveals
 * (e.g., individual bill cards entering sequentially as the user scrolls).
 */
export function ScrollRevealItem({
  children,
  className,
  as = "div",
  ready = true,
  delayMs = 0,
  threshold = 0.14,
  rootMargin = "0px 0px -28px 0px",
  "data-testid": testId,
}: ScrollRevealItemProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState<boolean>(() => isJsdomEnv());

  useEffect(() => {
    if (shouldSkipMotionClient()) {
      setRevealed(true);
      return;
    }

    if (revealed || !ready) return;

    const el = ref.current;
    if (!el) return;

    let rafId: number | null = null;
    let armRafId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let observer: IntersectionObserver | null = null;

    const triggerReveal = () => {
      if (delayMs > 0) {
        timerId = setTimeout(() => setRevealed(true), delayMs);
      } else {
        rafId = requestAnimationFrame(() => setRevealed(true));
      }
    };

    armRafId = requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      // Reveal above-the-fold items immediately with stagger; keep fold-straddling & below-fold items scroll-triggered
      if ((rect.top < window.innerHeight * 0.80 && rect.bottom > 0) || rect.bottom < 0) {
        triggerReveal();
        return;
      }

      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              triggerReveal();
              observer?.unobserve(entry.target);
              observer?.disconnect();
              break;
            }
          }
        },
        { threshold, rootMargin }
      );

      observer.observe(el);
    });

    return () => {
      observer?.disconnect();
      if (armRafId !== null) cancelAnimationFrame(armRafId);
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [ready, revealed, delayMs, threshold, rootMargin]);

  const Component = as as React.ElementType;

  return (
    <RevealContext.Provider value={revealed}>
      <Component
        ref={ref}
        data-testid={testId}
        data-reveal-state={revealed ? "visible" : "hidden"}
        className={cn("ws-reveal-item-block", className)}
      >
        {children}
      </Component>
    </RevealContext.Provider>
  );
}

export interface AnimatedMetricValueProps {
  /** Exact factual target value from backend API */
  value: number;
  /** Decimal places to format */
  decimals?: number;
  /** Optional prefix/suffix (e.g. "+", "%") */
  prefix?: string;
  suffix?: string;
  /** Duration in ms (default 620ms) */
  durationMs?: number;
  /** Delay in ms before starting count reveal */
  delayMs?: number;
  className?: string;
}

/**
 * AnimatedMetricValue
 * -------------------
 * One-shot rAF numeric reveal synchronized with parent RevealContext.
 * Animates once from 0 -> exact factual backend value when entering viewport.
 * Renders final value immediately in reduced-motion and JSDOM environments.
 */
export function AnimatedMetricValue({
  value,
  decimals = 2,
  prefix = "",
  suffix = "",
  durationMs = 620,
  delayMs = 220,
  className,
}: AnimatedMetricValueProps) {
  const revealed = useScrollRevealState();
  const [displayValue, setDisplayValue] = useState<number>(() =>
    isJsdomEnv() ? value : 0
  );
  const hasAnimatedRef = useRef<boolean>(isJsdomEnv());

  useEffect(() => {
    if (shouldSkipMotionClient()) {
      setDisplayValue(value);
      hasAnimatedRef.current = true;
      return;
    }

    if (!revealed) return;

    if (hasAnimatedRef.current) {
      setDisplayValue(value);
      return;
    }

    let rafId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    timerId = setTimeout(() => {
      const startTime = performance.now();
      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / durationMs, 1);
        // Controlled ease-out cubic
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayValue(value * eased);
        if (progress < 1) {
          rafId = requestAnimationFrame(step);
        } else {
          setDisplayValue(value);
          hasAnimatedRef.current = true;
        }
      };
      rafId = requestAnimationFrame(step);
    }, delayMs);

    return () => {
      if (timerId !== null) clearTimeout(timerId);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [revealed, value, durationMs, delayMs]);

  return (
    <span className={className}>
      {prefix}
      {displayValue.toFixed(decimals)}
      {suffix}
    </span>
  );
}

export default ScrollRevealSection;
