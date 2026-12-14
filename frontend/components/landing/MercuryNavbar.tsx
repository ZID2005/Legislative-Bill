/**
 * components/landing/MercuryNavbar.tsx
 * ====================================
 * TASK 1.15L — NAVBAR STRUCTURE, ALIGNMENT & GENERATE BUTTON ANIMATION.
 * Refined Seance Landing Page Header with Spotlight Interaction & Mercury Cobalt CTA.
 *
 * Requirements & Invariants:
 * - Desktop Layout: [Seance Brand] [Platform] [Legislation] [Markets & Risk] [Corporate Intelligence] [Resources] [Search] [Institutional Analyst] [Explore Platform]
 * - Header Dimensions: Max-width 1280px, Height 76–84px, Wordmark 19px, Nav labels 14px, CTA 44px
 * - Zero label wrapping on desktop; consistent vertical flex centering and horizontal spacing
 * - Reference 1 Adaptation: Subtle mouse-following spotlight, spring-based indicator movement (stiffness: 200, damping: 20), smooth hover/focus transitions
 * - Reference 2 Adaptation: GeneratePlatformButton with Cobalt #5266eb, Ivory #ededf3, sparkle icon, staggered letter animation, route to /workspace
 * - Background: 100% transparent over hero initially; transitions into frosted Onyx #171721/85 with 12px blur & hairline border on scroll
 * - All 5 navigation hubs, 20 destinations, dropdowns, Command Palette (⌘K), Account action / Auth modal, and mobile drawer preserved
 * - Keyboard accessibility (Escape dismisses dropdowns, modals, and drawers)
 */

"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { BrandEmblem } from "@/components/brand/BrandEmblem";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { GeneratePlatformButton } from "@/components/landing/GeneratePlatformButton";
import { UserSession, authApi } from "@/lib/api/auth";
import {
  clearSession,
  isVerifiedAuthenticatedSession,
  onAuthSessionChange,
} from "@/lib/auth/session";

interface NavChild {
  label: string;
  href: string;
  description: string;
}

interface NavGroup {
  id: string;
  label: string;
  children: NavChild[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "platform",
    label: "Platform",
    children: [
      {
        label: "Legislative Workspace",
        href: "/workspace",
        description: "Personalized workspace for monitored bills and holdings",
      },
      {
        label: "System Observatory",
        href: "/overview",
        description: "Platform-wide statutory and market metrics overview",
      },
      {
        label: "Portfolio Exposure",
        href: "/portfolio",
        description: "Assess holdings against legislative and regulatory events",
      },
      {
        label: "Interactive Onboarding Tour",
        href: "/onboarding",
        description: "Guided introduction to Seance's analytical engine",
      },
    ],
  },
  {
    id: "legislation",
    label: "Legislation",
    children: [
      {
        label: "Bills Registry",
        href: "/bills",
        description: "Canonical registry of Central parliamentary enactments",
      },
      {
        label: "Legislative Explorer",
        href: "/explorer",
        description: "Multi-facet search across Central and State bills",
      },
      {
        label: "State Assemblies",
        href: "/states",
        description: "Sub-national gazette coverage: AP, KA, KL, TS",
      },
      {
        label: "Latest Enactments",
        href: "/latest-bills",
        description: "Recently introduced Central and State legislation",
      },
      {
        label: "Upcoming Calendar",
        href: "/upcoming-legislation",
        description: "Parliamentary agenda and standing committee schedules",
      },
      {
        label: "Bill Comparison",
        href: "/bills/compare",
        description: "Side-by-side statutory diff and provision changes",
      },
    ],
  },
  {
    id: "markets",
    label: "Markets & Risk",
    children: [
      {
        label: "Market Predictions",
        href: "/predictions",
        description: "Econometric event studies across 5 estimation windows",
      },
      {
        label: "Legislative Risk Matrix",
        href: "/risk",
        description: "Deterministic systemic risk classifications & ISIN risk",
      },
      {
        label: "Pre-Event Anticipation",
        href: "/anticipation",
        description: "Information diffusion curves and pre-event news tracking",
      },
    ],
  },
  {
    id: "corporate",
    label: "Corporate Intelligence",
    children: [
      {
        label: "Corporate Directory",
        href: "/companies",
        description: "Coverage of 70 monitored corporate enterprises",
      },
      {
        label: "Industries Taxonomy",
        href: "/industries",
        description: "Granular industry sectors and statutory exposure mapping",
      },
      {
        label: "Macro Economic Sectors",
        href: "/sectors",
        description: "Macro policy transmission channels and sector vulnerability",
      },
    ],
  },
  {
    id: "resources",
    label: "Resources",
    children: [
      {
        label: "Grounded AI Analyst",
        href: "/ai-analyst",
        description: "Evidence-backed statutory Q&A grounded in official records",
      },
      {
        label: "Platform Coverage",
        href: "/coverage",
        description: "Audited dataset baseline, statutory counts & SHA-256",
      },
      {
        label: "Latest Developments",
        href: "/latest-bills",
        description: "Recently introduced Central Parliament & State Assembly legislation",
      },
      {
        label: "Regulatory Reports",
        href: "/reports",
        description: "Institutional briefs and multi-stakeholder impact memos",
      },
    ],
  },
];

/**
 * Native Spring Physics Animator
 * Equivalent to Framer Motion spring with stiffness: 200, damping: 20
 */
function springAnimate({
  from,
  to,
  stiffness = 200,
  damping = 20,
  mass = 1,
  onUpdate,
  onComplete,
}: {
  from: number;
  to: number;
  stiffness?: number;
  damping?: number;
  mass?: number;
  onUpdate: (val: number) => void;
  onComplete?: () => void;
}): () => void {
  let current = from;
  let velocity = 0;
  let rafId: number;
  let lastTime = performance.now();

  function step(now: number) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    const displacement = current - to;
    const springForce = -stiffness * displacement;
    const dampingForce = -damping * velocity;
    const acceleration = (springForce + dampingForce) / mass;

    velocity += acceleration * dt;
    current += velocity * dt;

    onUpdate(current);

    if (Math.abs(displacement) < 0.2 && Math.abs(velocity) < 0.2) {
      onUpdate(to);
      onComplete?.();
      return;
    }

    rafId = requestAnimationFrame(step);
  }

  rafId = requestAnimationFrame(step);
  return () => cancelAnimationFrame(rafId);
}

const SECTION_WAYPOINTS = [
  { id: "how-it-works", label: "Methodology" },
  { id: "capabilities", label: "Capabilities" },
  { id: "stakeholders", label: "Perspectives" },
  { id: "research-principles", label: "Safeguards" },
] as const;

export function MercuryNavbar() {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [manualExpanded, setManualExpanded] = useState(false);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [session, setSession] = useState<UserSession | null>(null);

  // Spotlight Interaction State
  const [hoverX, setHoverX] = useState<number | null>(null);
  const spotlightX = useRef<number>(0);
  const ambienceX = useRef<number>(0);
  const springCancelRef = useRef<(() => void) | null>(null);
  const ambienceCancelRef = useRef<(() => void) | null>(null);
  const lastManualExpandScrollY = useRef<number>(0);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const isCollapsedRef = useRef<boolean>(false);
  const activeSectionRef = useRef<string | null>(null);

  const navRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const dropdownTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Zero-layout-read GPU scroll listener: updates progress bar directly via transform: scaleX,
  // and only flips React state when crossing collapse hysteresis thresholds.
  useEffect(() => {
    let rafId: number | null = null;
    let cachedMaxScroll = Math.max(
      1,
      document.documentElement.scrollHeight - window.innerHeight
    );

    const updateBounds = () => {
      cachedMaxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
    };

    const updateOnScroll = () => {
      rafId = null;
      const y = window.scrollY || 0;
      const progress = Math.min(1, Math.max(0, y / cachedMaxScroll));

      // Direct GPU transform update — zero React re-renders & zero layout reads!
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${progress})`;
      }

      // Hysteresis: collapse smoothly past 110px, re-expand cleanly near top (< 55px)
      const nextCollapsed = isCollapsedRef.current ? y >= 55 : y > 110;
      if (nextCollapsed !== isCollapsedRef.current) {
        isCollapsedRef.current = nextCollapsed;
        setIsCollapsed(nextCollapsed);
      }

      // Reset manual expansion if returning to top or scrolling significantly further
      if (y < 55) {
        setManualExpanded((prev) => (prev ? false : prev));
      } else if (Math.abs(y - lastManualExpandScrollY.current) > 220) {
        setManualExpanded((prev) => (prev ? false : prev));
      }
    };

    const handleScroll = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(updateOnScroll);
      }
    };

    updateOnScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", updateBounds, { passive: true });

    // Off-main-thread IntersectionObserver for active section waypoints (zero scroll reflow!)
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const id = entry.target.id;
              if (id && id !== activeSectionRef.current) {
                activeSectionRef.current = id;
                setActiveSection(id);
              }
            }
          }
        },
        { rootMargin: "-25% 0px -55% 0px", threshold: 0 }
      );
      SECTION_WAYPOINTS.forEach((wp) => {
        const el = document.getElementById(wp.id);
        if (el) observer?.observe(el);
      });
    }

    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", updateBounds);
      observer?.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  // Show compact collapsed pill when scrolled past hero unless user expanded full menu or opened a dropdown
  const showCompactPill = isCollapsed && !manualExpanded && activeDropdown === null;

  const handleToggleExpand = () => {
    setManualExpanded((prev) => {
      const next = !prev;
      if (next) {
        lastManualExpandScrollY.current = window.scrollY || 0;
      } else {
        setActiveDropdown(null);
      }
      return next;
    });
  };

  const handleScrollToTop = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (typeof window !== "undefined" && window.location.pathname === "/" && window.scrollY > 20) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  // Backend-verified session loader (never trusts localStorage auth_user)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    const syncSession = () => {
      try {
        window.localStorage.removeItem("auth_user");
        window.localStorage.removeItem("auth_token");
      } catch {
        // ignore storage errors
      }
      authApi
        .getMe()
        .then((user) => {
          if (!cancelled) {
            setSession(isVerifiedAuthenticatedSession(user) ? user : null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSession(null);
          }
        });
    };
    syncSession();
    const unsubscribe = onAuthSessionChange(syncSession);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // Close menus on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setActiveDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Spotlight Mouse Handlers
  const handleNavMouseMove = useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (!navRef.current) return;
    const rect = navRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    setHoverX(x);
    spotlightX.current = x;
    navRef.current.style.setProperty("--spotlight-x", `${x}px`);
  }, []);

  const handleNavMouseLeave = useCallback(() => {
    setHoverX(null);
    if (!navRef.current) return;

    let targetX = navRef.current.offsetWidth / 2;
    if (activeDropdown) {
      const activeEl = navRef.current.querySelector(
        `[data-nav-id="${activeDropdown}"]`
      ) as HTMLElement | null;
      if (activeEl) {
        const navRect = navRef.current.getBoundingClientRect();
        const elRect = activeEl.getBoundingClientRect();
        targetX = elRect.left - navRect.left + elRect.width / 2;
      }
    }

    springCancelRef.current?.();
    springCancelRef.current = springAnimate({
      from: spotlightX.current,
      to: targetX,
      stiffness: 200,
      damping: 20,
      onUpdate: (v) => {
        spotlightX.current = v;
        navRef.current?.style.setProperty("--spotlight-x", `${v}px`);
      },
    });
  }, [activeDropdown]);

  // Spring animation for ambience indicator on active dropdown change
  useEffect(() => {
    if (!navRef.current) return;

    const nav = navRef.current;
    if (activeDropdown) {
      const activeEl = nav.querySelector(
        `[data-nav-id="${activeDropdown}"]`
      ) as HTMLElement | null;

      if (activeEl) {
        const navRect = nav.getBoundingClientRect();
        const elRect = activeEl.getBoundingClientRect();
        const targetX = elRect.left - navRect.left + elRect.width / 2;

        ambienceCancelRef.current?.();
        ambienceCancelRef.current = springAnimate({
          from: ambienceX.current,
          to: targetX,
          stiffness: 200,
          damping: 20,
          onUpdate: (v) => {
            ambienceX.current = v;
            nav.style.setProperty("--ambience-x", `${v}px`);
          },
        });
      }
    }
  }, [activeDropdown]);

  const handleMouseEnterGroup = (id: string) => {
    if (dropdownTimeoutRef.current) {
      clearTimeout(dropdownTimeoutRef.current);
    }
    setActiveDropdown(id);
  };

  const handleMouseLeaveGroup = () => {
    dropdownTimeoutRef.current = setTimeout(() => {
      setActiveDropdown(null);
    }, 180);
  };

  // Keyboard shortcut listener on window (Escape to dismiss, Cmd+K / Ctrl+K for search)
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setActiveDropdown(null);
        setMobileMenuOpen(false);
        setAuthModalOpen(false);
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      setActiveDropdown(null);
      setMobileMenuOpen(false);
      setAuthModalOpen(false);
      setSearchOpen(false);
    }
  };

  const handleDemoLogin = async (role: "analyst" | "admin") => {
    try {
      const formData = new FormData();
      formData.append("username", role === "admin" ? "admin@example.com" : "analyst@example.com");
      formData.append("password", role === "admin" ? "admin123" : "analyst123");

      await authApi.login(formData);
      const verified = await authApi.getMe();
      setSession(isVerifiedAuthenticatedSession(verified) ? verified : null);
      setAuthModalOpen(false);
    } catch {
      // Never fabricate a client-side ADMIN/ANALYST session on backend auth failure
      clearSession();
      setSession(null);
    }
  };

  return (
    <>
      <header
        ref={headerRef}
        onKeyDown={handleKeyDown}
        className="fixed top-0 left-0 right-0 z-50 pt-[12px] sm:pt-[14px] px-[12px] sm:px-[16px] pointer-events-none"
      >
        {/* GPU-Composited Dual-Layer Morph Container (strictly transform + opacity, zero layout thrash) */}
        <div
          data-testid="liquid-glass-navbar"
          data-nav-mode={showCompactPill ? "collapsed" : "expanded"}
          className="relative w-full mx-auto h-[62px]"
        >
          {/* ============================================================== */}
          {/* LAYER A: FULL EXPANDED LIQUID GLASS CAPSULE                    */}
          {/* ============================================================== */}
          <div
            data-testid="liquid-glass-expanded"
            aria-hidden={showCompactPill}
            inert={showCompactPill ? true : undefined}
            className={`absolute inset-x-0 top-0 mx-auto w-full rounded-full flex items-center justify-between gap-[6px] min-[1360px]:gap-[10px] h-[60px] lg:h-[62px] px-[10px] sm:px-[14px] min-[1360px]:px-[18px] liquid-glass-nav nav-morph-layer ${
              manualExpanded ? "max-w-[1364px]" : "max-w-[1320px]"
            } ${
              showCompactPill ? "nav-morph-expanded--hidden" : "nav-morph-expanded--visible"
            }`}
          >
            {/* Specular Top-Edge Liquid Glass Reflection */}
            <div
              className="pointer-events-none absolute inset-x-[36px] top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent"
              aria-hidden="true"
            />

            {/* 1. Brand Mark & Name */}
            <Link
              href="/"
              onClick={handleScrollToTop}
              tabIndex={showCompactPill ? -1 : undefined}
              className="flex items-center gap-[7px] min-[1360px]:gap-[9px] flex-shrink-0 group focus:outline-none focus:ring-2 focus:ring-[#5266eb]/60 rounded-full pl-[2px] pr-[4px] py-[4px] transition-colors"
              aria-label="Seance · Home"
            >
              <span className="w-[30px] h-[30px] min-[1360px]:w-[32px] min-[1360px]:h-[32px] rounded-full bg-white/[0.07] border border-white/[0.15] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] flex items-center justify-center group-hover:bg-white/[0.14] transition-colors flex-shrink-0">
                <BrandEmblem
                  size={18}
                  variant="monochrome"
                  className="text-[#ededf3] group-hover:text-white transition-colors flex-shrink-0"
                />
              </span>
              <span className="text-[16.5px] min-[1360px]:text-[18.5px] font-[480] tracking-[-0.015em] text-[#ededf3] group-hover:text-white transition-colors whitespace-nowrap leading-none">
                Seance
              </span>
            </Link>

            {/* 2. Desktop Centered Navigation with Spotlight Interaction */}
            <nav
              ref={navRef}
              onMouseMove={handleNavMouseMove}
              onMouseLeave={handleNavMouseLeave}
              className="hidden lg:flex items-center gap-[1px] min-[1360px]:gap-[4px] relative px-[4px] min-[1360px]:px-[6px] py-[4px] rounded-full bg-white/[0.035] border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] spotlight-nav-container"
              aria-label="Main Navigation"
            >
              {/* Spotlight & Ambience Background Effect */}
              <div
                className="pointer-events-none absolute inset-0 rounded-full overflow-hidden z-[1] transition-opacity duration-300"
                style={{
                  opacity: hoverX !== null || activeDropdown !== null ? 1 : 0,
                  background: `radial-gradient(140px circle at var(--spotlight-x, 50%) 50%, var(--spotlight-color, rgba(255,255,255,0.12)) 0%, transparent 68%)`,
                }}
              />
              <div
                className="pointer-events-none absolute bottom-0 left-0 w-full h-[2px] z-[2] transition-opacity duration-300"
                style={{
                  opacity: activeDropdown !== null ? 1 : 0.45,
                  background: `radial-gradient(74px circle at var(--ambience-x, 50%) 0%, var(--ambience-color, rgba(114,132,255,0.9)) 0%, transparent 100%)`,
                }}
              />

              {/* Five Categorical Navigation Hubs */}
              {NAV_GROUPS.map((group, idx) => {
                const isOpen = activeDropdown === group.id;
                return (
                  <div
                    key={group.id}
                    data-nav-id={group.id}
                    data-index={idx}
                    className="relative z-[10]"
                    onMouseEnter={() => handleMouseEnterGroup(group.id)}
                    onMouseLeave={handleMouseLeaveGroup}
                  >
                    <button
                      type="button"
                      tabIndex={showCompactPill ? -1 : undefined}
                      onClick={() => setActiveDropdown(isOpen ? null : group.id)}
                      aria-expanded={isOpen}
                      className={`inline-flex items-center gap-[3px] min-[1360px]:gap-[4px] px-[8px] min-[1360px]:px-[12px] py-[7px] rounded-full text-[12.5px] min-[1360px]:text-[13.5px] font-medium leading-none transition-colors duration-200 whitespace-nowrap focus:outline-none focus:ring-1 focus:ring-white/30 ${
                        isOpen
                          ? "text-white bg-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]"
                          : "text-[#ededf3]/90 hover:text-white hover:bg-white/[0.08]"
                      }`}
                    >
                      <span>{group.label}</span>
                      <svg
                        className={`w-[12px] h-[12px] min-[1360px]:w-[13px] min-[1360px]:h-[13px] flex-shrink-0 opacity-65 transition-transform duration-200 ${
                          isOpen ? "rotate-180 opacity-100 text-[#8a9bff]" : ""
                        }`}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={1.75}
                          d="M19 9l-7 7-7-7"
                        />
                      </svg>
                    </button>

                    {/* Liquid Glass Dropdown Menu */}
                    {isOpen && (
                      <div
                        className="absolute top-full left-1/2 -translate-x-1/2 pt-[14px] w-[356px] z-50 dropdown-enter"
                        role="menu"
                        aria-label={`${group.label} submenu`}
                      >
                        <div className="liquid-glass-menu rounded-2xl p-[8px] overflow-hidden">
                          {group.children.map((item) => (
                            <Link
                              key={item.href}
                              href={item.href}
                              onClick={() => setActiveDropdown(null)}
                              role="menuitem"
                              className="flex items-start justify-between gap-[12px] px-[14px] py-[10px] rounded-xl hover:bg-white/[0.08] transition-colors duration-150 group/item focus:outline-none focus:bg-white/[0.09]"
                            >
                              <div className="min-w-0">
                                <div className="text-[14px] font-medium text-[#ededf3] group-hover/item:text-white whitespace-nowrap">
                                  {item.label}
                                </div>
                                <div className="text-[12px] text-[#c3c3cc]/85 mt-[2px] line-clamp-1 leading-snug">
                                  {item.description}
                                </div>
                              </div>
                              <span
                                className="text-[12px] text-[#70707d] group-hover/item:text-[#8a9bff] group-hover/item:translate-x-0.5 transition-transform mt-[2px] shrink-0"
                                aria-hidden="true"
                              >
                                →
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>

            {/* 3. Right Action Controls (Expanded Desktop) */}
            <div className="hidden lg:flex items-center gap-[6px] min-[1360px]:gap-[8px] flex-shrink-0">
              {/* Search Trigger Pill */}
              <button
                type="button"
                tabIndex={showCompactPill ? -1 : undefined}
                onClick={() => setSearchOpen(true)}
                aria-label="Search platform (Cmd+K)"
                className="inline-flex items-center gap-[5px] min-[1360px]:gap-[6px] h-[36px] px-[10px] min-[1360px]:px-[12px] rounded-full bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] hover:border-white/[0.20] text-[#c3c3cc] hover:text-white text-[12.5px] min-[1360px]:text-[13px] font-medium leading-none transition-colors whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] focus:outline-none focus:ring-1 focus:ring-white/30"
              >
                <svg
                  className="w-[14px] h-[14px] opacity-80 flex-shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.75}
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
                <span>Search</span>
                <kbd className="hidden min-[1360px]:inline-block px-[6px] py-[2px] text-[10px] font-mono font-medium text-[#c3c3cc]/85 bg-white/[0.07] rounded-[5px] border border-white/[0.12]">
                  ⌘K
                </kbd>
              </button>

              {/* Institutional Analyst / Log In Action Pill */}
              <Link
                href={session ? "/settings" : "/login"}
                tabIndex={showCompactPill ? -1 : undefined}
                aria-label={
                  session
                    ? (session.display_name || "Institutional Analyst")
                    : "Institutional Analyst Log In"
                }
                className="inline-flex items-center gap-[5px] min-[1360px]:gap-[6px] h-[36px] px-[9px] min-[1360px]:px-[12px] rounded-full bg-white/[0.05] hover:bg-white/[0.10] border border-white/[0.10] hover:border-white/[0.20] text-[#ededf3] hover:text-white text-[12.5px] min-[1360px]:text-[13px] font-medium leading-none transition-colors whitespace-nowrap shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] focus:outline-none focus:ring-1 focus:ring-white/30"
              >
                <span className="w-[19px] h-[19px] min-[1360px]:w-[20px] min-[1360px]:h-[20px] rounded-full bg-[#5266eb]/20 border border-[#5266eb]/40 flex items-center justify-center flex-shrink-0">
                  <svg
                    className="w-[11px] h-[11px] text-[#8a9bff]"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                    aria-hidden="true"
                  >
                    <path
                      fillRule="evenodd"
                      d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z"
                      clipRule="evenodd"
                    />
                  </svg>
                </span>
                <span>
                  {session
                    ? session.display_name || session.email?.split("@")[0] || "Institutional Analyst"
                    : "Institutional Analyst"}
                </span>
                <span className="sr-only">Log In</span>
              </Link>

              {/* Primary Animated CTA (Adapted GenerateButton) */}
              <GeneratePlatformButton className="flex-shrink-0" />

              {/* Subtle Collapse Button when manually expanded mid-page */}
              {manualExpanded && isCollapsed && (
                <button
                  type="button"
                  onClick={handleToggleExpand}
                  aria-label="Collapse navigation"
                  title="Collapse navigation"
                  className="w-[32px] h-[32px] rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.12] text-[#c3c3cc] hover:text-white flex items-center justify-center transition-colors flex-shrink-0"
                >
                  <svg className="w-[14px] h-[14px]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            {/* 4. Mobile Controls (Expanded) */}
            <div className="flex lg:hidden items-center gap-[8px]">
              <Link
                href="/workspace"
                tabIndex={showCompactPill ? -1 : undefined}
                className="seance-btn-primary bg-[#5266eb] h-[36px] px-[16px] text-[13px]"
              >
                Launch
              </Link>
              <button
                type="button"
                tabIndex={showCompactPill ? -1 : undefined}
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label={mobileMenuOpen ? "Close menu" : "Open navigation menu"}
                aria-expanded={mobileMenuOpen}
                className="w-[38px] h-[38px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[#ededf3] flex items-center justify-center transition-colors focus:outline-none"
              >
                {mobileMenuOpen ? (
                  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.75}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                ) : (
                  <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.75}
                      d="M4 6h16M4 12h16M4 18h16"
                    />
                  </svg>
                )}
              </button>
            </div>
          </div>

          {/* ============================================================== */}
          {/* LAYER B: COMPACT FLOATING LIQUID GLASS PILL (SCROLLED)         */}
          {/* ============================================================== */}
          <div
            data-testid="liquid-glass-compact"
            aria-hidden={!showCompactPill}
            inert={!showCompactPill ? true : undefined}
            className={`absolute inset-x-0 top-[4px] mx-auto w-full max-w-[356px] lg:max-w-[776px] h-[54px] px-[10px] lg:px-[12px] rounded-full flex items-center justify-between gap-[8px] liquid-glass-nav liquid-glass-nav--compact nav-morph-layer ${
              showCompactPill ? "nav-morph-compact--visible" : "nav-morph-compact--hidden"
            }`}
          >
            {/* Specular Top-Edge Liquid Glass Reflection */}
            <div
              className="pointer-events-none absolute inset-x-[32px] top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent"
              aria-hidden="true"
            />

            {/* Live GPU Scroll Progress Rim (scaleX updated directly via ref — zero React renders) */}
            <div
              className="pointer-events-none absolute inset-x-[28px] bottom-0 h-[1.5px] rounded-full overflow-hidden"
              aria-hidden="true"
            >
              <div
                ref={progressBarRef}
                className="h-full w-full origin-left bg-gradient-to-r from-[#5266eb] via-[#8b9cff] to-white/90 rounded-full"
                style={{ transform: "scaleX(0)" }}
              />
            </div>

            {/* Compact Brand Mark (click returns smoothly to top) */}
            <Link
              href="/"
              onClick={handleScrollToTop}
              tabIndex={!showCompactPill ? -1 : undefined}
              aria-label="Back to top"
              title="Back to top"
              className="w-[34px] h-[34px] rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.24)] flex items-center justify-center transition-colors flex-shrink-0 focus:outline-none focus:ring-2 focus:ring-[#5266eb]/60"
            >
              <BrandEmblem
                size={18}
                variant="monochrome"
                className="text-[#ededf3]"
              />
            </Link>

            {/* Desktop Live Section Waypoints */}
            <nav
              className="hidden lg:flex items-center gap-[3px] px-[5px] py-[4px] rounded-full bg-white/[0.04] border border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
              aria-label="Quick Section Navigation"
            >
              {SECTION_WAYPOINTS.map((wp) => {
                const isCurrent = activeSection === wp.id;
                return (
                  <a
                    key={wp.id}
                    href={`#${wp.id}`}
                    tabIndex={!showCompactPill ? -1 : undefined}
                    className={`inline-flex items-center gap-[6px] h-[30px] px-[12px] rounded-full text-[12.5px] font-medium whitespace-nowrap transition-colors duration-200 ${
                      isCurrent
                        ? "bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.24)]"
                        : "text-[#c3c3cc] hover:text-white hover:bg-white/[0.07]"
                    }`}
                  >
                    {isCurrent && (
                      <span
                        className="w-[5px] h-[5px] rounded-full bg-[#7c8dff] flex-shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>{wp.label}</span>
                  </a>
                );
              })}
            </nav>

            {/* Desktop Compact Actions */}
            <div className="hidden lg:flex items-center gap-[6px] flex-shrink-0">
              {/* Quick Search Icon */}
              <button
                type="button"
                tabIndex={!showCompactPill ? -1 : undefined}
                onClick={() => setSearchOpen(true)}
                aria-label="Quick search (Cmd+K)"
                title="Search platform (⌘K)"
                className="w-[34px] h-[34px] rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.12] hover:border-white/[0.24] text-[#c3c3cc] hover:text-white flex items-center justify-center transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] focus:outline-none focus:ring-1 focus:ring-white/30"
              >
                <svg className="w-[14px] h-[14px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </button>

              {/* Expand Full Navigation Toggle */}
              <button
                type="button"
                tabIndex={!showCompactPill ? -1 : undefined}
                onClick={handleToggleExpand}
                aria-label="Expand full navigation"
                title="Expand full navigation"
                className="w-[34px] h-[34px] rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.12] hover:border-white/[0.24] text-[#c3c3cc] hover:text-white flex items-center justify-center transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] focus:outline-none focus:ring-1 focus:ring-white/30"
              >
                <svg className="w-[15px] h-[15px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 8h16M4 16h16" />
                </svg>
              </button>

              {/* Lightweight GPU-Friendly Primary CTA */}
              <Link
                href="/workspace"
                tabIndex={!showCompactPill ? -1 : undefined}
                className="seance-btn-primary bg-[#5266eb] h-[36px] px-[16px] text-[13px] flex-shrink-0"
              >
                <svg className="w-[14px] h-[14px] flex-shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456Z" />
                </svg>
                <span>Explore Platform</span>
              </Link>
            </div>

            {/* Mobile Compact Controls */}
            <div className="flex lg:hidden items-center gap-[8px]">
              <button
                type="button"
                tabIndex={!showCompactPill ? -1 : undefined}
                onClick={() => setSearchOpen(true)}
                aria-label="Quick search"
                className="w-[34px] h-[34px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[#ededf3] flex items-center justify-center transition-colors focus:outline-none"
              >
                <svg className="w-[15px] h-[15px]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </button>
              <Link
                href="/workspace"
                tabIndex={!showCompactPill ? -1 : undefined}
                className="seance-btn-primary bg-[#5266eb] h-[34px] px-[15px] text-[13px]"
              >
                Launch
              </Link>
              <button
                type="button"
                tabIndex={!showCompactPill ? -1 : undefined}
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label={mobileMenuOpen ? "Close mobile menu" : "Open mobile navigation menu"}
                aria-expanded={mobileMenuOpen}
                className="w-[36px] h-[36px] rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-[#ededf3] flex items-center justify-center transition-colors focus:outline-none"
              >
                <svg className="w-[18px] h-[18px]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        {/* 5. Mobile Liquid Glass Navigation Drawer */}
        {mobileMenuOpen && (
          <div
            className="pointer-events-auto lg:hidden fixed inset-x-[12px] top-[82px] bottom-[12px] rounded-3xl liquid-glass-menu overflow-y-auto px-[20px] py-[20px] space-y-[24px] animate-stage-enter z-50"
            role="dialog"
            aria-label="Mobile navigation"
          >
            {/* Quick Search */}
            <div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSearchOpen(true);
                }}
                className="w-full flex items-center gap-[12px] px-[16px] py-[12px] rounded-full bg-white/[0.06] hover:bg-white/[0.10] border border-white/[0.14] text-[#c3c3cc] text-[14px] transition-colors"
              >
                <svg className="w-[16px] h-[16px] opacity-75" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
                <span>Search legislation, companies...</span>
              </button>
            </div>

            {/* Nav Groups */}
            <div className="space-y-[20px]">
              {NAV_GROUPS.map((group) => (
                <div key={group.id} className="space-y-[8px]">
                  <div className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#8a9bff] px-[8px]">
                    {group.label}
                  </div>
                  <div className="grid grid-cols-1 gap-[4px]">
                    {group.children.map((item) => (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className="px-[14px] py-[10px] rounded-xl hover:bg-white/[0.08] text-[#ededf3] text-[14px] flex flex-col transition-colors"
                      >
                        <span className="font-medium">{item.label}</span>
                        <span className="text-[12px] text-[#c3c3cc]/80">{item.description}</span>
                      </Link>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Account & Primary Action */}
            <div className="pt-[16px] border-t border-white/[0.10] space-y-[12px] pb-[16px]">
              <Link
                href={session ? "/settings" : "/login"}
                onClick={() => setMobileMenuOpen(false)}
                className="seance-btn-glass w-full h-[44px] text-[14px]"
              >
                {session
                  ? `Signed in as ${session.display_name || session.email || "Analyst"}`
                  : "Institutional Analyst · Log In"}
              </Link>

              <GeneratePlatformButton
                href="/workspace"
                className="w-full justify-center"
                onClick={() => setMobileMenuOpen(false)}
              />
            </div>
          </div>
        )}
      </header>

      {/* Global Command Search Palette */}
      <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />

      {/* Institutional Analyst Authentication Modal */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-[#171721]/80 backdrop-blur-sm"
            onClick={() => setAuthModalOpen(false)}
            aria-hidden="true"
          />

          {/* Modal Card */}
          <div className="relative w-full max-w-md rounded-2xl bg-[#1e1e2a] border border-[#70707d]/25 shadow-2xl p-6 text-[#ededf3] z-10">
            <div className="flex items-center justify-between pb-4 border-b border-[#70707d]/20">
              <div className="flex items-center gap-2">
                <BrandEmblem size={22} variant="monochrome" className="text-[#5266eb]" />
                <h2 id="auth-modal-title" className="text-[17px] font-semibold text-white">
                  Institutional Analyst Access
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                aria-label="Close dialog"
                className="p-1 rounded-full text-[#c3c3cc] hover:text-white hover:bg-white/[0.08] transition-colors"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <p className="mt-3 text-[13px] text-[#c3c3cc] leading-relaxed">
              Access real-time parliamentary intelligence, econometric event studies, and statutory exposure analytics.
            </p>

            {/* Quick Demo Sign-In Actions */}
            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={() => handleDemoLogin("analyst")}
                className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#272735] hover:bg-[#343446] border border-[#70707d]/30 text-white text-[14px] font-medium transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Sign In as Institutional Analyst</span>
                </div>
                <span className="text-[11px] text-[#c3c3cc] group-hover:text-white transition-colors">
                  Demo
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleDemoLogin("admin")}
                className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#272735] hover:bg-[#343446] border border-[#70707d]/30 text-white text-[14px] font-medium transition-all group"
              >
                <div className="flex items-center gap-2.5">
                  <span className="w-2 h-2 rounded-full bg-[#5266eb]" />
                  <span>Sign In as Compliance Admin</span>
                </div>
                <span className="text-[11px] text-[#c3c3cc] group-hover:text-white transition-colors">
                  Demo
                </span>
              </button>
            </div>

            <div className="mt-5 pt-4 border-t border-[#70707d]/20 flex items-center justify-between text-[13px]">
              <Link
                href="/login"
                onClick={() => setAuthModalOpen(false)}
                className="text-[#5266eb] hover:text-[#7888f8] transition-colors"
              >
                Enterprise Credentials &rarr;
              </Link>
              <Link
                href="/signup"
                onClick={() => setAuthModalOpen(false)}
                className="text-[#c3c3cc] hover:text-white transition-colors"
              >
                Request Tenant Access
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Scoped CSS for Spotlight Navbar custom properties */}
      <style>{`
        .spotlight-nav-container {
          --spotlight-color: rgba(255, 255, 255, 0.08);
          --ambience-color: rgba(82, 102, 235, 0.85);
        }
      `}</style>
    </>
  );
}

export default MercuryNavbar;
