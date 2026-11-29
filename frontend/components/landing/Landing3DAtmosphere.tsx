/**
 * components/landing/Landing3DAtmosphere.tsx
 * ==========================================
 * TASK 1.15J-R — Original 3D WebGL Animation & Scroll-Driven Dynamics.
 *
 * Technical Specification:
 * - Persistent WebGL 2.0 multi-pass GPU shader pipeline (GhostFibers) covering the viewport.
 * - Continuous scroll-driven parametric animation coordinating:
 *   • 3D Camera Rotation: sweeping across a 36° arc driven by normalized scroll progress.
 *   • Camera Perspective Tilt: gradual angle shift from 0.65 to 0.93 as user descends.
 *   • Harmonic Wave Amplitude: harmonic breathing from 1.00 to 1.32 across content sections.
 *   • Parametric Ribbon Twist: progressive twist tightening from 1.20 to 1.65.
 *   • Perspective World Scale: subtle perspective magnification from 1.00 to 1.12.
 *   • Dynamic Focal Plane: shifts depth-of-field focus plane along the ribbons.
 * - Symmetrical & Reversible: Scrolling upward smoothly reverses every parameter to its exact previous state.
 * - Native Scroll Preservation: Zero scroll hijacking, zero layout shifts, zero forced pinning.
 * - Mouse Focus & Click Pulse: Cursor coordinates drive 3D look yaw/pitch; clicking empty canvas sends expanding kinetic wave.
 * - Control Isolation: Clicks on buttons, links, inputs, and cards never trigger pulse ripples.
 * - Reduced Motion: Immediately halts continuous loop (0 idle RAF), disables parallax/pulse, and renders static particle veil.
 */

"use client";

import React, { useState, useEffect, useRef } from "react";
import { GhostFibers } from "@/components/onboarding/GhostFibers";

export interface ScrollAnimationParams {
  rotation: number;
  perspective: number;
  waves: number;
  twist: number;
  scale: number;
  focusDepth: number;
}

const INITIAL_PARAMS: ScrollAnimationParams = {
  rotation: 18.0,
  perspective: 0.65,
  waves: 1.00,
  twist: 1.20,
  scale: 1.00,
  focusDepth: 0.00,
};

export function Landing3DAtmosphere() {
  const [params, setParams] = useState<ScrollAnimationParams>(INITIAL_PARAMS);
  const [reducedMotion, setReducedMotion] = useState(false);
  const targetProgressRef = useRef(0);
  const currentProgressRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // 1. Accessibility: Detect prefers-reduced-motion
    let mediaQuery: MediaQueryList | null = null;
    let motionListener: ((e: MediaQueryListEvent) => void) | null = null;

    if (typeof window.matchMedia === "function") {
      mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      setReducedMotion(mediaQuery.matches);
      motionListener = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      mediaQuery.addEventListener("change", motionListener);

      if (mediaQuery.matches) {
        return () => {
          if (mediaQuery && motionListener) {
            mediaQuery.removeEventListener("change", motionListener);
          }
        };
      }
    }

    let isRunning = true;

    // Mathematical continuous parameter mapping
    const computeParams = (progress: number): ScrollAnimationParams => {
      const p = Math.min(1, Math.max(0, progress));
      return {
        // Continuous 3D camera rotation sweeping across a 36-degree arc
        rotation: 18.0 + 36.0 * Math.sin(p * Math.PI * 0.95),
        // Camera perspective tilt increasing depth angle as user descends
        perspective: 0.65 + 0.28 * p,
        // Harmonic wave amplitude breathes across content sections
        waves: 1.00 + 0.32 * Math.sin(p * Math.PI),
        // Parametric ribbon twist tightens through middle sections
        twist: 1.20 + 0.45 * Math.sin(p * Math.PI * 1.1),
        // Perspective world scale
        scale: 1.00 + 0.12 * Math.sin(p * Math.PI * 0.85),
        // Dynamic camera focal plane shifts smoothly
        focusDepth: 0.35 * Math.sin(p * Math.PI * 2.0),
      };
    };

    const animate = () => {
      if (!isRunning) return;

      const diff = targetProgressRef.current - currentProgressRef.current;
      if (Math.abs(diff) > 0.0005) {
        // Smooth lerp interpolation for butter-smooth visual transitions in both directions
        currentProgressRef.current += diff * 0.15;
        const newParams = computeParams(currentProgressRef.current);
        setParams(newParams);
        rafRef.current = requestAnimationFrame(animate);
      } else {
        currentProgressRef.current = targetProgressRef.current;
        const finalParams = computeParams(currentProgressRef.current);
        setParams(finalParams);
        rafRef.current = null;
      }
    };

    const updateScrollProgress = () => {
      const scrollY = window.scrollY || window.pageYOffset || 0;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      targetProgressRef.current = docHeight > 0 ? scrollY / docHeight : 0;

      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(animate);
      }
    };

    // Calculate initial scroll position
    updateScrollProgress();

    window.addEventListener("scroll", updateScrollProgress, { passive: true });
    window.addEventListener("resize", updateScrollProgress, { passive: true });

    return () => {
      isRunning = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      window.removeEventListener("scroll", updateScrollProgress);
      window.removeEventListener("resize", updateScrollProgress);
      if (mediaQuery && motionListener) {
        mediaQuery.removeEventListener("change", motionListener);
      }
    };
  }, []);

  return (
    <div
      data-testid="landing-3d-atmosphere"
      className="fixed inset-0 w-full h-full pointer-events-none z-0 overflow-hidden select-none"
      aria-hidden="true"
    >
      <GhostFibers
        glowColor="#5266eb"
        lineColor="#ededf3"
        secondaryColor="#70707d"
        fiberStyle="dots"
        threads={72}
        layers={3}
        speed={0.24}
        rollSpeed={0.15}
        waves={params.waves}
        twist={params.twist}
        volume={0.65}
        spread={1.0}
        scale={params.scale}
        rotation={params.rotation}
        perspective={params.perspective}
        focusDepth={params.focusDepth}
        depthOfField={0.82}
        grain={0.035}
        vignette={0.35}
        density={1.0}
        hoverEffect="focus"
        mouseInteraction={!reducedMotion}
        pulseOnClick={!reducedMotion}
        paused={reducedMotion}
        intro
      />
    </div>
  );
}

export default Landing3DAtmosphere;
