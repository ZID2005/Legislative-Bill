/**
 * components/landing/GeneratePlatformButton.tsx
 * =============================================
 * TASK 1.15L — Primary Animated CTA Reference Adaptation.
 * Adapted from GenerateButton reference for Mercury Design System.
 *
 * Invariants:
 * - Single permanent label: "Explore Platform" (never shows "Generating")
 * - Mercury Cobalt #5266eb primary background with Ivory #ededf3 text
 * - Target height: 44px compact pill
 * - Sparkle SVG icon with luminous hover drop-shadow
 * - Staggered letter-by-letter shimmer animation
 * - Routing destination: /workspace
 * - Respects prefers-reduced-motion
 */

"use client";

import React, { useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface GeneratePlatformButtonProps {
  href?: string;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
  id?: string;
}

const BUTTON_TEXT = "Explore Platform";

export function GeneratePlatformButton({
  href = "/workspace",
  className,
  onClick,
  id,
}: GeneratePlatformButtonProps) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <div className="relative inline-flex items-center group">
      <style>{`
        .gen-btn {
          --border-radius: 9999px;
          --transition: 0.3s cubic-bezier(0.16, 1, 0.3, 1);
          --button-color: #5266eb;
          --button-hover: #4355d6;
          --highlight-hue: 232deg;

          user-select: none;
          display: inline-flex;
          justify-content: center;
          align-items: center;
          height: 38px;
          padding: 0 1rem 0 0.85rem;
          font-family: inherit;
          font-size: 13px;
          font-weight: 500;
          letter-spacing: -0.01em;
          color: #ededf3;
          background-color: var(--button-color);
          background-image: linear-gradient(
            180deg,
            rgba(255, 255, 255, 0.15) 0%,
            rgba(0, 0, 0, 0.08) 100%
          );
          border: 1px solid rgba(255, 255, 255, 0.22);
          border-radius: var(--border-radius);
          cursor: pointer;
          white-space: nowrap;
          text-decoration: none;
          position: relative;
          box-shadow:
            0 1px 2px rgba(0, 0, 0, 0.2),
            0 4px 14px rgba(82, 102, 235, 0.28),
            inset 0 1px 1px rgba(255, 255, 255, 0.25);
          transition:
            box-shadow var(--transition),
            border-color var(--transition),
            background-color var(--transition),
            transform var(--transition);
        }

        .gen-btn::before {
          content: "";
          position: absolute;
          top: -2px;
          left: -2px;
          width: calc(100% + 4px);
          height: calc(100% + 4px);
          border-radius: calc(var(--border-radius) + 2px);
          pointer-events: none;
          background-image: linear-gradient(
            180deg,
            rgba(255, 255, 255, 0.25),
            rgba(82, 102, 235, 0.15)
          );
          z-index: -1;
          opacity: 0;
          transition: opacity var(--transition);
        }

        .gen-btn::after {
          content: "";
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          border-radius: inherit;
          pointer-events: none;
          background-image: linear-gradient(
            0deg,
            rgba(255, 255, 255, 0.3),
            rgba(163, 179, 255, 0.4),
            transparent 65%
          );
          opacity: 0;
          transition: opacity var(--transition);
        }

        .gen-btn:hover {
          background-color: var(--button-hover);
          border-color: rgba(255, 255, 255, 0.4);
          box-shadow:
            0 2px 6px rgba(0, 0, 0, 0.25),
            0 8px 24px rgba(82, 102, 235, 0.45),
            inset 0 1px 1.5px rgba(255, 255, 255, 0.4);
          transform: translateY(-0.5px);
        }

        .gen-btn:hover::before {
          opacity: 0.8;
        }

        .gen-btn:hover::after {
          opacity: 0.7;
        }

        .gen-btn:active {
          transform: translateY(0.5px) scale(0.985);
          background-color: #3b4cc0;
        }

        .gen-btn-svg {
          flex-shrink: 0;
          height: 18px;
          width: 18px;
          margin-right: 0.5rem;
          fill: #ededf3;
          animation: gen-sparkle-flicker 2.8s linear infinite;
          animation-delay: 0.3s;
          filter: drop-shadow(0 0 2px rgba(255, 255, 255, 0.6));
          transition: transform 0.3s ease, filter 0.3s ease, fill 0.3s ease;
        }

        @keyframes gen-sparkle-flicker {
          0%, 100% {
            opacity: 0.95;
            transform: scale(1);
          }
          50% {
            opacity: 0.45;
            transform: scale(0.92);
          }
        }

        .gen-btn:hover .gen-btn-svg {
          fill: #ffffff;
          filter: drop-shadow(0 0 4px rgba(255, 255, 255, 0.9))
            drop-shadow(0 0 10px rgba(163, 179, 255, 0.8));
          animation: none;
          transform: scale(1.08);
        }

        .gen-txt-wrapper {
          position: relative;
          display: inline-flex;
          align-items: center;
          white-space: nowrap;
          line-height: 1;
        }

        .gen-btn-letter {
          position: relative;
          display: inline-block;
          color: rgba(237, 237, 243, 0.9);
          animation: gen-letter-anim 2.6s ease-in-out infinite;
          transition:
            color 0.3s ease,
            text-shadow 0.3s ease;
        }

        @keyframes gen-letter-anim {
          0%, 100% {
            color: rgba(237, 237, 243, 0.9);
            text-shadow: none;
          }
          50% {
            color: #ffffff;
            text-shadow:
              0 0 4px rgba(255, 255, 255, 0.7),
              0 0 8px rgba(163, 179, 255, 0.4);
          }
        }

        .gen-btn:hover .gen-btn-letter {
          color: #ffffff;
          text-shadow: 0 0 6px rgba(255, 255, 255, 0.8);
        }

        @media (prefers-reduced-motion: reduce) {
          .gen-btn,
          .gen-btn *,
          .gen-btn::before,
          .gen-btn::after {
            animation: none !important;
            transition: none !important;
            transform: none !important;
          }
        }
      `}</style>

      <Link
        href={href}
        id={id}
        className={cn("gen-btn bg-[#5266eb] text-white", className)}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        onClick={onClick}
        aria-label="Explore Platform · Explore the Platform"
      >
        {/* Sparkle Icon */}
        <svg
          className="gen-btn-svg"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z"
          />
        </svg>

        {/* Text with letter-by-letter animation */}
        <span className="gen-txt-wrapper">
          {BUTTON_TEXT.split("").map((char, index) => (
            <span
              key={index}
              className="gen-btn-letter"
              style={{ animationDelay: `${index * 0.08}s` }}
            >
              {char === " " ? "\u00A0" : char}
            </span>
          ))}
        </span>
      </Link>
    </div>
  );
}

export default GeneratePlatformButton;
