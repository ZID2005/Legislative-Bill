/**
 * components/layout/TopNavbar.tsx
 * =================================
 * Seance App Global Navigation Chrome — Mercury Institutional Redesign.
 *
 * Design & Interaction Principles:
 * - Zero raw emojis or noisy top-bar NEW/AI badges
 * - Architectural frosted glass surface calibrated for Dark (Onyx) & Light (Alabaster)
 * - Fluid gliding hover pill & spring-animated Cobalt active route indicator
 * - Zero-rerender pointer-tracking ambient spotlight along the hairline border
 * - Hover-intent floating glass mega-menus (2-column Legislation grid, crisp vector icons,
 *   staggered item entrance, hover-bridge gap prevention)
 * - Cohesive de-boxed right utility cluster: frosted Command Palette trigger, live radar-ping
 *   monitoring telemetry, micro-animated notifications bell, sliding ThemeSwitcher, and
 *   refined CollabToolbar capsule
 * - Full WCAG 2.2 accessibility, keyboard navigation, and prefers-reduced-motion support
 */

"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { UserSession, authApi } from "@/lib/api/auth";
import {
  isVerifiedAdminSession,
  isVerifiedAuthenticatedSession,
  onAuthSessionChange,
} from "@/lib/auth/session";
import { monitoringApi } from "@/lib/api/monitoring";
import type { FreshnessResponse } from "@/types/api";
import { portfolioApi } from "@/lib/api/portfolio";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { SeanceBrand } from "@/components/brand/SeanceBrand";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import {
  CollabToolbar,
  Collaborator,
  getAuthenticatedUserInitial,
} from "@/components/ui/collab-toolbar";
import { ImportHoldingsModal } from "@/components/portfolio/ImportHoldingsModal";
import {
  WorkspaceIcon,
  BillsIcon,
  ExplorerIcon,
  StatesIcon,
  LatestBillsIcon,
  CalendarIcon,
  FeedIcon,
  CompareIcon,
  OverviewIcon,
  PredictionsIcon,
  RiskIcon,
  AnticipationIcon,
  CompaniesIcon,
  IndustriesIcon,
  SectorsIcon,
  PortfolioIcon,
  ReportsIcon,
  AiAnalystIcon,
  MonitoringIcon,
  CoverageIcon,
  WatchlistIcon,
  AlertsIcon,
  NotificationsIcon,
  SettingsIcon,
  SearchIcon,
  CloseIcon,
  ChevronDownIcon,
  IconProps,
} from "@/components/ui/Icons";

// ---------------------------------------------------------------------------
// Vector Icon Registry (replaces all emojis cleanly)
// ---------------------------------------------------------------------------

export type NavIconKey =
  | "workspace"
  | "bills"
  | "explorer"
  | "states"
  | "latest"
  | "calendar"
  | "feed"
  | "compare"
  | "overview"
  | "predictions"
  | "risk"
  | "anticipation"
  | "companies"
  | "industries"
  | "sectors"
  | "portfolio"
  | "reports"
  | "ai"
  | "monitoring"
  | "coverage"
  | "watchlists"
  | "alerts"
  | "notifications"
  | "settings";

const NAV_ICON_MAP: Record<NavIconKey, React.ComponentType<IconProps>> = {
  workspace: WorkspaceIcon,
  bills: BillsIcon,
  explorer: ExplorerIcon,
  states: StatesIcon,
  latest: LatestBillsIcon,
  calendar: CalendarIcon,
  feed: FeedIcon,
  compare: CompareIcon,
  overview: OverviewIcon,
  predictions: PredictionsIcon,
  risk: RiskIcon,
  anticipation: AnticipationIcon,
  companies: CompaniesIcon,
  industries: IndustriesIcon,
  sectors: SectorsIcon,
  portfolio: PortfolioIcon,
  reports: ReportsIcon,
  ai: AiAnalystIcon,
  monitoring: MonitoringIcon,
  coverage: CoverageIcon,
  watchlists: WatchlistIcon,
  alerts: AlertsIcon,
  notifications: NotificationsIcon,
  settings: SettingsIcon,
};

function NavVectorIcon({
  iconKey,
  size = 15,
  className,
}: {
  iconKey?: NavIconKey;
  size?: number;
  className?: string;
}) {
  if (!iconKey) return null;
  const IconComp = NAV_ICON_MAP[iconKey];
  if (!IconComp) return null;
  return <IconComp size={size} className={className} />;
}

// ---------------------------------------------------------------------------
// Nav types and structures
// ---------------------------------------------------------------------------

export interface NavChild {
  label: string;
  href: string;
  description?: string;
  badge?: "LIVE";
  icon?: NavIconKey;
}

export interface NavGroup {
  id: string;
  label: string;
  eyebrow?: string;
  icon?: NavIconKey;
  href?: string; // if set, direct link (no dropdown)
  children?: NavChild[];
  columns?: 1 | 2;
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "workspace",
    label: "Workspace",
    href: "/workspace",
    icon: "workspace",
  },
  {
    id: "legislation",
    label: "Legislation",
    eyebrow: "Legislative Intelligence",
    columns: 2,
    children: [
      {
        label: "Bills Directory",
        href: "/bills",
        icon: "bills",
        description: "Central & State legislative enactments index",
      },
      {
        label: "Legislative Explorer",
        href: "/explorer",
        icon: "explorer",
        description: "Dual-view multi-facet statutory discovery",
      },
      {
        label: "Latest Enactments",
        href: "/latest-bills",
        icon: "latest",
        description: "Recently introduced Central & State bills",
        badge: "LIVE",
      },
      {
        label: "Upcoming Calendar",
        href: "/upcoming-legislation",
        icon: "calendar",
        description: "Parliamentary sessions & committee agendas",
      },
      {
        label: "Bill Comparison",
        href: "/bills/compare",
        icon: "compare",
        description: "Side-by-side statutory provision diff",
      },
      {
        label: "Platform Overview",
        href: "/overview",
        icon: "overview",
        description: "System-wide coverage & audited baseline",
      },
    ],
  },
  {
    id: "markets",
    label: "Markets & Risk",
    eyebrow: "Market Analytics & Risk",
    columns: 1,
    children: [
      {
        label: "Market Predictions",
        href: "/predictions",
        icon: "predictions",
        description: "4,700 event-study records across 5 horizons",
      },
      {
        label: "Legislative Risk Matrix",
        href: "/risk",
        icon: "risk",
        description: "Systemic risk classification & ISIN calculator",
      },
      {
        label: "Pre-Event Anticipation",
        href: "/anticipation",
        icon: "anticipation",
        description: "940 diffusion scores & news evidence trails",
      },
    ],
  },
  {
    id: "entities",
    label: "Corporate Universe",
    eyebrow: "Corporate Coverage",
    columns: 1,
    children: [
      {
        label: "Corporate Directory",
        href: "/companies",
        icon: "companies",
        description: "70 entities: 47 Quant, 20 Intel, 3 Reference",
      },
      {
        label: "Industries Taxonomy",
        href: "/industries",
        icon: "industries",
        description: "13 sectors & granular regulatory industries",
      },
      {
        label: "Macro Economic Sectors",
        href: "/sectors",
        icon: "sectors",
        description: "Macro policy transmission channels",
      },
    ],
  },
  {
    id: "portfolio",
    label: "Portfolio",
    href: "/portfolio",
    icon: "portfolio",
  },
  {
    id: "reports",
    label: "Reports",
    href: "/reports",
    icon: "reports",
  },
  {
    id: "ai",
    label: "AI Analyst",
    href: "/ai-analyst",
    icon: "ai",
  },
];

// ---------------------------------------------------------------------------
// Understated Live Indicator (dropdown items only — zero top-bar badge spam)
// ---------------------------------------------------------------------------

function LiveDotTag() {
  return (
    <span className="inline-flex items-center gap-1.5 text-[9.5px] font-mono font-semibold uppercase tracking-wider text-emerald-500 dark:text-emerald-400">
      <span className="relative flex h-1.5 w-1.5">
        <span className="nav-radar-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
      </span>
      LIVE
    </span>
  );
}

// ---------------------------------------------------------------------------
// Floating Glass Dropdown Menu
// ---------------------------------------------------------------------------

function DropdownMenu({
  group,
  pathname,
  onClose,
  onOpenSearch,
  focusFirstOnMount,
}: {
  group: NavGroup;
  pathname: string | null;
  onClose: () => void;
  onOpenSearch: () => void;
  focusFirstOnMount: boolean;
}) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusFirstOnMount) return;
    const firstLink = menuRef.current?.querySelector<HTMLAnchorElement>("a");
    firstLink?.focus();
  }, [focusFirstOnMount]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
    }
  };

  if (!group.children) return null;

  const isTwoCol = group.columns === 2;

  return (
    <div
      ref={menuRef}
      onKeyDown={handleKeyDown}
      className={cn(
        "absolute top-full left-0 pt-2.5 z-50",
        isTwoCol ? "w-[552px]" : "w-[348px]"
      )}
    >
      <div
        role="menu"
        aria-label={`${group.label} navigation`}
        className="nav-glass-popover nav-popover-enter rounded-2xl overflow-hidden"
      >
        {/* Subtle Specular Header */}
        <div className="flex items-center justify-between px-[16px] pt-[12px] pb-[8px] border-b border-[var(--nav-border)]">
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.11em] text-[var(--ws-text-muted)]">
            {group.eyebrow || group.label}
          </span>
          <span className="text-[10px] font-mono text-[var(--ws-text-faint)] tabular-nums">
            {group.children.length} views
          </span>
        </div>

        {/* Navigation Links Grid */}
        <div
          className={cn(
            "p-[8px]",
            isTwoCol ? "grid grid-cols-2 gap-[4px]" : "flex flex-col gap-[2px]"
          )}
        >
          {group.children.map((child, idx) => {
            const isChildActive =
              pathname === child.href ||
              (!!pathname && child.href !== "/" && pathname.startsWith(child.href + "/"));

            return (
              <Link
                key={child.href}
                href={child.href}
                onClick={onClose}
                role="menuitem"
                style={{ "--nav-item-idx": idx } as React.CSSProperties}
                className={cn(
                  "nav-item-stagger group/item flex items-start gap-[12px] px-[10px] py-[10px] rounded-[12px] transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]",
                  isChildActive
                    ? "bg-[var(--ws-accent-soft)]"
                    : "hover:bg-[var(--nav-hover-pill)] focus:bg-[var(--nav-hover-pill)]"
                )}
              >
                {/* Vector Icon Tile */}
                <span
                  className={cn(
                    "mt-[2px] flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-[8px] border transition-all duration-200",
                    isChildActive
                      ? "bg-[var(--ws-accent)]/15 border-[var(--ws-accent-border)] text-[var(--ws-accent-text)]"
                      : "bg-[var(--nav-icon-well)] border-[var(--nav-icon-well-border)] text-[var(--ws-text-muted)] group-hover/item:border-[var(--ws-accent-border)] group-hover/item:bg-[var(--ws-accent-soft)] group-hover/item:text-[var(--ws-accent-text)]"
                  )}
                >
                  <NavVectorIcon iconKey={child.icon} size={15} />
                </span>

                {/* Text Content */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-[8px]">
                    <span
                      className={cn(
                        "text-[13px] font-medium leading-tight truncate transition-colors",
                        isChildActive
                          ? "text-[var(--ws-text-primary)]"
                          : "text-[var(--ws-text-primary)]/90 group-hover/item:text-[var(--ws-text-primary)]"
                      )}
                    >
                      {child.label}
                    </span>

                    <span className="flex items-center gap-[6px] shrink-0">
                      {child.badge === "LIVE" && <LiveDotTag />}
                      <span
                        aria-hidden="true"
                        className="text-[11px] text-[var(--ws-accent-text)] opacity-0 -translate-x-1 group-hover/item:opacity-100 group-hover/item:translate-x-0 transition-all duration-200"
                      >
                        →
                      </span>
                    </span>
                  </div>
                  {child.description && (
                    <p className="text-[11.5px] text-[var(--ws-text-muted)] mt-[2px] line-clamp-1 leading-snug">
                      {child.description}
                    </p>
                  )}
                </div>
              </Link>
            );
          })}
        </div>

        {/* Quiet Command Footer for 2-Column Mega-Menu */}
        {isTwoCol && (
          <div className="flex items-center justify-between px-[16px] py-[9px] border-t border-[var(--nav-border)] bg-[var(--nav-control-bg)]">
            <span className="text-[11px] text-[var(--ws-text-muted)]">
              Jump directly to any bill, state, or ticker
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSearch();
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--ws-accent-text)] hover:underline cursor-pointer"
            >
              <span>Quick Search</span>
              <kbd className="px-1.5 py-0.5 text-[9.5px] font-mono rounded bg-[var(--nav-icon-well)] border border-[var(--nav-control-border)] text-[var(--ws-text-muted)]">
                ⌘K
              </kbd>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Mobile Slide-Over Drawer
// ---------------------------------------------------------------------------

const WORKSPACE_UTILITY_LINKS: Array<{
  href: string;
  label: string;
  icon: NavIconKey;
}> = [
    { href: "/coverage", label: "Platform Coverage", icon: "coverage" },
    { href: "/watchlists", label: "Custom Watchlists", icon: "watchlists" },
    { href: "/alerts", label: "Alerts Center", icon: "alerts" },
    { href: "/notifications", label: "Notifications", icon: "notifications" },
    { href: "/settings", label: "Settings & RBAC", icon: "settings" },
  ];

const ADMIN_OPERATIONAL_LINKS: Array<{
  href: string;
  label: string;
  icon: NavIconKey;
  badge: string;
}> = [
    {
      href: "/live-discovery",
      label: "Live Intake Feed",
      icon: "feed",
      badge: "ADMIN",
    },
    {
      href: "/monitoring",
      label: "Legislative Monitoring",
      icon: "monitoring",
      badge: "OPS",
    },
  ];

function MobileDrawer({
  open,
  onClose,
  session,
  isVerifiedAdmin,
}: {
  open: boolean;
  onClose: () => void;
  session: UserSession | null;
  isVerifiedAdmin: boolean;
}) {
  const pathname = usePathname();
  const drawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 bg-[var(--overlay-backdrop)] backdrop-blur-sm z-40 ws-backdrop-enter"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={drawerRef}
        className="fixed inset-y-0 right-0 w-80 max-w-[86vw] nav-glass-popover z-50 flex flex-col ws-drawer-enter rounded-l-2xl border-y-0 border-r-0"
        role="dialog"
        aria-label="Mobile navigation"
        aria-modal="true"
      >
        <div className="flex items-center justify-between px-[16px] h-[56px] border-b border-[var(--nav-border)]">
          <SeanceBrand
            size="sm"
            href={null}
            showSublabel={false}
            aria-label="Seance"
          />
          <button
            type="button"
            onClick={onClose}
            className="flex h-[32px] w-[32px] items-center justify-center rounded-full text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--nav-control-hover)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)] cursor-pointer"
            aria-label="Close navigation"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        {/* Mobile Theme Selector */}
        <div className="px-[16px] py-[10px] border-b border-[var(--nav-border)] flex items-center justify-between">
          <span className="text-xs text-[var(--ws-text-muted)] font-medium">
            Appearance
          </span>
          <ThemeSwitcher size="sm" />
        </div>

        {/* Scrollable Navigation Content */}
        <nav
          className="flex-1 overflow-y-auto py-[12px] px-[12px] space-y-[20px]"
          aria-label="Mobile navigation links"
        >
          {/* Quick Anchors */}
          <div className="grid grid-cols-2 gap-[8px] pb-[12px] border-b border-[var(--nav-border)]">
            <Link
              href="/workspace"
              onClick={onClose}
              className={cn(
                "flex items-center gap-[8px] px-[12px] py-[8px] rounded-[12px] text-xs font-medium transition-all",
                pathname === "/workspace"
                  ? "bg-[var(--ws-accent)] text-white shadow-sm"
                  : "bg-[var(--nav-control-bg)] border border-[var(--nav-control-border)] text-[var(--ws-text-primary)] hover:bg-[var(--nav-control-hover)]"
              )}
            >
              <WorkspaceIcon size={14} />
              <span>Workspace</span>
            </Link>
            <Link
              href="/portfolio"
              onClick={onClose}
              className={cn(
                "flex items-center gap-[8px] px-[12px] py-[8px] rounded-[12px] text-xs font-medium transition-all",
                pathname === "/portfolio"
                  ? "bg-[var(--ws-accent)] text-white shadow-sm"
                  : "bg-[var(--nav-control-bg)] border border-[var(--nav-control-border)] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--nav-control-hover)]"
              )}
            >
              <PortfolioIcon size={14} />
              <span>Portfolio</span>
            </Link>
          </div>

          {NAV_GROUPS.filter(
            (g) => g.id !== "workspace" && g.id !== "portfolio"
          ).map((group) => (
            <div key={group.id} className="space-y-1">
              <div className="px-2.5 py-0.5">
                <span className="text-[10px] font-semibold tracking-[0.1em] uppercase text-[var(--ws-text-faint)]">
                  {group.label}
                </span>
              </div>

              {group.href && (
                <Link
                  href={group.href}
                  onClick={onClose}
                  className={cn(
                    "flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors",
                    pathname === group.href
                      ? "bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] font-semibold"
                      : "text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--nav-hover-pill)]"
                  )}
                >
                  <NavVectorIcon iconKey={group.icon} size={14} />
                  <span>{group.label}</span>
                </Link>
              )}

              {group.children && (
                <ul className="space-y-0.5">
                  {group.children.map((child) => {
                    const isActive = pathname === child.href;
                    return (
                      <li key={child.href}>
                        <Link
                          href={child.href}
                          onClick={onClose}
                          className={cn(
                            "flex items-center justify-between px-3 py-2 rounded-xl text-xs transition-colors",
                            isActive
                              ? "bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] font-semibold"
                              : "text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--nav-hover-pill)]"
                          )}
                        >
                          <div className="flex items-center gap-2.5 truncate">
                            <NavVectorIcon
                              iconKey={child.icon}
                              size={14}
                              className="opacity-75"
                            />
                            <span className="truncate">{child.label}</span>
                          </div>
                          {child.badge === "LIVE" && <LiveDotTag />}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}

          {/* System & Observability (Admin operational links rendered ONLY for backend-verified ADMIN/OWNER) */}
          <div className="space-y-2 pt-3 border-t border-[var(--nav-border)]">
            {isVerifiedAdmin && (
              <div
                data-testid="mobile-admin-nav-section"
                className="space-y-1 pb-2 border-b border-[var(--nav-border)]"
              >
                <div className="px-2.5 py-0.5 flex items-center justify-between">
                  <span className="text-[10px] font-semibold tracking-[0.1em] uppercase text-[var(--ws-accent-text)]">
                    Administration
                  </span>
                  <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] border border-[var(--ws-accent-border)]">
                    ADMIN
                  </span>
                </div>
                <ul className="space-y-0.5">
                  {ADMIN_OPERATIONAL_LINKS.map((item) => (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        className={cn(
                          "flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-colors",
                          pathname === item.href
                            ? "bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] font-semibold"
                            : "text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--nav-hover-pill)]"
                        )}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <NavVectorIcon
                            iconKey={item.icon}
                            size={14}
                            className="opacity-80 text-[var(--ws-accent-text)]"
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="text-[9px] font-mono font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--nav-icon-well)] border border-[var(--nav-control-border)] text-[var(--ws-text-muted)] shrink-0">
                          {item.badge}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="space-y-1">
              <div className="px-2.5 py-0.5">
                <span className="text-[10px] font-semibold tracking-[0.1em] uppercase text-[var(--ws-text-faint)]">
                  System &amp; Account
                </span>
              </div>
              <ul className="space-y-0.5">
                {WORKSPACE_UTILITY_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onClose}
                      className={cn(
                        "flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs transition-colors",
                        pathname === item.href
                          ? "bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] font-semibold"
                          : "text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--nav-hover-pill)]"
                      )}
                    >
                      <NavVectorIcon
                        iconKey={item.icon}
                        size={14}
                        className="opacity-75"
                      />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </nav>

        {/* Drawer User Footer */}
        <div className="border-t border-[var(--nav-border)] p-3 flex-shrink-0">
          <div className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-[var(--nav-control-bg)] border border-[var(--nav-control-border)]">
            <div className="h-7 w-7 rounded-full border border-[#5266eb]/40 bg-gradient-to-br from-[#5266eb]/25 via-[#6366f1]/15 to-transparent flex items-center justify-center text-xs font-semibold text-[var(--ws-text-primary)] flex-shrink-0">
              {getAuthenticatedUserInitial(session)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--ws-text-primary)] truncate">
                {session?.display_name || session?.name || "Guest Visitor"}
              </p>
              <p className="text-[10px] text-[var(--ws-text-muted)] font-mono truncate">
                {session
                  ? `${session.role || "MEMBER"} · ${session.tenant_id || "default"}`
                  : "UNAUTHENTICATED · public"}
              </p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Secondary Account Popover Links
// ---------------------------------------------------------------------------

const PROFILE_MENU_ITEMS: Array<{
  href: string;
  label: string;
  icon: NavIconKey;
}> = [
    { href: "/workspace", label: "Daily Workspace", icon: "workspace" },
    { href: "/watchlists", label: "Custom Watchlists", icon: "watchlists" },
    { href: "/alerts", label: "Alerts Center", icon: "alerts" },
    { href: "/coverage", label: "Platform Coverage Audit", icon: "coverage" },
    { href: "/settings", label: "Settings & RBAC", icon: "settings" },
    { href: "/onboarding", label: "Onboarding Tour", icon: "ai" },
  ];

// ---------------------------------------------------------------------------
// Main TopNavbar Component
// ---------------------------------------------------------------------------

export function TopNavbar() {
  const pathname = usePathname();
  const router = useRouter();

  const isOnboarding =
    pathname === "/onboarding" ||
    (typeof pathname === "string" && pathname.startsWith("/onboarding"));

  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [dropdownOpenedByKeyboard, setDropdownOpenedByKeyboard] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [session, setSession] = useState<UserSession | null>(null);
  const [authResolved, setAuthResolved] = useState(false);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [freshnessSummary, setFreshnessSummary] =
    useState<FreshnessResponse | null>(null);
  const [freshnessLoading, setFreshnessLoading] = useState(true);
  const [isScrolled, setIsScrolled] = useState(false);
  const [navHidden, setNavHidden] = useState(false);
  const [pointerActive, setPointerActive] = useState(false);

  // Fluid Sliding Liquid-Glass Hover Pill & Active Bottom Gleam geometry
  const [hoverPill, setHoverPill] = useState<{
    left: number;
    width: number;
    visible: boolean;
  }>({ left: 0, width: 0, visible: false });

  const [activeRail, setActiveRail] = useState<{
    left: number;
    width: number;
    visible: boolean;
  }>({ left: 0, width: 0, visible: false });

  const capsuleRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<Record<string, HTMLElement | null>>({});
  const closeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Scroll hide/reveal state refs (zero re-render per scroll frame)
  const isHiddenRef = useRef<boolean>(false);
  const modalLockRef = useRef<boolean>(false);

  const clearCloseTimer = useCallback(() => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  }, []);

  const scheduleCloseDropdown = useCallback(() => {
    clearCloseTimer();
    closeTimeoutRef.current = setTimeout(() => {
      setActiveDropdown(null);
      setDropdownOpenedByKeyboard(false);
    }, 150);
  }, [clearCloseTimer]);

  const closeDropdownImmediate = useCallback(() => {
    clearCloseTimer();
    setActiveDropdown(null);
    setDropdownOpenedByKeyboard(false);
  }, [clearCloseTimer]);

  useEffect(() => () => clearCloseTimer(), [clearCloseTimer]);

  // Keep visible only while full-screen modal/drawer is open
  useEffect(() => {
    modalLockRef.current = mobileOpen || commandPaletteOpen;
  }, [mobileOpen, commandPaletteOpen]);

  // Always reveal navbar cleanly on route navigation
  useEffect(() => {
    if (isOnboarding || typeof window === "undefined") return;
    const y = Math.max(0, window.scrollY || 0);
    const shouldHide = y > 36;
    isHiddenRef.current = shouldHide;
    const rafId = requestAnimationFrame(() => {
      setNavHidden(shouldHide);
      setIsScrolled(y > 14);
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOnboarding, pathname]);

  // Smooth blur-dissolve hide as soon as scrolling begins; reveal ONLY when back at the top
  useEffect(() => {
    if (isOnboarding || typeof window === "undefined") return;
    let rafId: number | null = null;
    let rafScheduled = false;

    const updateOnScroll = () => {
      rafScheduled = false;
      rafId = null;
      const y = Math.max(0, window.scrollY || 0);

      const scrolled = y > 14;
      setIsScrolled((prev) => (prev === scrolled ? prev : scrolled));

      if (modalLockRef.current) return;

      // Hysteresis thresholds: hide past 36px, re-show ONLY when reaching the top (<= 24px)
      if (!isHiddenRef.current && y > 36) {
        isHiddenRef.current = true;
        setNavHidden(true);
        setActiveDropdown(null);
        setProfileOpen(false);
        setHoverPill((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      } else if (isHiddenRef.current && y <= 24) {
        isHiddenRef.current = false;
        setNavHidden(false);
      }
    };

    const handleScroll = () => {
      if (!rafScheduled) {
        rafScheduled = true;
        rafId = requestAnimationFrame(updateOnScroll);
      }
    };

    updateOnScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [isOnboarding]);

  // Load backend-verified authenticated user session (never trust localStorage auth_user)
  useEffect(() => {
    if (isOnboarding || typeof window === "undefined") return;
    let cancelled = false;

    const syncVerifiedSession = (resetBeforeFetch: boolean) => {
      if (resetBeforeFetch && !cancelled) {
        setAuthResolved(false);
      }
      try {
        window.localStorage.removeItem("auth_user");
        window.localStorage.removeItem("auth_token");
      } catch {
        // Ignore storage restrictions
      }
      authApi
        .getMe()
        .then((user) => {
          if (cancelled) return;
          if (isVerifiedAuthenticatedSession(user)) {
            setSession(user);
          } else {
            setSession(null);
          }
          setAuthResolved(true);
        })
        .catch(() => {
          if (!cancelled) {
            setSession(null);
            setAuthResolved(true);
          }
        });
    };

    syncVerifiedSession(false);
    const unsubscribe = onAuthSessionChange(() => syncVerifiedSession(true));
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [isOnboarding]);

  // Fetch sanitized public dataset freshness (never polls admin-only /monitoring/overview)
  useEffect(() => {
    if (isOnboarding) return;
    let isMounted = true;
    const fetchFreshness = async () => {
      try {
        setFreshnessLoading(true);
        if (typeof monitoringApi.getFreshness === "function") {
          const data = await monitoringApi.getFreshness();
          if (isMounted) setFreshnessSummary(data);
        } else if (isMounted) {
          setFreshnessSummary(null);
        }
      } catch {
        if (isMounted) setFreshnessSummary(null);
      } finally {
        if (isMounted) setFreshnessLoading(false);
      }
    };

    fetchFreshness();
    const interval = setInterval(fetchFreshness, 60000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [isOnboarding]);

  // Keyboard shortcuts: ⌘K / Ctrl+K & Escape
  useEffect(() => {
    if (isOnboarding) return;
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setCommandPaletteOpen(false);
        closeDropdownImmediate();
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isOnboarding, closeDropdownImmediate]);

  // Outside click dismiss
  useEffect(() => {
    if (isOnboarding) return;
    const handler = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false);
      }
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        closeDropdownImmediate();
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOnboarding, closeDropdownImmediate]);

  const isGroupActive = useCallback(
    (group: NavGroup): boolean => {
      if (group.href) {
        return (
          pathname === group.href ||
          (!!pathname && pathname.startsWith(group.href + "/"))
        );
      }
      if (group.children) {
        if (
          group.id === "legislation" &&
          !!pathname &&
          (pathname === "/states" || pathname.startsWith("/states/"))
        ) {
          return true;
        }
        return group.children.some(
          (c) =>
            pathname === c.href ||
            (!!pathname && c.href !== "/" && pathname.startsWith(c.href + "/"))
        );
      }
      return false;
    },
    [pathname]
  );

  // Measure and position the sliding Cobalt active route rail
  const syncActiveRail = useCallback(() => {
    const activeGroup = NAV_GROUPS.find((g) => isGroupActive(g));
    if (!activeGroup || !navRef.current) {
      setActiveRail((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const el = itemRefs.current[activeGroup.id];
    if (!el || el.offsetWidth === 0) {
      setActiveRail((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const navRect = navRef.current.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const left = elRect.left - navRect.left + 10;
    const width = Math.max(16, elRect.width - 20);
    setActiveRail({ left, width, visible: true });
  }, [isGroupActive]);

  useEffect(() => {
    if (isOnboarding || typeof window === "undefined") return;
    const rafId = requestAnimationFrame(syncActiveRail);
    window.addEventListener("resize", syncActiveRail, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", syncActiveRail);
    };
  }, [isOnboarding, syncActiveRail]);

  // Measure and glide the translucent hover pill beneath hovered/focused nav item
  const moveHoverPillTo = useCallback((groupId: string) => {
    const nav = navRef.current;
    const el = itemRefs.current[groupId];
    if (!nav || !el || el.offsetWidth === 0) return;
    const navRect = nav.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    setHoverPill({
      left: elRect.left - navRect.left,
      width: elRect.width,
      visible: true,
    });
  }, []);

  const handleNavMouseLeave = useCallback(() => {
    scheduleCloseDropdown();
    setHoverPill((prev) => ({ ...prev, visible: false }));
  }, [scheduleCloseDropdown]);

  // Zero-rerender pointer-following liquid glass caustic sheen
  const handleCapsuleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!capsuleRef.current) return;
      const rect = capsuleRef.current.getBoundingClientRect();
      capsuleRef.current.style.setProperty(
        "--glass-mx",
        `${e.clientX - rect.left}px`
      );
      capsuleRef.current.style.setProperty(
        "--glass-my",
        `${e.clientY - rect.top}px`
      );
      if (!pointerActive) setPointerActive(true);
    },
    [pointerActive]
  );

  const handleCapsuleMouseLeave = useCallback(() => {
    setPointerActive(false);
  }, []);

  const isVerifiedAdmin = React.useMemo(
    () => authResolved && isVerifiedAdminSession(session),
    [authResolved, session]
  );

  // Public dataset freshness indicator (derived strictly from sanitized GET /api/v1/freshness)
  const pulseInfo = React.useMemo(() => {
    if (freshnessLoading && !freshnessSummary) {
      return { text: "Checking...", status: "loading" as const };
    }
    if (!freshnessSummary) {
      return { text: "Status Unknown", status: "unknown" as const };
    }
    const totalAvailable = Math.max(
      0,
      (freshnessSummary.total_datasets ?? 0) -
      (freshnessSummary.not_available_count ?? 0)
    );
    const activeCount =
      (freshnessSummary.live_count ?? 0) + (freshnessSummary.recent_count ?? 0);
    const isDegraded =
      freshnessSummary.overall_status &&
      freshnessSummary.overall_status !== "LIVE";
    return {
      text:
        totalAvailable > 0
          ? `${activeCount}/${totalAvailable} Active`
          : isDegraded
            ? "Delayed"
            : "Data Active",
      status: isDegraded ? ("degraded" as const) : ("healthy" as const),
    };
  }, [freshnessSummary, freshnessLoading]);

  // Authenticated user monogram for CollabToolbar
  const authenticatedUser = React.useMemo<Collaborator>(() => {
    const initial = getAuthenticatedUserInitial(session);
    const displayName = session
      ? (session.display_name && session.display_name.trim()) ||
      (session.name && session.name.trim()) ||
      (session.email && session.email.split("@")[0]) ||
      "Authenticated User"
      : "Guest Visitor";

    return {
      name: displayName,
      initials: initial,
      role: session?.role || "GUEST",
      tenantId: session?.tenant_id || "public",
      email: session?.email,
    };
  }, [session]);

  const handleImportHoldings = async (
    holdings: Parameters<typeof portfolioApi.importHoldings>[1]
  ) => {
    try {
      const pfs = await portfolioApi.listPortfolios();
      const targetId = pfs[0]?.portfolio_id || "default_portfolio";
      await portfolioApi.importHoldings(targetId, holdings);
      setUploadModalOpen(false);
      if (pathname === "/portfolio") {
        window.location.reload();
      } else {
        router.push("/portfolio");
      }
    } catch (err) {
      console.error("Header holdings import error:", err);
      throw err;
    }
  };

  if (isOnboarding) {
    return null;
  }

  return (
    <>
      {/* Seamless soft atmospheric fade behind floating navbar — zero hard border line */}
      <div
        aria-hidden="true"
        className="liquid-navbar-scrim fixed top-0 left-0 right-0 h-[84px] pointer-events-none z-20"
        style={{ opacity: navHidden ? 0 : 0.45 }}
      />

      <header
        className="fixed top-0 left-0 right-0 z-30 pt-[10px] sm:pt-[12px] px-[12px] sm:px-[20px] pointer-events-none"
        role="banner"
      >
        <div
          ref={capsuleRef}
          data-testid="liquid-app-navbar"
          data-scrolled={isScrolled ? "true" : "false"}
          data-nav-hidden={navHidden ? "true" : "false"}
          onMouseMove={handleCapsuleMouseMove}
          onMouseLeave={handleCapsuleMouseLeave}
          className="liquid-navbar-motion nav-mount-resolve pointer-events-auto relative mx-auto w-full max-w-[1440px] h-[52px] rounded-full flex items-center"
        >
          {/* Independent Sibling Liquid-Glass Surface Layer (prevents Chromium backdrop-filter nesting so child dropdowns get real live frost blur) */}
          <div
            aria-hidden="true"
            data-scrolled={isScrolled ? "true" : "false"}
            className="app-navbar-surface pointer-events-none absolute inset-0 rounded-full overflow-hidden"
          >
            {/* Curved Top Specular Glass Reflection Rim */}
            <div
              className="absolute inset-x-[36px] top-0 h-[1px] opacity-80"
              style={{
                background:
                  "linear-gradient(90deg, transparent 0%, var(--nav-specular) 50%, transparent 100%)",
              }}
            />

            {/* Pointer-Tracking Liquid Caustic Refraction Glow */}
            <div
              className="absolute inset-0 transition-opacity duration-300"
              style={{
                opacity: pointerActive ? 1 : 0,
                background:
                  "radial-gradient(280px circle at var(--glass-mx, 50%) var(--glass-my, 50%), var(--nav-caustic-1) 0%, var(--nav-caustic-2) 38%, transparent 72%)",
              }}
            />
          </div>

          <div className="relative flex items-center w-full h-full px-[12px] xl:px-[16px] gap-[8px] xl:gap-[12px]">
            {/* 1. Brand Mark */}
            <SeanceBrand
              size="sm"
              href="/"
              showSublabel={false}
              className="shrink-0 pl-[2px]"
              aria-label="Seance Home"
            />

            {/* Subtle Optical Divider */}
            <span
              aria-hidden="true"
              className="hidden lg:block h-[18px] w-[1px] bg-[var(--nav-border)] shrink-0"
            />

            {/* 2. Desktop Navigation Rail with Full-Height Liquid Glass Gliding Lens */}
            <nav
              ref={navRef}
              onMouseLeave={handleNavMouseLeave}
              onBlur={(e) => {
                if (!navRef.current?.contains(e.relatedTarget as Node | null)) {
                  setHoverPill((prev) => ({ ...prev, visible: false }));
                }
              }}
              className="relative hidden lg:flex items-center h-full gap-[1px] xl:gap-[2px] 2xl:gap-[4px] flex-1 min-w-0"
              aria-label="Main navigation"
            >
              {/* Gliding Full-Height Liquid Glass Lens Pill (pixel-locked to nav item bounds) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-[9px] left-0 h-[34px] rounded-full transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                style={{
                  transform: `translate3d(${hoverPill.left}px, 0, 0)`,
                  width: `${hoverPill.width}px`,
                  opacity: hoverPill.visible ? 1 : 0,
                  background: "var(--nav-lens-bg)",
                  boxShadow: "var(--nav-hover-pill-shadow)",
                }}
              />

              {/* Subtle Platinum-Iris Active Gleam tucked cleanly along bottom of active pill */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-[5px] left-0 h-[1.5px] rounded-full transition-[transform,width,opacity] duration-320 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                style={{
                  transform: `translate3d(${activeRail.left}px, 0, 0)`,
                  width: `${activeRail.width}px`,
                  opacity: activeRail.visible ? 0.75 : 0,
                  background:
                    "linear-gradient(90deg, transparent 0%, rgba(165, 180, 252, 0.9) 50%, transparent 100%)",
                  boxShadow: "var(--nav-active-glow)",
                }}
              />

              {NAV_GROUPS.map((group) => {
                const isActive = isGroupActive(group);
                const isOpen = activeDropdown === group.id;
                const isAI = group.id === "ai";

                if (group.href && !group.children) {
                  return (
                    <Link
                      key={group.id}
                      href={group.href}
                      ref={(el) => {
                        itemRefs.current[group.id] = el;
                      }}
                      onMouseEnter={() => {
                        clearCloseTimer();
                        setActiveDropdown(null);
                        moveHoverPillTo(group.id);
                      }}
                      onFocus={() => moveHoverPillTo(group.id)}
                      style={
                        isActive
                          ? {
                            background: "var(--nav-active-lens)",
                            boxShadow: "var(--nav-active-lens-shadow)",
                          }
                          : undefined
                      }
                      className={cn(
                        "group relative z-10 inline-flex items-center gap-[5px] h-[34px] px-[8px] xl:px-[10px] 2xl:px-[13px] rounded-full text-[12px] min-[1400px]:text-[13px] leading-none tracking-[-0.01em] whitespace-nowrap shrink-0",
                        "transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]",
                        isActive
                          ? "text-[var(--ws-text-primary)] font-medium"
                          : "text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] font-normal"
                      )}
                    >
                      {isAI && (
                        <AiAnalystIcon
                          size={13}
                          className={cn(
                            "transition-all duration-200 group-hover:scale-110",
                            isActive
                              ? "text-[var(--ws-accent-text)]"
                              : "text-[var(--ws-text-muted)] group-hover:text-[var(--ws-accent-text)]"
                          )}
                        />
                      )}
                      <span>{group.label}</span>
                    </Link>
                  );
                }

                return (
                  <div
                    key={group.id}
                    className="relative z-10 flex items-center h-full shrink-0"
                    onMouseEnter={() => {
                      clearCloseTimer();
                      setDropdownOpenedByKeyboard(false);
                      setActiveDropdown(group.id);
                      moveHoverPillTo(group.id);
                    }}
                    onMouseLeave={scheduleCloseDropdown}
                  >
                    <button
                      type="button"
                      ref={(el) => {
                        itemRefs.current[group.id] = el;
                      }}
                      onClick={() => {
                        clearCloseTimer();
                        setDropdownOpenedByKeyboard(false);
                        setActiveDropdown(isOpen ? null : group.id);
                      }}
                      onFocus={() => moveHoverPillTo(group.id)}
                      onKeyDown={(e) => {
                        if (
                          e.key === "ArrowDown" ||
                          e.key === "Enter" ||
                          e.key === " "
                        ) {
                          e.preventDefault();
                          clearCloseTimer();
                          setDropdownOpenedByKeyboard(true);
                          setActiveDropdown(group.id);
                        } else if (e.key === "Escape") {
                          closeDropdownImmediate();
                        }
                      }}
                      style={
                        isActive && !isOpen
                          ? {
                            background: "var(--nav-active-lens)",
                            boxShadow: "var(--nav-active-lens-shadow)",
                          }
                          : undefined
                      }
                      className={cn(
                        "inline-flex items-center gap-[4px] h-[34px] px-[8px] xl:px-[10px] 2xl:px-[13px] rounded-full text-[12px] min-[1400px]:text-[13px] leading-none tracking-[-0.01em] whitespace-nowrap cursor-pointer",
                        "transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]",
                        isActive || isOpen
                          ? "text-[var(--ws-text-primary)] font-medium"
                          : "text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] font-normal"
                      )}
                      aria-expanded={isOpen}
                      aria-haspopup="true"
                    >
                      <span>{group.label}</span>
                      <ChevronDownIcon
                        size={12}
                        className={cn(
                          "transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
                          isOpen
                            ? "rotate-180 text-[var(--ws-accent-text)] opacity-100"
                            : "opacity-60 text-[var(--ws-text-muted)]"
                        )}
                      />
                    </button>

                    {isOpen && (
                      <DropdownMenu
                        group={group}
                        pathname={pathname}
                        onClose={closeDropdownImmediate}
                        onOpenSearch={() => setCommandPaletteOpen(true)}
                        focusFirstOnMount={dropdownOpenedByKeyboard}
                      />
                    )}
                  </div>
                );
              })}
            </nav>

            {/* 3. Right Utility Cluster — Unified 34px Height & Zero Overlap across All Widths */}
            <div className="flex items-center gap-[5px] min-[1360px]:gap-[7px] ml-auto shrink-0">
              {/* Command Palette Trigger (⌘K) — crisp icon pill below 1360px, [🔍 ⌘K] at 1360px+, full [🔍 Search ⌘K] at 1480px+ */}
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                className={cn(
                  "group inline-flex items-center justify-center gap-[6px] min-[1480px]:gap-[8px] h-[34px] min-w-[34px] px-[9px] min-[1360px]:px-[10px] min-[1480px]:px-[13px] rounded-full text-xs cursor-pointer shrink-0",
                  "bg-[var(--nav-control-bg)] border border-[var(--nav-control-border)]",
                  "text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)]",
                  "hover:bg-[var(--nav-control-hover)] hover:border-[var(--nav-control-border-hover)]",
                  "transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
                )}
                aria-label="Open command palette (⌘K)"
                id="global-search-btn"
              >
                <SearchIcon
                  size={13}
                  className="text-[var(--ws-text-muted)] group-hover:text-[var(--ws-text-primary)] transition-colors"
                />
                <span className="hidden min-[1480px]:inline text-[12px] leading-none text-[var(--ws-text-muted)] group-hover:text-[var(--ws-text-secondary)] transition-colors">
                  Search
                </span>
                <kbd className="hidden min-[1360px]:inline-flex items-center px-[5px] py-[2.5px] text-[9.5px] font-mono rounded-[6px] bg-[var(--nav-icon-well)] border border-[var(--nav-control-border)] text-[var(--ws-text-muted)] leading-none">
                  ⌘K
                </kbd>
              </button>

              {/* Public Data Freshness Indicator (Admin links to /monitoring; ordinary visitors link to /latest-bills) */}
              <Link
                href={isVerifiedAdmin ? "/monitoring" : "/latest-bills"}
                className={cn(
                  "hidden md:inline-flex items-center gap-[6px] h-[34px] px-[7px] min-[1400px]:px-[10px] rounded-full text-[10.5px] min-[1400px]:text-[11px] font-mono tabular-nums shrink-0",
                  "text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--nav-hover-pill)]",
                  "transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
                )}
                title={
                  isVerifiedAdmin
                    ? "Real-time legislative monitoring center"
                    : "Public legislative data freshness"
                }
              >
                <span className="relative flex h-[7px] w-[7px] shrink-0">
                  {pulseInfo.status === "healthy" && (
                    <span className="nav-radar-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  )}
                  {pulseInfo.status === "degraded" && (
                    <span className="nav-radar-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                  )}
                  <span
                    className={cn(
                      "relative inline-flex rounded-full h-[7px] w-[7px]",
                      pulseInfo.status === "healthy"
                        ? "bg-emerald-500"
                        : pulseInfo.status === "degraded"
                          ? "bg-amber-500"
                          : "bg-slate-400"
                    )}
                  />
                </span>
                <span className="tracking-tight font-medium whitespace-nowrap leading-none">
                  {pulseInfo.text}
                </span>
              </Link>

              {/* Subtle Optical Divider */}
              <span
                aria-hidden="true"
                className="hidden sm:block h-[18px] w-[1px] bg-[var(--nav-border)] shrink-0"
              />

              {/* Notifications Bell with Hover Micro-Swing */}
              <Link
                href="/notifications"
                className={cn(
                  "group relative inline-flex h-[34px] w-[34px] items-center justify-center rounded-full shrink-0",
                  "text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--nav-hover-pill)]",
                  "transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
                )}
                aria-label="Notifications"
              >
                <AlertsIcon size={15} className="nav-bell-icon" />
              </Link>

              {/* Animated Sliding Theme Switcher */}
              <ThemeSwitcher size="sm" className="hidden sm:inline-grid" />

              {/* Collaboration Capsule & Secondary Account Popover */}
              <div className="relative shrink-0" ref={profileRef}>
                <CollabToolbar
                  groups={[["chat"], "avatar", ["upload", "menu"]]}
                  userAvatar={authenticatedUser}
                  avatars={[authenticatedUser]}
                  actionProps={{
                    chat: {
                      onClick: () => router.push("/ai-analyst"),
                      isActive: pathname === "/ai-analyst",
                      ariaLabel: "Grounded AI Analyst (/ai-analyst)",
                      title: "Open Grounded AI Analyst Terminal (/ai-analyst)",
                    },
                    upload: {
                      onClick: () => setUploadModalOpen(true),
                      ariaLabel: "Import Holdings CSV/JSON",
                      title: "Import Portfolio Holdings (CSV/JSON)",
                    },
                    menu: {
                      onClick: () => setProfileOpen((prev) => !prev),
                      isActive: profileOpen,
                      ariaLabel: "Secondary Header Menu",
                      title: "Account & Secondary Workspace Actions",
                    },
                  }}
                  onAvatarClick={() => setProfileOpen((prev) => !prev)}
                />

                {profileOpen && (
                  <div
                    role="menu"
                    aria-label="User account and secondary workspace actions"
                    className="nav-glass-popover nav-popover-enter-right absolute right-0 mt-[10px] w-[260px] rounded-[16px] overflow-hidden z-50"
                  >
                    {/* Profile Header */}
                    <div className="flex items-center gap-[12px] px-[16px] py-[14px] border-b border-[var(--nav-border)]">
                      <div className="h-[36px] w-[36px] rounded-full border border-[var(--nav-control-border-hover)] bg-[var(--nav-control-hover)] flex items-center justify-center text-xs font-semibold text-[var(--ws-text-primary)] shrink-0">
                        {authenticatedUser.initials}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[var(--ws-text-primary)] text-[13px] truncate leading-tight">
                          {session?.display_name || session?.name || "Guest Visitor"}
                        </p>
                        <p className="text-[11px] text-[var(--ws-text-muted)] truncate mt-[2px]">
                          {session?.email || "Not signed in"}
                        </p>
                        <div className="mt-[6px] flex items-center gap-[6px]">
                          <span className="text-[9.5px] font-mono px-[6px] py-[2px] rounded-[5px] bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] border border-[var(--ws-accent-border)] uppercase font-semibold leading-none">
                            {session?.role || "GUEST"}
                          </span>
                          <span className="text-[10px] text-[var(--ws-text-faint)] font-mono truncate">
                            {session?.tenant_id || "public"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Secondary Navigation Actions */}
                    <div className="p-[6px] text-xs">
                      {PROFILE_MENU_ITEMS.map((item, idx) => {
                        const isActive = pathname === item.href;
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setProfileOpen(false)}
                            role="menuitem"
                            style={{ "--nav-item-idx": idx } as React.CSSProperties}
                            className={cn(
                              "nav-item-stagger flex items-center gap-[10px] px-[12px] py-[8px] rounded-[10px] transition-colors duration-150",
                              isActive
                                ? "bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] font-medium"
                                : "text-[var(--ws-text-secondary)] hover:bg-[var(--nav-hover-pill)] hover:text-[var(--ws-text-primary)]"
                            )}
                          >
                            <NavVectorIcon
                              iconKey={item.icon}
                              size={14}
                              className="opacity-75"
                            />
                            <span>{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>

                    {/* Admin-Only Operational Tools (Never shown while loading or to non-admin roles) */}
                    {isVerifiedAdmin && (
                      <div
                        data-testid="desktop-admin-nav-section"
                        className="border-t border-[var(--nav-border)] p-[6px] text-xs"
                      >
                        <div className="flex items-center justify-between px-[12px] pt-[4px] pb-[6px]">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.11em] text-[var(--ws-accent-text)]">
                            Administration
                          </span>
                          <span className="text-[9px] font-mono font-semibold uppercase px-[5px] py-[1.5px] rounded bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] border border-[var(--ws-accent-border)]">
                            {session?.role || "ADMIN"}
                          </span>
                        </div>
                        {ADMIN_OPERATIONAL_LINKS.map((item, idx) => {
                          const isActive = pathname === item.href;
                          return (
                            <Link
                              key={item.href}
                              href={item.href}
                              onClick={() => setProfileOpen(false)}
                              role="menuitem"
                              style={{ "--nav-item-idx": idx } as React.CSSProperties}
                              className={cn(
                                "nav-item-stagger flex items-center justify-between gap-[10px] px-[12px] py-[8px] rounded-[10px] transition-colors duration-150",
                                isActive
                                  ? "bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] font-medium"
                                  : "text-[var(--ws-text-secondary)] hover:bg-[var(--nav-hover-pill)] hover:text-[var(--ws-text-primary)]"
                              )}
                            >
                              <span className="flex items-center gap-[10px] truncate">
                                <NavVectorIcon
                                  iconKey={item.icon}
                                  size={14}
                                  className="opacity-80 text-[var(--ws-accent-text)]"
                                />
                                <span className="truncate">{item.label}</span>
                              </span>
                              <span className="text-[9px] font-mono font-semibold uppercase tracking-wider px-[5px] py-[1.5px] rounded bg-[var(--nav-icon-well)] border border-[var(--nav-control-border)] text-[var(--ws-text-muted)] shrink-0">
                                {item.badge}
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    )}

                    {/* Session Footer */}
                    <div className="border-t border-[var(--nav-border)] p-[6px] text-xs">
                      {session ? (
                        <button
                          type="button"
                          onClick={async () => {
                            setProfileOpen(false);
                            await authApi.logout();
                            router.push("/login");
                          }}
                          role="menuitem"
                          className="w-full flex items-center gap-[10px] px-[12px] py-[8px] rounded-[10px] text-rose-500 dark:text-rose-400 hover:bg-rose-500/10 transition-colors text-left font-medium cursor-pointer"
                        >
                          <svg
                            className="h-[14px] w-[14px]"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={1.85}
                            aria-hidden="true"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                            />
                          </svg>
                          <span>Sign Out</span>
                        </button>
                      ) : (
                        <Link
                          href="/login"
                          onClick={() => setProfileOpen(false)}
                          role="menuitem"
                          className="flex items-center gap-[10px] px-[12px] py-[8px] rounded-[10px] text-[var(--ws-accent-text)] hover:bg-[var(--ws-accent-soft)] transition-colors font-medium"
                        >
                          Sign In / Register
                        </Link>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Mobile Hamburger Trigger */}
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden inline-flex h-[34px] w-[34px] items-center justify-center rounded-full text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--nav-hover-pill)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)] cursor-pointer shrink-0"
                aria-label="Open navigation menu"
              >
                <svg
                  className="h-[16px] w-[16px]"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.9}
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 7h16M4 12h16M4 17h16"
                  />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Over Drawer */}
      <MobileDrawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        session={session}
        isVerifiedAdmin={isVerifiedAdmin}
      />

      {/* Command Palette (⌘K) Modal */}
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        isVerifiedAdmin={isVerifiedAdmin}
      />

      {/* Portfolio Holdings Upload Modal */}
      <ImportHoldingsModal
        isOpen={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        onImport={handleImportHoldings}
      />
    </>
  );
}

export default TopNavbar;
