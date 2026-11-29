/**
 * components/ui/ContextDrawer.tsx
 * ================================
 * Slide-over Contextual Intelligence Drawer for Seance (Enhanced in Task 1.17-V).
 *
 * Implements accessible slide-over pane:
 * - Smooth enter slide-in & reverse close slide-out animation (instant under reduced-motion/JSDOM)
 * - Focus management: focuses close/panel on open and restores trigger focus on close
 * - Listens for Escape key dismissal
 * - Hairline Mercury institutional borders and backdrop fade
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CloseIcon } from "./Icons";

export interface ContextDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
  width?: string; // e.g. "max-w-md", "max-w-xl", "max-w-2xl"
  footer?: React.ReactNode;
}

function isInstantCloseEnvironment(): boolean {
  if (typeof window === "undefined") return true;
  if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) return true;
  if (typeof window.matchMedia === "function") {
    try {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    } catch {
      // ignore
    }
  }
  return false;
}

export function ContextDrawer({
  open,
  onClose,
  title,
  subtitle,
  badge,
  children,
  width = "max-w-xl",
  footer,
}: ContextDrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  // Coordinate smooth enter and reverse exit transitions
  useEffect(() => {
    if (open) {
      previousFocusRef.current =
        typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
      setMounted(true);
      setClosing(false);
      return;
    }

    if (!mounted) return;

    if (isInstantCloseEnvironment()) {
      setMounted(false);
      setClosing(false);
      previousFocusRef.current?.focus?.();
      return;
    }

    setClosing(true);
    const timer = setTimeout(() => {
      setMounted(false);
      setClosing(false);
      previousFocusRef.current?.focus?.();
    }, 220);

    return () => clearTimeout(timer);
  }, [open, mounted]);

  // Focus close button on mount for keyboard accessibility
  useEffect(() => {
    if (open && mounted && !closing) {
      const id = requestAnimationFrame(() => {
        closeBtnRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [open, mounted, closing]);

  // Escape dismissal
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-drawer-state={closing ? "closing" : "open"}
    >
      {/* Backdrop */}
      <div
        className={cn(
          "fixed inset-0 bg-[var(--overlay-backdrop)] backdrop-blur-xs",
          closing ? "ws-backdrop-exit" : "ws-backdrop-enter"
        )}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over panel */}
      <div className="fixed inset-y-0 right-0 flex max-w-full pl-6 sm:pl-10">
        <div
          ref={panelRef}
          className={cn(
            "w-screen bg-[var(--ws-surface,var(--bg-surface))] border-l border-[var(--ws-border,var(--border-default))] shadow-2xl flex flex-col",
            closing ? "ws-drawer-exit" : "ws-drawer-enter",
            width
          )}
        >
          {/* Header */}
          <div className="px-6 py-[16px] border-b border-[var(--ws-border,var(--border-default))] bg-[var(--ws-canvas,var(--bg-base))] flex items-start justify-between gap-[16px] flex-shrink-0">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="text-[16px] font-semibold text-[var(--ws-text-primary,var(--text-primary))] truncate leading-snug">
                  {title}
                </h2>
                {badge}
              </div>
              {subtitle && (
                <p className="text-[13px] text-[var(--ws-text-muted,var(--text-muted))] mt-0.5 line-clamp-1">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              className="text-[var(--ws-text-muted,var(--text-muted))] hover:text-[var(--ws-text-primary,var(--text-primary))] p-1.5 rounded-lg hover:bg-[var(--ws-surface-hover,var(--bg-card-hover))] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent,var(--focus-ring))]"
              aria-label="Close drawer"
            >
              <CloseIcon size={15} />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6 space-y-[16px]">
            {children}
          </div>

          {/* Optional Footer */}
          {footer && (
            <div className="px-6 py-3.5 border-t border-[var(--ws-border,var(--border-default))] bg-[var(--ws-canvas,var(--bg-base))] flex items-center justify-end gap-2 flex-shrink-0">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ContextDrawer;
