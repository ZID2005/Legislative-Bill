/**
 * lib/api/monitoring.ts
 * =====================
 * Legislative monitoring & Latest Bills Discovery Centre API client module.
 */

import apiClient from "@/lib/api/client";
import type { FreshnessResponse } from "@/types/api";
import type {
  LatestBillsQueryParams,
  LatestBillsResponse,
  LatestBillsSourceHealth,
  QuarantineListResponse,
  SyncLiveResponse,
} from "@/components/bills/latest/types";

function buildQuery(params?: Record<string, unknown>): string {
  if (!params) return "";
  const entries = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([k, v]) => [k, String(v)]);
  if (entries.length === 0) return "";
  return `?${new URLSearchParams(entries).toString()}`;
}

export const monitoringApi = {
  getOverview(): Promise<any> {
    return apiClient.get<any>("/api/v1/monitoring/overview");
  },

  getSources(params?: Record<string, any>): Promise<any> {
    return apiClient.get<any>(`/api/v1/monitoring/sources${buildQuery(params)}`);
  },

  getSource(sourceId: string): Promise<any> {
    return apiClient.get<any>(`/api/v1/monitoring/sources/${sourceId}`);
  },

  getRuns(params?: Record<string, any>): Promise<any> {
    return apiClient.get<any>(`/api/v1/monitoring/runs${buildQuery(params)}`);
  },

  getChanges(params?: Record<string, any>): Promise<any> {
    return apiClient.get<any>(`/api/v1/monitoring/changes${buildQuery(params)}`);
  },

  getChangeDetail(changeId: string): Promise<any> {
    return apiClient.get<any>(`/api/v1/monitoring/changes/${changeId}`);
  },

  getSchedulerStatus(): Promise<any> {
    return apiClient.get<any>("/api/v1/monitoring/scheduler");
  },

  getStatus(): Promise<any> {
    return apiClient.get<any>("/api/v1/monitoring/status");
  },

  triggerCheck(_sourceId?: string): Promise<any> {
    return apiClient.post<any>("/api/v1/monitoring/check");
  },

  getFreshness(): Promise<FreshnessResponse> {
    return apiClient.get<FreshnessResponse>("/api/v1/freshness");
  },

  // Task 1.19.1 — Latest Bills Legislative Discovery Centre APIs
  getLatestBills(params?: LatestBillsQueryParams): Promise<LatestBillsResponse> {
    const cleanParams: Record<string, unknown> = { ...(params || {}) };
    if (cleanParams.jurisdiction === "all") {
      delete cleanParams.jurisdiction;
    }
    return apiClient.get<LatestBillsResponse>(
      `/api/v1/monitoring/latest-bills${buildQuery(cleanParams)}`
    );
  },

  getSourceHealth(): Promise<LatestBillsSourceHealth> {
    return apiClient.get<LatestBillsSourceHealth>("/api/v1/monitoring/source-health");
  },

  getQuarantine(params?: { page?: number; limit?: number }): Promise<QuarantineListResponse> {
    return apiClient.get<QuarantineListResponse>(
      `/api/v1/monitoring/quarantine${buildQuery(params as Record<string, unknown>)}`
    );
  },

  getLiveKnowledge(params?: Record<string, unknown>): Promise<any> {
    return apiClient.get<any>(
      `/api/v1/monitoring/live-knowledge${buildQuery(params)}`
    );
  },

  getLiveKnowledgeStats(): Promise<any> {
    return apiClient.get<any>("/api/v1/monitoring/live-knowledge/stats");
  },

  syncLive(): Promise<SyncLiveResponse> {
    return apiClient.post<SyncLiveResponse>("/api/v1/monitoring/sync-live");
  },
};

export default monitoringApi;
