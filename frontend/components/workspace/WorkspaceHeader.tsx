/**
 * components/workspace/WorkspaceHeader.tsx
 * ========================================
 * Section A — Clean, Persona-Aware Legislative Workspace Header.
 *
 * Implements:
 * - Compact editorial header: "Your Legislative Workspace" + persona-relevant subtitle
 * - Clean 4-stakeholder Persona Selector (Investor, Business Owner, Analyst / Researcher, General Public)
 * - Restrained right-aligned actions: Search/Command (⌘K), Notification drawer trigger,
 *   ONE persona-specific Mercury Cobalt primary action, and a clean More Actions menu
 * - Preserves onboarding organization label and access to Discovery Guide / Persona Setup without clutter
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { CanonicalPersona, OnboardingHandoffData } from "@/lib/onboarding/handoff";
import {
  WORKSPACE_PERSONA_ORDER,
  WORKSPACE_PERSONA_VIEWS,
} from "@/lib/workspace/personaConfig";
import {
  AlertsIcon,
  SearchIcon,
  ChevronDownIcon,
  BillsIcon,
  CompareIcon,
  WatchlistIcon,
  OverviewIcon,
  CoverageIcon,
  WorkspaceIcon,
} from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

export interface WorkspaceHeaderProps {
  activePersona: CanonicalPersona;
  onSelectPersona: (persona: CanonicalPersona) => void;
  handoff: OnboardingHandoffData;
  unreadNotificationsCount: number;
  onOpenSearch: () => void;
  onOpenNotifications: () => void;
  onOpenGuidance: () => void;
  onOpenPersonaOrientation: () => void;
  onRefresh: () => void;
  loading?: boolean;
}

export function WorkspaceHeader({
  activePersona,
  onSelectPersona,
  handoff,
  unreadNotificationsCount,
  onOpenSearch,
  onOpenNotifications,
  onOpenGuidance,
  onOpenPersonaOrientation,
  onRefresh,
  loading = false,
}: WorkspaceHeaderProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const personaView = WORKSPACE_PERSONA_VIEWS[activePersona];

  useEffect(() => {
    if (!moreOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    const handleMouseDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [moreOpen]);

  const handlePersonaKeyDown = (e: React.KeyboardEvent, currentIndex: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = WORKSPACE_PERSONA_ORDER[(currentIndex + 1) % WORKSPACE_PERSONA_ORDER.length];
      onSelectPersona(next);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev =
        WORKSPACE_PERSONA_ORDER[
          (currentIndex - 1 + WORKSPACE_PERSONA_ORDER.length) % WORKSPACE_PERSONA_ORDER.length
        ];
      onSelectPersona(prev);
    }
  };

  return (
    <header className="relative z-20 space-y-5 pb-6 border-b border-[var(--ws-border)]">
      {/* Top Row: Heading + Restrained Action Controls */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="ws-header-enter flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-semibold tracking-[0.01em] text-[var(--ws-accent-text)]">
              Personalized Decision Center
            </span>
            {handoff.completed && handoff.orgName && (
              <>
                <span className="text-[var(--ws-text-muted)]" aria-hidden="true">·</span>
                <span
                  data-testid="workspace-org-label"
                  className="text-[13px] text-[var(--ws-text-muted)] truncate max-w-[260px]"
                >
                  {handoff.orgName}
                </span>
              </>
            )}
          </div>

          <h1 className="ws-header-title text-[26px] sm:text-[30px] font-semibold tracking-tight text-[var(--ws-text-primary)] leading-[1.18]">
            Your Legislative Workspace
          </h1>

          <p className="ws-header-subtitle text-[14.5px] sm:text-[15px] text-[var(--ws-text-secondary)] max-w-2xl leading-[1.6]">
            {personaView.tagline}
          </p>
        </div>

        {/* Right Utility & Single Primary Action */}
        <div className="ws-header-enter flex flex-wrap items-center gap-2 shrink-0">
          {/* Search / Command Trigger */}
          <button
            type="button"
            onClick={onOpenSearch}
            data-testid="workspace-search-btn"
            aria-label="Search bills, companies, or open command palette"
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] hover:bg-[var(--ws-surface-hover)] hover:border-[var(--ws-border-strong)] text-[13px] font-medium text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
          >
            <SearchIcon size={15} />
            <span className="hidden sm:inline">Search</span>
            <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[11px] font-mono rounded bg-[var(--ws-surface-elevated)] text-[var(--ws-text-muted)] border border-[var(--ws-border-subtle)]">
              ⌘K
            </kbd>
          </button>

          {/* Notifications Drawer Trigger */}
          <button
            type="button"
            onClick={onOpenNotifications}
            data-testid="workspace-notifications-btn"
            aria-label={
              unreadNotificationsCount > 0
                ? `Open notifications (${unreadNotificationsCount} unread)`
                : "Open notifications"
            }
            className="relative inline-flex items-center justify-center h-9 w-9 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] hover:bg-[var(--ws-surface-hover)] hover:border-[var(--ws-border-strong)] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
          >
            <AlertsIcon size={16} />
            {unreadNotificationsCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--ws-accent)] ring-2 ring-[var(--ws-surface)]"
              />
            )}
          </button>

          {/* Primary Action (Mercury Cobalt — Single Primary CTA per Persona) */}
          <Link
            href={personaView.primaryAction.href}
            data-testid="workspace-primary-action"
            title={personaView.primaryAction.description}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-[var(--ws-accent)] hover:bg-[var(--ws-accent-hover)] text-white text-[13px] font-semibold transition-colors shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ws-canvas)]"
          >
            <span>{personaView.primaryAction.label}</span>
          </Link>

          {/* Secondary More Actions Dropdown */}
          <div className="relative" ref={moreRef}>
            <button
              type="button"
              onClick={() => setMoreOpen((prev) => !prev)}
              aria-expanded={moreOpen}
              aria-haspopup="menu"
              data-testid="workspace-more-actions-btn"
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-surface)] hover:bg-[var(--ws-surface-hover)] hover:border-[var(--ws-border-strong)] text-[13px] font-medium text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
            >
              <span>More</span>
              <ChevronDownIcon
                size="xs"
                className={cn("transition-transform duration-150", moreOpen && "rotate-180")}
              />
            </button>

            {moreOpen && (
              <div
                role="menu"
                aria-label="Additional workspace actions"
                className="absolute right-0 mt-2 w-60 rounded-xl border border-[var(--ws-border-strong)] bg-[var(--ws-surface)] py-1.5 z-40 ws-persona-swap"
                style={{ boxShadow: "var(--ws-shadow-md)" }}
              >
                <div className="px-3 py-1.5 text-[11.5px] font-semibold text-[var(--ws-text-muted)]">
                  Workspace Tools
                </div>

                <Link
                  href="/watchlists"
                  role="menuitem"
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors"
                >
                  <WatchlistIcon size="sm" />
                  <span>Manage Watchlists</span>
                </Link>

                <Link
                  href="/alerts"
                  role="menuitem"
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors"
                >
                  <AlertsIcon size="sm" />
                  <span>Alerts Center</span>
                </Link>

                <Link
                  href="/bills/compare"
                  role="menuitem"
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors"
                >
                  <CompareIcon size="sm" />
                  <span>Compare Legislation</span>
                </Link>

                <Link
                  href="/overview"
                  role="menuitem"
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors"
                >
                  <OverviewIcon size="sm" />
                  <span>Platform Overview</span>
                </Link>

                <Link
                  href="/coverage"
                  role="menuitem"
                  onClick={() => setMoreOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors"
                >
                  <CoverageIcon size="sm" />
                  <span>System Coverage &amp; Audit</span>
                </Link>

                <div className="my-1.5 border-t border-[var(--ws-border-subtle)]" />

                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-open-guidance-btn"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenGuidance();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors text-left"
                >
                  <BillsIcon size="sm" />
                  <span>Platform Discovery Guide</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid="menu-open-orientation-btn"
                  onClick={() => {
                    setMoreOpen(false);
                    onOpenPersonaOrientation();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors text-left"
                >
                  <WorkspaceIcon size="sm" />
                  <span>Persona Setup &amp; Focus</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onRefresh();
                  }}
                  disabled={loading}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-[13px] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)] transition-colors text-left disabled:opacity-50"
                >
                  <span className="inline-block w-3.5 text-center" aria-hidden="true">↻</span>
                  <span>{loading ? "Refreshing..." : "Refresh Data"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Clean 4-Stakeholder Persona Selector with subtle stagger */}
      <div className="ws-header-stagger flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0">
          <span
            id="persona-selector-label"
            className="text-[13px] font-medium text-[var(--ws-text-muted)] shrink-0"
          >
            View as:
          </span>

          <div
            role="tablist"
            aria-labelledby="persona-selector-label"
            data-testid="workspace-persona-selector"
            className="inline-grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl border border-[var(--ws-border)] bg-[var(--ws-surface)] max-w-full"
          >
            {WORKSPACE_PERSONA_ORDER.map((personaId, index) => {
              const p = WORKSPACE_PERSONA_VIEWS[personaId];
              const isSelected = activePersona === personaId;
              return (
                <button
                  key={personaId}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  data-testid={`persona-tab-${personaId.toLowerCase()}`}
                  style={{ ["--stagger-index" as string]: index }}
                  onClick={() => onSelectPersona(personaId)}
                  onKeyDown={(e) => handlePersonaKeyDown(e, index)}
                  className={cn(
                    "ws-persona-tab-enter px-3.5 py-1.5 rounded-lg text-[13px] font-medium transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]",
                    isSelected
                      ? "bg-[var(--ws-accent)] text-white shadow-xs font-semibold"
                      : "text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-hover)]"
                  )}
                >
                  {p.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Subtle non-mutating guarantee note */}
        <div className="hidden xl:flex items-center gap-2 text-[12.5px] text-[var(--ws-text-muted)]">
          <span>Prioritizes layout only</span>
          <span aria-hidden="true" className="text-[var(--ws-text-faint)]">·</span>
          <button
            type="button"
            onClick={onOpenGuidance}
            data-testid="toggle-guidance-btn"
            className="text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] underline-offset-4 hover:underline transition-colors"
          >
            Platform Guide
          </button>
        </div>
      </div>
    </header>
  );
}

export default WorkspaceHeader;
