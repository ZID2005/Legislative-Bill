"use client";

import React, { useEffect, useRef } from "react";

/**
 * Shared zero-re-render passive scroll engine for landing page section merges
 * and continuous architectural flow. Uses a single scroll + resize listener
 * batched through requestAnimationFrame and automatically disables under
 * prefers-reduced-motion: reduce.
 */
type ScrollSubscriber = () => void;

const subscribers = new Set<ScrollSubscriber>();
let rafId: number | null = null;
let listenersAttached = false;

function runFrame() {
  rafId = null;
  subscribers.forEach((fn) => fn());
}

function scheduleFrame() {
  if (rafId !== null) return;
  rafId = window.requestAnimationFrame(runFrame);
}

function subscribeLandingScroll(fn: ScrollSubscriber): () => void {
  if (typeof window === "undefined") return () => {};
  subscribers.add(fn);

  if (!listenersAttached) {
    window.addEventListener("scroll", scheduleFrame, { passive: true });
    window.addEventListener("resize", scheduleFrame, { passive: true });
    listenersAttached = true;
  }

  scheduleFrame();

  return () => {
    subscribers.delete(fn);
    if (subscribers.size === 0 && listenersAttached) {
      window.removeEventListener("scroll", scheduleFrame);
      window.removeEventListener("resize", scheduleFrame);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      listenersAttached = false;
    }
  };
}

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function smoothstep(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Mathematically unclipped radial-gradient washes.
 * Every ellipse reaches 0% alpha well inside its container bounds (15–20% clear
 * margin on all four edges) so a hard rectangular edge can never occur.
 */
const AMBIENT_GRADIENTS: Record<"center" | "right" | "left" | "balanced", string> = {
  center:
    "radial-gradient(ellipse 42% 38% at 50% 50%, rgba(82,102,235,0.085) 0%, rgba(99,118,242,0.036) 38%, rgba(82,102,235,0.008) 58%, rgba(82,102,235,0) 74%)",
  right:
    "radial-gradient(ellipse 38% 38% at 62% 50%, rgba(82,102,235,0.08) 0%, rgba(124,141,255,0.032) 38%, rgba(82,102,235,0.007) 58%, rgba(82,102,235,0) 74%)",
  left:
    "radial-gradient(ellipse 38% 38% at 38% 50%, rgba(82,102,235,0.08) 0%, rgba(109,127,247,0.032) 38%, rgba(82,102,235,0.007) 58%, rgba(82,102,235,0) 74%)",
  balanced:
    "radial-gradient(ellipse 42% 38% at 50% 50%, rgba(82,102,235,0.075) 0%, rgba(114,132,255,0.03) 40%, rgba(82,102,235,0.006) 58%, rgba(82,102,235,0) 74%)",
};

interface LandingMergeSectionProps {
  children: React.ReactNode;
  ambientAlign?: "center" | "right" | "left" | "balanced";
  className?: string;
}

/**
 * LandingMergeSection
 * ===================
 * Replaces hard horizontal section dividers with:
 * 1. An unclipped, softly drifting ambient light field that blends continuously
 *    across adjacent sections over the 3D GhostFibers canvas.
 * 2. Reversible, GPU-composited scroll-coupled depth merging (subtle vertical
 *    glide, gentle perspective scale 0.978 -> 1, and smooth opacity rise) that
 *    settles to `transform: none; opacity: 1` across the entire reading zone so
 *    glass surfaces and typography stay razor-sharp.
 */
export function LandingMergeSection({
  children,
  ambientAlign = "center",
  className = "",
}: LandingMergeSectionProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const auraRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;

    const update = () => {
      const container = containerRef.current;
      const content = contentRef.current;
      if (!container || !content) return;

      const vh = window.innerHeight || 900;
      const rect = container.getBoundingClientRect();

      // Smooth entry as section rises into the lower viewport (completes by 62% vh)
      const enter = smoothstep((vh * 1.04 - rect.top) / (vh * 0.42));
      // Gentle reciprocal taper only once the section's tail leaves the top 28% vh
      const exit = smoothstep((rect.bottom - vh * 0.02) / (vh * 0.28));

      if (enter >= 0.998 && exit >= 0.998) {
        content.style.transform = "none";
        content.style.opacity = "1";
      } else if (enter < 0.998) {
        const y = (1 - enter) * 26;
        const scale = 0.978 + enter * 0.022;
        const opacity = 0.24 + enter * 0.76;
        content.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        content.style.opacity = opacity.toFixed(3);
      } else {
        const y = -(1 - exit) * 14;
        const scale = 0.986 + exit * 0.014;
        const opacity = 0.48 + exit * 0.52;
        content.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        content.style.opacity = opacity.toFixed(3);
      }

      // Softly drift the unclipped ambient light cloud to bleed across section boundaries
      if (auraRef.current) {
        const centerProgress = clamp01((vh - rect.top) / (vh + rect.height));
        const driftY = (centerProgress - 0.5) * -44;
        const auraOpacity = 0.45 + Math.sin(centerProgress * Math.PI) * 0.55;
        auraRef.current.style.transform = `translate3d(0, ${driftY.toFixed(1)}px, 0)`;
        auraRef.current.style.opacity = auraOpacity.toFixed(3);
      }
    };

    const unsubscribe = subscribeLandingScroll(update);

    return () => {
      unsubscribe();
      if (contentRef.current) {
        contentRef.current.style.transform = "";
        contentRef.current.style.opacity = "";
      }
      if (auraRef.current) {
        auraRef.current.style.transform = "";
        auraRef.current.style.opacity = "";
      }
    };
  }, []);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Unclipped Organic Ambient Light Field (zero hard edges on all 4 sides) */}
      <div
        ref={auraRef}
        className="pointer-events-none select-none absolute -top-[180px] left-1/2 -translate-x-1/2 w-[min(100vw,1440px)] h-[580px] -z-10 will-change-transform"
        style={{
          background: AMBIENT_GRADIENTS[ambientAlign],
        }}
        aria-hidden="true"
      />

      {/* Scroll-Coupled Depth-Merging Content Surface */}
      <div ref={contentRef} className="relative will-change-transform">
        {children}
      </div>
    </div>
  );
}

/**
 * LandingAmbientFlow
 * ==================
 * Single continuous, scroll-choreographed atmospheric light field layered softly
 * above the 3D GhostFibers canvas and behind page sections. Instead of hard
 * horizontal seams or thin divider lines, an unclipped, wide-feathered luminous
 * wash glides gently across the viewport focal points as you scroll from Hero
 * through Methodology, Capabilities, Stakeholders, Safeguards, and the Final CTA.
 */
export function LandingAmbientFlow() {
  const orbRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;

    const update = () => {
      const orb = orbRef.current;
      if (!orb) return;
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const p = clamp01((window.scrollY || 0) / maxScroll);

      // Gentle S-curve drift linking focal areas of consecutive sections
      const xVw = Math.sin(p * Math.PI * 2.4) * 16;
      const yVh = Math.cos(p * Math.PI * 2.0) * 5;
      const scale = 0.94 + Math.sin(p * Math.PI) * 0.14;
      // Whisper-quiet over Hero photo, blooms smoothly as Hero merges into Methodology
      const opacity = smoothstep(p / 0.1) * 0.85;

      orb.style.transform = `translate3d(${xVw.toFixed(2)}vw, ${yVh.toFixed(2)}vh, 0) scale(${scale.toFixed(4)})`;
      orb.style.opacity = opacity.toFixed(3);
    };

    const unsubscribe = subscribeLandingScroll(update);
    return () => {
      unsubscribe();
      if (orbRef.current) {
        orbRef.current.style.transform = "";
        orbRef.current.style.opacity = "";
      }
    };
  }, []);

  return (
    <div
      data-testid="landing-ambient-flow"
      className="pointer-events-none select-none fixed inset-0 w-full h-full overflow-hidden z-[1]"
      aria-hidden="true"
    >
      <div
        ref={orbRef}
        className="absolute left-1/2 top-1/2 -ml-[480px] -mt-[380px] w-[960px] h-[760px] will-change-transform opacity-0"
        style={{
          background:
            "radial-gradient(ellipse 44% 42% at 50% 50%, rgba(82,102,235,0.115) 0%, rgba(114,132,255,0.048) 36%, rgba(82,102,235,0.012) 58%, rgba(82,102,235,0) 75%)",
        }}
      />
    </div>
  );
}

/**
 * useHeroScrollMerge
 * ==================
 * Gently yields the hero copy upward with subtle depth scale & opacity taper as
 * the user scrolls down into Methodology — creating an organic dissolve with
 * zero hard boundary, while staying completely untouched at scrollY = 0 and
 * under prefers-reduced-motion.
 */
export function useHeroScrollMerge() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;

    const update = () => {
      const el = ref.current;
      if (!el) return;
      const vh = window.innerHeight || 900;
      const y = window.scrollY || 0;

      if (y <= 2) {
        el.style.transform = "none";
        el.style.opacity = "1";
        return;
      }

      const progress = smoothstep(y / (vh * 0.72));
      const shiftY = -progress * 28;
      const scale = 1 - progress * 0.032;
      const opacity = 1 - progress * 0.82;

      el.style.transform = `translate3d(0, ${shiftY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      el.style.opacity = opacity.toFixed(3);
    };

    const unsubscribe = subscribeLandingScroll(update);
    return () => {
      unsubscribe();
      if (ref.current) {
        ref.current.style.transform = "";
        ref.current.style.opacity = "";
      }
    };
  }, []);

  return ref;
}
