/**
 * app/latest-bills/page.tsx
 * =========================
 * Task 1.20B-B — Latest Legislative Developments route entry wrapped in a
 * Suspense boundary for Next.js App Router query synchronization.
 */

import type { Metadata } from "next";
import { Suspense } from "react";
import LatestBillsContent from "./LatestBillsContent";

export const metadata: Metadata = {
  title: "Latest Legislative Developments · Seance",
  description:
    "Track India's latest legislative activity across Central Parliament and State Assemblies and understand what it means for businesses, markets and society.",
};

function LatestBillsFallback() {
  return (
    <div
      style={{ backgroundColor: "var(--lb-canvas)" }}
      className="lb-root -mt-[68px] pt-[92px] pb-[76px] min-h-screen"
    >
      <div className="mx-auto w-full max-w-[1360px] px-[16px] sm:px-[24px] lg:px-[36px] space-y-[22px]">
        <div className="pb-[22px] border-b border-[var(--lb-border-subtle)] space-y-[12px]">
          <div className="lb-skeleton-bar h-[12px] w-[170px] rounded" />
          <div className="lb-skeleton-bar h-[38px] w-[420px] max-w-full rounded" />
          <div className="lb-skeleton-bar h-[18px] w-[580px] max-w-full rounded" />
          <div className="pt-[16px] border-t border-[var(--lb-border-subtle)] grid grid-cols-2 lg:grid-cols-4 gap-[16px]">
            <div className="lb-skeleton-bar h-[42px] rounded" />
            <div className="lb-skeleton-bar h-[42px] rounded" />
            <div className="lb-skeleton-bar h-[42px] rounded" />
            <div className="lb-skeleton-bar h-[42px] rounded" />
          </div>
        </div>
        <div className="lb-skeleton-bar h-[44px] w-full rounded-[10px]" />
        <div className="lb-skeleton-bar h-[380px] w-full rounded-[12px]" />
      </div>
    </div>
  );
}

export default function LatestBillsPage() {
  return (
    <Suspense fallback={<LatestBillsFallback />}>
      <LatestBillsContent />
    </Suspense>
  );
}
