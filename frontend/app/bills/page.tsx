/**
 * app/bills/page.tsx
 * ==================
 * Task 1.19 — Bills Directory route entry with Suspense boundary
 * for Next.js App Router URL query synchronization.
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import BillsContent from "./BillsContent";

export const metadata: Metadata = {
  title: "Bills Directory · Seance",
  description:
    "Explore Central Parliamentary legislation and State Assembly enactments through one searchable legislative index.",
};

function BillsRouteFallback() {
  return (
    <div
      style={{ backgroundColor: "var(--bd-canvas)" }}
      className="-mt-[68px] pt-[88px] pb-[64px] min-h-screen"
    >
      <div className="mx-auto w-full max-w-[1440px] px-[16px] sm:px-[24px] lg:px-[32px] space-y-[20px] animate-pulse">
        <div className="pb-[22px] border-b border-[var(--bd-border-subtle)] space-y-[10px]">
          <div className="h-[12px] w-[160px] rounded bg-[var(--bd-surface)]" />
          <div className="h-[34px] w-[260px] rounded bg-[var(--bd-surface)]" />
          <div className="h-[16px] w-[480px] max-w-full rounded bg-[var(--bd-surface)]" />
        </div>
        <div className="h-[44px] w-full rounded-[10px] bg-[var(--bd-surface)]" />
        <div className="h-[420px] w-full rounded-[12px] bg-[var(--bd-surface)]" />
      </div>
    </div>
  );
}

export default function BillsPage() {
  return (
    <Suspense fallback={<BillsRouteFallback />}>
      <BillsContent />
    </Suspense>
  );
}
