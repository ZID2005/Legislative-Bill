/**
 * components/workspace/AIWorkspaceAssistant.tsx
 * =============================================
 * Section G — Ask Seance (Compact, Persona-Aware Contextual AI Assistant).
 *
 * Redesign features:
 * - Compact card tailored for the workspace secondary column with clean expandable chat view.
 * - Dynamically displays 3–4 persona-relevant suggested questions synced with the active workspace persona.
 * - Uses existing grounded /api/v1/ai/ask endpoint (`context_type: "workspace"`, `context_id: "workspace_home"`).
 * - Preserves provenance citations behind progressive disclosure and mandatory non-advisory disclaimer.
 * - Zero simulated answers or fabricated predictions.
 */

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { aiApi } from "@/lib/api/ai";
import type { AIAskResponse, AIPersona } from "@/types/api";
import type { CanonicalPersona } from "@/lib/onboarding/handoff";
import { WORKSPACE_PERSONA_VIEWS } from "@/lib/workspace/personaConfig";
import {
  AiAnalystIcon,
  ChevronDownIcon,
  ShieldIcon,
  SpinnerIcon,
} from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

export interface AIWorkspaceAssistantProps {
  workspacePersona?: CanonicalPersona;
}

interface ChatExchange {
  id: string;
  question: string;
  response: AIAskResponse;
}

export function AIWorkspaceAssistant({
  workspacePersona = "INVESTOR",
}: AIWorkspaceAssistantProps) {
  const personaView = WORKSPACE_PERSONA_VIEWS[workspacePersona];
  const [question, setQuestion] = useState("");
  const [selectedPersona, setSelectedPersona] = useState<AIPersona>(personaView.aiPersona);
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<ChatExchange[]>([]);
  const [expandedChat, setExpandedChat] = useState(false);
  const [openSourcesId, setOpenSourcesId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Sync assistant persona smoothly whenever workspace persona changes
  useEffect(() => {
    setSelectedPersona(WORKSPACE_PERSONA_VIEWS[workspacePersona].aiPersona);
  }, [workspacePersona]);

  const handleAsk = async (queryText: string) => {
    const q = queryText.trim();
    if (!q || loading) return;

    setLoading(true);
    setError(null);
    setExpandedChat(true);
    try {
      const res = await aiApi.ask({
        question: q,
        context_type: "workspace",
        context_id: "workspace_home",
        persona: selectedPersona,
      });
      setHistory((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}_${prev.length}`,
          question: q,
          response: res,
        },
      ]);
      setQuestion("");
    } catch (err: unknown) {
      console.error("AI assistant query failed:", err);
      setError("Unable to reach the grounded assistant right now. Please try again shortly.");
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleAsk(question);
  };

  const latest = history[history.length - 1] || null;
  const visibleExchanges = expandedChat ? history : latest ? [latest] : [];

  return (
    <section
      data-testid="workspace-ai-assistant"
      aria-label="Ask Seance Workspace AI Assistant"
      className="rounded-2xl border border-[var(--ws-border)] bg-[var(--ws-surface)] p-5 space-y-4"
      style={{ boxShadow: "var(--ws-shadow-sm)" }}
    >
      {/* Compact Header */}
      <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-[var(--ws-border-subtle)]">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[var(--ws-accent-soft)] border border-[var(--ws-accent-border)] flex items-center justify-center text-[var(--ws-accent-text)] shrink-0 mt-0.5">
            <AiAnalystIcon size={17} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] font-medium text-[var(--ws-text-muted)]">
                Workspace AI Assistant
              </span>
              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-[var(--ws-accent-soft)] text-[var(--ws-accent-text)] border border-[var(--ws-accent-border)]">
                Grounded
              </span>
            </div>
            <h2 className="text-[18px] sm:text-[19px] font-semibold tracking-tight text-[var(--ws-text-primary)] leading-snug mt-0.5">
              Ask Seance
            </h2>
            <p className="text-[13px] text-[var(--ws-text-muted)] leading-relaxed">
              What would you like to understand?
            </p>
          </div>
        </div>

        <Link
          href="/ai-analyst"
          title="Open full AI Analyst workspace"
          className="text-[12.5px] font-medium text-[var(--ws-accent-text)] hover:underline shrink-0"
        >
          Full Analyst →
        </Link>
      </div>

      {/* Persona-Relevant Suggested Questions (3-4 concise prompts with staggered reveal) */}
      <div key={`prompts-${workspacePersona}`} className="ws-persona-swap space-y-2">
        <span className="text-[12.5px] font-medium text-[var(--ws-text-muted)] block">
          Suggested for {personaView.shortLabel}
        </span>
        <div className="flex flex-col gap-2">
          {personaView.aiPrompts.slice(0, 4).map((promptText, idx) => (
            <button
              key={`${workspacePersona}-${idx}`}
              type="button"
              disabled={loading}
              onClick={() => {
                setQuestion(promptText);
                handleAsk(promptText);
              }}
              style={{ ["--stagger-index" as string]: idx }}
              data-testid={`ai-prompt-chip-${idx}`}
              className="ws-reveal-item ws-tab-card-enter w-full text-left text-[13px] leading-[1.45] px-3.5 py-2.5 rounded-lg border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] hover:bg-[var(--ws-surface-hover)] hover:border-[var(--ws-accent-border)] text-[var(--ws-text-secondary)] hover:text-[var(--ws-text-primary)] transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
            >
              {promptText}
            </button>
          ))}
        </div>
      </div>

      {/* Query Input */}
      <form onSubmit={onSubmit} className="flex items-center gap-2">
        <label htmlFor="workspace-ai-input" className="sr-only">
          Ask Seance a question about your legislative workspace
        </label>
        <input
          id="workspace-ai-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={personaView.aiPlaceholder}
          className="flex-1 min-w-0 h-10 rounded-lg border border-[var(--ws-border)] bg-[var(--ws-canvas)] px-3.5 text-[13.5px] text-[var(--ws-text-primary)] placeholder-[var(--ws-text-faint)] focus:outline-none focus:ring-2 focus:ring-[var(--ws-accent)] focus:border-transparent transition-all"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          data-testid="ai-ask-submit-btn"
          className="inline-flex items-center justify-center h-10 px-4 rounded-lg bg-[var(--ws-accent)] hover:bg-[var(--ws-accent-hover)] disabled:opacity-45 disabled:cursor-not-allowed text-white text-[13px] font-semibold transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ws-accent)]"
        >
          {loading ? <SpinnerIcon size="xs" /> : "Ask"}
        </button>
      </form>

      {/* Error State */}
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-[13px] text-rose-600 dark:text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Loading Indicator */}
      {loading && (
        <div className="rounded-xl border border-[var(--ws-border-subtle)] bg-[var(--ws-canvas)] p-3.5 space-y-2 animate-pulse">
          <div className="h-3 w-3/4 rounded bg-[var(--ws-surface-elevated)]" />
          <div className="h-3 w-5/6 rounded bg-[var(--ws-surface-elevated)]" />
          <div className="h-3 w-2/3 rounded bg-[var(--ws-surface-elevated)]" />
        </div>
      )}

      {/* Expandable Grounded Chat History with smooth height & opacity reveal */}
      <div className="ws-expand-grid" data-open={visibleExchanges.length > 0}>
        <div className="ws-expand-inner">
          {visibleExchanges.length > 0 && (
            <div className="space-y-3 pt-1">
              {history.length > 1 && (
                <div className="flex items-center justify-between text-[12.5px] text-[var(--ws-text-muted)]">
                  <span>{history.length} grounded responses</span>
                  <button
                    type="button"
                    onClick={() => setExpandedChat((prev) => !prev)}
                    className="text-[var(--ws-accent-text)] hover:underline font-medium"
                  >
                    {expandedChat ? "Collapse thread" : "Expand thread"}
                  </button>
                </div>
              )}

              <div
                className={cn(
                  "space-y-3",
                  expandedChat && history.length > 1 && "max-h-[380px] overflow-y-auto pr-1"
                )}
              >
                {visibleExchanges.map((item) => {
                  const sources =
                    item.response.grounding_sources || item.response.provenance_sources || [];
                  const sourcesOpen = openSourcesId === item.id;

                  return (
                    <div
                      key={item.id}
                      data-testid="ai-response-card"
                      className="ws-persona-swap rounded-xl border border-[var(--ws-border)] bg-[var(--ws-canvas)] p-4 space-y-3"
                    >
                      <div className="text-[12.5px] font-medium text-[var(--ws-text-muted)] pb-2 border-b border-[var(--ws-border-subtle)]">
                        {item.question}
                      </div>

                      <div className="text-[14px] text-[var(--ws-text-primary)] leading-[1.6] whitespace-pre-wrap">
                        {item.response.content}
                      </div>

                      {/* Collapsible Provenance Sources */}
                      {sources.length > 0 && (
                        <div className="pt-2 border-t border-[var(--ws-border-subtle)]">
                          <button
                            type="button"
                            onClick={() => setOpenSourcesId(sourcesOpen ? null : item.id)}
                            aria-expanded={sourcesOpen}
                            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--ws-text-muted)] hover:text-[var(--ws-text-primary)] transition-colors"
                          >
                            <span>Grounding sources ({sources.length})</span>
                            <ChevronDownIcon
                              size="xs"
                              className={cn("transition-transform duration-150", sourcesOpen && "rotate-180")}
                            />
                          </button>
                          <div className="ws-expand-grid" data-open={sourcesOpen}>
                            <div className="ws-expand-inner">
                              <div className="flex flex-wrap gap-1.5 mt-2">
                                {sources.map((src, i) => (
                                  <span
                                    key={i}
                                    className="text-[11.5px] font-mono px-2 py-0.5 rounded bg-[var(--ws-surface)] border border-[var(--ws-border)] text-[var(--ws-text-secondary)]"
                                  >
                                    {src}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Non-advisory Institutional Disclaimer */}
                      <div className="flex items-start gap-1.5 text-[12px] text-[var(--ws-text-muted)] leading-relaxed">
                        <ShieldIcon size="xs" className="mt-0.5 shrink-0 text-amber-500" />
                        <span>
                          {item.response.disclaimer ||
                            "Grounded qualitative analysis for informational decision support only. Not investment or legal advice."}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default AIWorkspaceAssistant;
