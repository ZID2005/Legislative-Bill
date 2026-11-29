/**
 * components/workspace/TermHelpPopover.tsx
 * ========================================
 * Contextual plain-language + technical help popover for Seance workspace terminology.
 * Supports keyboard navigation, Escape dismissal, click-outside closing, and accessible ARIA attributes.
 */

"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { GLOSSARY_TERMS, type GlossaryTerm } from "@/lib/workspace/personaConfig";
import { InfoIcon, CloseIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

export interface TermHelpPopoverProps {
  termKey: keyof typeof GLOSSARY_TERMS;
  label?: string;
  align?: "left" | "right";
  className?: string;
}

export function TermHelpPopover({
  termKey,
  label,
  align = "left",
  className,
}: TermHelpPopoverProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();
  const entry: GlossaryTerm | undefined = GLOSSARY_TERMS[termKey];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
  }, [open]);

  if (!entry) return null;

  return (
    <div ref={containerRef} className={cn("relative inline-flex items-center", className)}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-controls={popoverId}
        aria-label={`Explain ${entry.term}`}
        title={`Explain ${entry.term}`}
        className="inline-flex items-center gap-1 rounded-full p-0.5 text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-elevated)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
      >
        <InfoIcon size="xs" />
        {label && <span className="text-[12px] font-medium pr-1">{label}</span>}
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={`Definition of ${entry.term}`}
          className={cn(
            "absolute top-full mt-2 z-40 w-72 sm:w-80 rounded-xl border border-[var(--ws-border-strong)] bg-[var(--ws-surface)] p-[16px] shadow-xl ws-persona-swap text-left",
            align === "right" ? "right-0" : "left-0"
          )}
          style={{ boxShadow: "var(--ws-shadow-md)" }}
        >
          <div className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--ws-border-subtle)]">
            <span className="text-[13.5px] font-semibold text-[var(--ws-text-primary)]">
              {entry.term}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={`Close ${entry.term} explanation`}
              className="p-0.5 rounded text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)] hover:bg-[var(--ws-surface-elevated)] transition-colors"
            >
              <CloseIcon size="xs" />
            </button>
          </div>
          <p className="text-[13px] text-[var(--ws-text-secondary)] leading-relaxed mt-2.5">
            {entry.plainLanguage}
          </p>
          <div className="mt-3 pt-2.5 border-t border-[var(--ws-border-subtle)]">
            <span className="text-[11.5px] font-medium text-[var(--ws-text-muted)] block mb-1">
              Technical Definition
            </span>
            <p className="text-[12.5px] text-[var(--ws-text-muted)] leading-relaxed">
              {entry.technicalDefinition}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default TermHelpPopover;
