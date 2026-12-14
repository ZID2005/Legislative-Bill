/**
 * app/workspace/page.tsx
 * ======================
 * Task 1.17 — Legislative Workspace Experience Redesign.
 * Unified, Persona-Aware, Progressive Disclosure & Intelligent Workspace.
 *
 * Architecture:
 * - Section A: Clean Workspace Header + 4-Persona Selector + Single Cobalt Primary CTA + More Actions
 * - Section B: Personalized Overview (non-empty persona-ordered metrics or actionable empty state)
 * - Section C: Important Developments (Primary above-the-fold focus with plain-language relevance)
 * - Section D: My Watchlist (Unified Bills / Companies / Industries / States with View, Remove, Add)
 * - Section E: Recent Activity & Alerts (Compact 5-filter timeline with alert acknowledgement)
 * - Section F: Risk & Anticipation Intelligence (Compact overview + Advanced Analytics Drawer + Firewalls)
 * - Section G: Ask Seance (Compact contextual grounded AI assistant synced to persona)
 * - Contextual Slide-Over Drawers: Bill Details, Advanced Analytics, Watchlist Manager, Notifications, Guide
 *
 * Mandatory Safeguards Preserved:
 * - Persona selection alters presentation & prioritization ONLY (never permissions, eligibility, or outputs).
 * - Zero State bill stock predictions (Central/State statutory firewall enforced everywhere).
 * - Intelligence-only companies isolated from quantitative stock predictions.
 * - Strict epistemic separation: [FACT], [OBSERVED], [DERIVED], [PREDICTION].
 * - Non-advisory decision intelligence positioning.
 */

"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { workspaceApi } from "@/lib/api/workspace";
import { billsApi } from "@/lib/api/bills";
import { companiesApi } from "@/lib/api/companies";
import { watchlistsApi } from "@/lib/api/watchlists";
import { alertsApi } from "@/lib/api/alerts";
import type {
  BillSummaryItem,
  PersonalizedChangeFeedItem,
  PersonalizedDashboardResponse,
  WatchlistResponse,
  WorkspaceActivityItem,
  WorkspaceAnalyticsItem,
  WorkspaceGroupedActivityResponse,
  WorkspaceSummaryResponse,
} from "@/types/api";
import {
  CanonicalPersona,
  DEFAULT_HANDOFF_DATA,
  OnboardingHandoffData,
  getOnboardingHandoff,
} from "@/lib/onboarding/handoff";
import {
  getStoredWorkspacePersona,
  setStoredWorkspacePersona,
} from "@/lib/workspace/personaConfig";
import { WorkspaceHeader } from "@/components/workspace/WorkspaceHeader";
import {
  PersonalizedOverview,
  type WatchlistTabKey,
} from "@/components/workspace/PersonalizedOverview";
import { ImportantDevelopments } from "@/components/workspace/ImportantDevelopments";
import { UnifiedWatchlist } from "@/components/workspace/UnifiedWatchlist";
import { ActivityAndAlerts } from "@/components/workspace/ActivityAndAlerts";
import {
  RiskAnticipationOverview,
  type CompanyAnalyticsEnrichment,
} from "@/components/workspace/RiskAnticipationOverview";
import { AIWorkspaceAssistant } from "@/components/workspace/AIWorkspaceAssistant";
import {
  AdvancedAnalyticsDrawer,
  BillDetailDrawer,
  GuidanceDrawer,
  NotificationsDrawer,
  WatchlistManagerDrawer,
} from "@/components/workspace/WorkspaceDrawers";
import { ScrollRevealSection } from "@/components/workspace/ScrollRevealSection";
import { CommandPalette } from "@/components/ui/CommandPalette";
import { ErrorState } from "@/components/ui/Skeleton";

export function WorkspacePage() {
  // Core workspace datasets
  const [summary, setSummary] = useState<WorkspaceSummaryResponse | null>(null);
  const [activity, setActivity] = useState<WorkspaceActivityItem[]>([]);
  const [grouped, setGrouped] = useState<WorkspaceGroupedActivityResponse | null>(null);
  const [analytics, setAnalytics] = useState<WorkspaceAnalyticsItem[]>([]);
  const [analyticsEnrichment, setAnalyticsEnrichment] = useState<
    Record<string, CompanyAnalyticsEnrichment>
  >({});
  const [decisionIntel, setDecisionIntel] = useState<PersonalizedDashboardResponse | null>(null);
  const [changeFeed, setChangeFeed] = useState<PersonalizedChangeFeedItem[]>([]);
  const [catalogBills, setCatalogBills] = useState<BillSummaryItem[]>([]);
  const [watchlists, setWatchlists] = useState<WatchlistResponse[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Persona & onboarding handoff state
  const [handoff, setHandoff] = useState<OnboardingHandoffData>(DEFAULT_HANDOFF_DATA);
  const [activePersona, setActivePersona] = useState<CanonicalPersona>("INVESTOR");

  // Watchlist tab selection
  const [watchlistTab, setWatchlistTab] = useState<WatchlistTabKey>("bills");

  // Contextual drawers & command palette
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [selectedBillDrawer, setSelectedBillDrawer] = useState<{
    billId: string;
    title?: string;
  } | null>(null);
  const [selectedAnalyticsItem, setSelectedAnalyticsItem] =
    useState<WorkspaceAnalyticsItem | null>(null);
  const [watchlistDrawerOpen, setWatchlistDrawerOpen] = useState(false);
  const [notificationsDrawerOpen, setNotificationsDrawerOpen] = useState(false);
  const [guidanceDrawer, setGuidanceDrawer] = useState<{
    open: boolean;
    tab: "guide" | "persona";
  }>({ open: false, tab: "guide" });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sumRes, actRes, grpRes, anaRes] = await Promise.all([
        workspaceApi.getSummary(),
        workspaceApi.getActivity({ limit: 25 }),
        workspaceApi.getWatchlistActivity(),
        workspaceApi.getAnalyticsSnapshot(),
      ]);

      const analyticsItems: WorkspaceAnalyticsItem[] = anaRes?.items || [];
      setSummary(sumRes);
      setActivity(actRes?.items || []);
      setGrouped(grpRes);
      setAnalytics(analyticsItems);

      // Non-blocking factual enrichment ONLY for eligible Central quantitative companies
      // (strictly skips State bills and Intelligence-only entities)
      const eligibleCompanies = analyticsItems.filter(
        (it) =>
          it.entity_type === "COMPANY" &&
          !it.is_state_firewall_active &&
          !it.is_intelligence_firewall_active
      );
      if (
        eligibleCompanies.length > 0 &&
        typeof companiesApi?.getCompanyAnticipation === "function" &&
        typeof companiesApi?.getCompanyPredictions === "function"
      ) {
        const uniqueCompanies = Array.from(
          new Map(eligibleCompanies.map((c) => [c.entity_id, c])).values()
        ).slice(0, 4);

        Promise.all(
          uniqueCompanies.map(async (comp) => {
            const [antRes, predRes] = await Promise.all([
              companiesApi.getCompanyAnticipation(comp.entity_id).catch(() => null),
              companiesApi.getCompanyPredictions(comp.entity_id).catch(() => null),
            ]);

            const targetBillId = comp.prediction_record?.bill_id;
            const targetPredId = comp.prediction_record?.prediction_id;

            const scores: any[] = antRes?.scores || [];
            const matchedAnt =
              (targetBillId
                ? scores.find((s) => s.bill_id === targetBillId)
                : null) ||
              scores[0] ||
              null;

            const win30 = matchedAnt?.window_stats?.["[-30,-1]"];
            const rawCarSeries = Array.isArray(win30?.daily_car)
              ? win30.daily_car.filter((n: unknown) => typeof n === "number" && Number.isFinite(n))
              : undefined;

            const preds: any[] = predRes?.predictions || predRes?.items || [];
            const matchedPred =
              (targetPredId
                ? preds.find((p) => p.prediction_id === targetPredId)
                : null) ||
              (targetBillId
                ? preds.find((p) => p.bill_id === targetBillId)
                : null) ||
              preds[0] ||
              null;

            const rawModelConf =
              typeof matchedPred?.model_confidence === "number"
                ? matchedPred.model_confidence
                : typeof matchedPred?.confidence_score === "number"
                ? matchedPred.confidence_score
                : null;

            const entry: CompanyAnalyticsEnrichment = {
              matchedEventWindow: matchedPred?.event_window ?? null,
              modelConfidence: rawModelConf,
              anticipationTier: matchedAnt?.classification ?? null,
              anticipationScore:
                typeof matchedAnt?.anticipation_score === "number"
                  ? matchedAnt.anticipation_score
                  : null,
              preEventCarSeries: rawCarSeries && rawCarSeries.length >= 4 ? rawCarSeries : undefined,
              preEventCarEnd:
                typeof win30?.cumulative_abnormal_return === "number"
                  ? win30.cumulative_abnormal_return
                  : null,
              preEventVolatility:
                typeof win30?.volatility === "number" ? win30.volatility : null,
            };

            return [comp.entity_id, entry] as const;
          })
        )
          .then((pairs) => {
            const nextMap: Record<string, CompanyAnalyticsEnrichment> = {};
            for (const [id, data] of pairs) {
              nextMap[id] = data;
            }
            setAnalyticsEnrichment(nextMap);
          })
          .catch(() => {});
      }

      // Non-blocking supplementary datasets (gracefully tolerate missing mocks or cold latency)
      if (typeof billsApi?.listBills === "function") {
        Promise.all([
          billsApi.listBills({ jurisdiction: "central", limit: 8 }).catch(() => ({ items: [] })),
          billsApi.listBills({ jurisdiction: "state", limit: 6 }).catch(() => ({ items: [] })),
        ])
          .then(([centralRes, stateRes]) => {
            const merged = [...(centralRes?.items || []), ...(stateRes?.items || [])];
            if (merged.length > 0) setCatalogBills(merged);
          })
          .catch(() => {});
      }

      if (typeof watchlistsApi?.listWatchlists === "function") {
        watchlistsApi
          .listWatchlists()
          .then((res) => {
            if (Array.isArray(res)) setWatchlists(res);
          })
          .catch(() => {});
      }

      if (typeof (workspaceApi as any).getDecisionIntelligence === "function") {
        (workspaceApi as any)
          .getDecisionIntelligence()
          .then((res: PersonalizedDashboardResponse) => {
            if (res) setDecisionIntel(res);
          })
          .catch(() => {});
      }

      if (typeof (workspaceApi as any).getChangeFeed === "function") {
        (workspaceApi as any)
          .getChangeFeed(20)
          .then((res: PersonalizedChangeFeedItem[]) => {
            if (Array.isArray(res)) setChangeFeed(res);
          })
          .catch(() => {});
      }
    } catch (err: unknown) {
      console.error("Failed to load workspace data:", err);
      setError("Unable to load your workspace right now. Please verify the backend service and retry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const handoffData = getOnboardingHandoff();
    setHandoff(handoffData);

    // Resolve initial persona: saved workspace override > completed onboarding persona > Investor default
    const storedPersona = getStoredWorkspacePersona();
    if (storedPersona) {
      setActivePersona(storedPersona);
    } else if (handoffData.completed) {
      setActivePersona(handoffData.canonicalPersona);
    } else {
      setActivePersona("INVESTOR");
    }

    loadData();
  }, [loadData]);

  const handleSelectPersona = (nextPersona: CanonicalPersona) => {
    setActivePersona(nextPersona);
    setStoredWorkspacePersona(nextPersona);
    // Presentation preference only — does not mutate watchlists, org profile, or permissions
  };

  const handleSelectWatchlistTab = (tab: WatchlistTabKey) => {
    setWatchlistTab(tab);
    if (typeof document !== "undefined") {
      const el = document.getElementById("workspace-watchlist");
      el?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    }
  };

  const handleRemoveWatchlistItem = async (
    watchlistId: string,
    _entityId: string,
    itemId?: string
  ) => {
    if (!itemId) return;
    await watchlistsApi.removeItem(watchlistId, itemId);
    await loadData();
  };

  const handleAcknowledgeAlert = async (alertEventId: string) => {
    if (typeof alertsApi?.markAsRead === "function") {
      await alertsApi.markAsRead(alertEventId);
      setSummary((prev) =>
        prev
          ? {
              ...prev,
              active_alerts: Math.max(0, (prev.active_alerts || 0) - 1),
            }
          : prev
      );
    }
  };

  return (
    <div
      data-testid="legislative-workspace-root"
      className="min-h-screen bg-[var(--ws-canvas)] text-[var(--ws-text-primary)] transition-colors duration-150"
    >
      <div className="w-full max-w-[1800px] mx-auto px-[16px] sm:px-[24px] lg:px-[36px] xl:px-[44px] 2xl:px-[56px] py-6 sm:py-7 space-y-7">
        {/* SECTION A — FULL-WIDTH CLEAN WORKSPACE HEADER & PERSONA SELECTOR */}
        <WorkspaceHeader
          activePersona={activePersona}
          onSelectPersona={handleSelectPersona}
          handoff={handoff}
          unreadNotificationsCount={summary?.unread_notifications ?? 0}
          onOpenSearch={() => setCommandPaletteOpen(true)}
          onOpenNotifications={() => setNotificationsDrawerOpen(true)}
          onOpenGuidance={() => setGuidanceDrawer({ open: true, tab: "guide" })}
          onOpenPersonaOrientation={() => setGuidanceDrawer({ open: true, tab: "persona" })}
          onRefresh={loadData}
          loading={loading}
        />

        {error && <ErrorState error={error} onRetry={loadData} />}

        {/* SECTION B — FULL-WIDTH PERSONALIZED OVERVIEW */}
        <PersonalizedOverview
          persona={activePersona}
          summary={summary}
          grouped={grouped}
          loading={loading}
          onSelectWatchlistTab={handleSelectWatchlistTab}
          onOpenWatchlistDrawer={() => setWatchlistDrawerOpen(true)}
          onOpenGuidance={() => setGuidanceDrawer({ open: true, tab: "guide" })}
          onOpenNotifications={() => setNotificationsDrawerOpen(true)}
        />

        {/* UPPER BALANCED 12-COLUMN BAND: Important Developments (8/12) + Contextual Sidebar (4/12) */}
        <div
          data-testid="workspace-primary-band"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-7 items-start"
        >
          {/* Main Column (66.7%): Important Developments */}
          <div className="lg:col-span-8 min-w-0">
            <ScrollRevealSection immediate data-testid="reveal-developments">
              <ImportantDevelopments
                persona={activePersona}
                decisionIntel={decisionIntel}
                watchedBills={grouped?.bills || []}
                catalogBills={catalogBills}
                loading={loading}
                onUnderstandBill={(billId, title) =>
                  setSelectedBillDrawer({ billId, title })
                }
              />
            </ScrollRevealSection>
          </div>

          {/* Contextual Sidebar (33.3%): Ask Seance + Recent Activity & Alerts (balanced height, zero void) */}
          <aside
            data-testid="workspace-contextual-sidebar"
            className="lg:col-span-4 space-y-6 min-w-0 lg:sticky lg:top-[72px]"
          >
            <ScrollRevealSection immediate delayMs={90} data-testid="reveal-assistant">
              <AIWorkspaceAssistant workspacePersona={activePersona} />
            </ScrollRevealSection>

            <ScrollRevealSection ready={!loading} data-testid="reveal-activity">
              <ActivityAndAlerts
                activity={activity}
                changeFeed={changeFeed}
                loading={loading}
                onOpenBillDrawer={(billId, title) =>
                  setSelectedBillDrawer({ billId, title })
                }
                onAcknowledgeAlert={handleAcknowledgeAlert}
              />
            </ScrollRevealSection>
          </aside>
        </div>

        {/* FULL-WIDTH CONTINUATION 1 — SECTION D: MY WATCHLIST */}
        <ScrollRevealSection ready={!loading} data-testid="reveal-watchlist">
          <UnifiedWatchlist
            grouped={grouped}
            watchlists={watchlists}
            activeTab={watchlistTab}
            onTabChange={setWatchlistTab}
            loading={loading}
            onOpenBillDrawer={(billId, title) =>
              setSelectedBillDrawer({ billId, title })
            }
            onOpenAddDrawer={() => setWatchlistDrawerOpen(true)}
            onRemoveItem={handleRemoveWatchlistItem}
          />
        </ScrollRevealSection>

        {/* FULL-WIDTH CONTINUATION 2 — SECTION F: RISK & ANTICIPATION INTELLIGENCE */}
        <ScrollRevealSection ready={!loading} data-testid="reveal-risk">
          <RiskAnticipationOverview
            persona={activePersona}
            analytics={analytics}
            enrichmentByEntityId={analyticsEnrichment}
            loading={loading}
            onInspectItem={(item) => setSelectedAnalyticsItem(item)}
          />
        </ScrollRevealSection>

        {/* RESTRAINED FULL-WIDTH DESTINATION & GOVERNANCE FOOTER */}
        <ScrollRevealSection ready={!loading} data-testid="reveal-footer">
          <footer
            aria-label="Workspace destinations and governance"
            className="pt-5 border-t border-[var(--ws-border-subtle)] flex flex-col md:flex-row md:items-center justify-between gap-3 text-[13px] text-[var(--ws-text-muted)]"
          >
            <nav aria-label="Dedicated platform destinations" className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link href="/portfolio" className="hover:text-[var(--ws-text-primary)] transition-colors">
                Portfolio Exposure
              </Link>
              <Link href="/overview" className="hover:text-[var(--ws-text-primary)] transition-colors">
                Platform Overview
              </Link>
              <Link href="/bills/compare" className="hover:text-[var(--ws-text-primary)] transition-colors">
                Compare Bills
              </Link>
              <Link href="/latest-bills" className="hover:text-[var(--ws-text-primary)] transition-colors">
                Latest Developments
              </Link>
              <Link href="/coverage" className="hover:text-[var(--ws-text-primary)] transition-colors">
                Coverage Audit
              </Link>
            </nav>

            <p className="text-[12.5px] text-[var(--ws-text-muted)]">
              Seance Decision Intelligence · Non-advisory · Central/State statutory firewall enforced
            </p>
          </footer>
        </ScrollRevealSection>
      </div>

      {/* CONTEXTUAL OVERLAYS & SLIDE-OVER DRAWERS */}
      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />

      <BillDetailDrawer
        billId={selectedBillDrawer?.billId || null}
        fallbackTitle={selectedBillDrawer?.title}
        onClose={() => setSelectedBillDrawer(null)}
      />

      <AdvancedAnalyticsDrawer
        item={selectedAnalyticsItem}
        onClose={() => setSelectedAnalyticsItem(null)}
      />

      <WatchlistManagerDrawer
        open={watchlistDrawerOpen}
        onClose={() => setWatchlistDrawerOpen(false)}
        watchlists={watchlists}
        catalogBills={catalogBills}
        onUpdated={loadData}
      />

      <NotificationsDrawer
        open={notificationsDrawerOpen}
        onClose={() => setNotificationsDrawerOpen(false)}
        onUpdated={loadData}
      />

      <GuidanceDrawer
        open={guidanceDrawer.open}
        initialTab={guidanceDrawer.tab}
        handoff={{
          ...handoff,
          canonicalPersona: activePersona,
          persona: activePersona,
        }}
        onClose={() => setGuidanceDrawer((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}

export default WorkspacePage;
