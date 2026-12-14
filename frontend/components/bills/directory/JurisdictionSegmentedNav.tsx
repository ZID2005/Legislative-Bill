/**
 * components/bills/directory/JurisdictionSegmentedNav.tsx
 * =======================================================
 * Task 1.19 — Segmented Jurisdiction Navigation & View Switcher.
 *
 * Retains the three essential discovery filters:
 *   1. All Legislation ("")
 *   2. Central Parliament ("central")
 *   3. State Assemblies ("state")
 *
 * Uses Mercury Cobalt (#5266eb / var(--bd-cobalt)) for the active segment
 * with smooth sliding selection geometry, roving tabindex keyboard navigation,
 * and neutral Mercury surfaces for inactive options.
 */

"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export type JurisdictionSegmentValue = "" | "central" | "state";

export interface JurisdictionSegmentOption {
  id: JurisdictionSegmentValue;
  label: string;
}

export const JURISDICTION_SEGMENTS: JurisdictionSegmentOption[] = [
  { id: "", label: "All Legislation" },
  { id: "central", label: "Central Parliament" },
  { id: "state", label: "State Assemblies" },
];

export interface JurisdictionSegmentedNavProps {
  value: JurisdictionSegmentValue;
  onChange: (next: JurisdictionSegmentValue) => void;
  viewMode: "table" | "grid";
  onViewModeChange: (mode: "table" | "grid") => void;
}

export function JurisdictionSegmentedNav({
  value,
  onChange,
  viewMode,
  onViewModeChange,
}: JurisdictionSegmentedNavProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pill, setPill] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    ready: boolean;
  }>({ left: 0, top: 0, width: 0, height: 0, ready: false });

  const syncPill = useCallback(() => {
    const track = trackRef.current;
    const key = value || "__all__";
    const activeEl = tabRefs.current[key];
    if (!track || !activeEl || activeEl.offsetWidth === 0) {
      setPill((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const trackRect = track.getBoundingClientRect();
    const elRect = activeEl.getBoundingClientRect();
    setPill({
      left: elRect.left - trackRect.left,
      top: elRect.top - trackRect.top,
      width: elRect.width,
      height: elRect.height,
      ready: true,
    });
  }, [value]);

  useEffect(() => {
    const raf = requestAnimationFrame(syncPill);
    window.addEventListener("resize", syncPill, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", syncPill);
    };
  }, [syncPill]);

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % JURISDICTION_SEGMENTS.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex =
        (index - 1 + JURISDICTION_SEGMENTS.length) %
        JURISDICTION_SEGMENTS.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = JURISDICTION_SEGMENTS.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const target = JURISDICTION_SEGMENTS[nextIndex];
      const key = target.id || "__all__";
      tabRefs.current[key]?.focus();
      onChange(target.id);
    }
  };

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-[12px]">
      {/* Segmented Jurisdiction Control */}
      <div
        ref={trackRef}
        role="tablist"
        aria-label="Filter by legislative jurisdiction"
        style={{
          backgroundColor: "var(--bd-segmented-bg)",
          borderColor: "var(--bd-border)",
        }}
        className="relative inline-flex w-full sm:w-auto items-center p-[4px] rounded-[11px] border"
      >
        {/* Smooth Sliding Mercury Cobalt Active Pill */}
        {pill.ready && (
          <div
            aria-hidden="true"
            style={{
              transform: `translate3d(${pill.left}px, ${pill.top}px, 0)`,
              width: `${pill.width}px`,
              height: `${pill.height}px`,
              backgroundColor: "var(--bd-cobalt)",
              boxShadow: "var(--bd-shadow-cobalt)",
            }}
            className="bd-segment-pill pointer-events-none absolute left-0 top-0 rounded-[8px] transition-[transform,width,height] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]"
          />
        )}

        {JURISDICTION_SEGMENTS.map((seg, idx) => {
          const isSelected = value === seg.id;
          const refKey = seg.id || "__all__";

          return (
            <button
              key={refKey}
              ref={(el) => {
                tabRefs.current[refKey] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onChange(seg.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              style={
                isSelected && !pill.ready
                  ? {
                      backgroundColor: "var(--bd-cobalt)",
                      boxShadow: "var(--bd-shadow-cobalt)",
                    }
                  : undefined
              }
              className={cn(
                "relative z-10 flex-1 sm:flex-initial inline-flex items-center justify-center h-[36px] px-[8px] sm:px-[16px] rounded-[8px] text-[11.5px] sm:text-[13px] tracking-[-0.01em] whitespace-nowrap cursor-pointer select-none",
                "transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)] focus-visible:ring-offset-1",
                isSelected
                  ? "text-white font-semibold"
                  : "text-[var(--bd-text-secondary)] hover:text-[var(--bd-text-primary)] hover:bg-[var(--bd-segmented-hover)] font-medium"
              )}
            >
              {seg.label}
            </button>
          );
        })}
      </div>

      {/* Table / Cards View Switcher */}
      <div
        role="group"
        aria-label="Directory layout view"
        style={{
          backgroundColor: "var(--bd-segmented-bg)",
          borderColor: "var(--bd-border)",
        }}
        className="inline-flex self-end sm:self-auto items-center p-[4px] rounded-[10px] border shrink-0"
      >
        <button
          type="button"
          onClick={() => onViewModeChange("table")}
          aria-pressed={viewMode === "table"}
          title="Table View"
          className={cn(
            "inline-flex items-center gap-[6px] h-[34px] px-[12px] rounded-[7px] text-[12.5px] font-medium cursor-pointer transition-all duration-200",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]",
            viewMode === "table"
              ? "bg-[var(--bd-surface-elevated)] text-[var(--bd-text-primary)] border border-[var(--bd-border)] shadow-xs font-semibold"
              : "text-[var(--bd-text-muted)] hover:text-[var(--bd-text-primary)] border border-transparent"
          )}
        >
          <svg
            width={14}
            height={14}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <line x1="3" y1="10" x2="21" y2="10" />
            <line x1="3" y1="15" x2="21" y2="15" />
          </svg>
          <span>Table</span>
        </button>

        <button
          type="button"
          onClick={() => onViewModeChange("grid")}
          aria-pressed={viewMode === "grid"}
          title="Cards View"
          className={cn(
            "inline-flex items-center gap-[6px] h-[34px] px-[12px] rounded-[7px] text-[12.5px] font-medium cursor-pointer transition-all duration-200",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bd-cobalt)]",
            viewMode === "grid"
              ? "bg-[var(--bd-surface-elevated)] text-[var(--bd-text-primary)] border border-[var(--bd-border)] shadow-xs font-semibold"
              : "text-[var(--bd-text-muted)] hover:text-[var(--bd-text-primary)] border border-transparent"
          )}
        >
          <svg
            width={14}
            height={14}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.9}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
          </svg>
          <span>Cards</span>
        </button>
      </div>
    </div>
  );
}
