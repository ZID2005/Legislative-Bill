/**
 * app/live-discovery/page.tsx
 * ============================
 * Task 1.20B-D1-Phase-B — Admin-Only Live Intake Feed Route.
 *
 * Preserves the /live-discovery route and real backend-backed Live Intake Feed
 * functionality exclusively for backend-verified ADMIN and OWNER roles.
 * Unauthenticated visitors are redirected to /login?next=/live-discovery;
 * authenticated non-admin users receive an Access Denied screen with zero
 * operational API calls or sensitive DOM content.
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import LiveIntakeFeedContent from "./LiveIntakeFeedContent";

export const metadata: Metadata = {
  title: "Live Intake Feed · Administrator Operations · Seance",
  description:
    "Administrative operational feed for live legislative source discovery, ingestion verification, source health diagnostics, and quarantine management.",
};

function LiveIntakeSuspenseFallback() {
  return (
    <div
      data-testid="live-intake-auth-loading"
      role="status"
      aria-live="polite"
      className="min-h-[60vh] flex items-center justify-center p-8 text-xs font-mono text-[var(--text-muted)]"
    >
      <div className="flex items-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)] px-5 py-3.5 shadow-sm">
        <span
          aria-hidden="true"
          className="w-2 h-2 rounded-full bg-[var(--ws-accent,#5266eb)] animate-ping"
        />
        <span>Verifying administrative authorization…</span>
      </div>
    </div>
  );
}

export default function LiveDiscoveryPage() {
  return (
    <Suspense fallback={<LiveIntakeSuspenseFallback />}>
      <LiveIntakeFeedContent />
    </Suspense>
  );
}
