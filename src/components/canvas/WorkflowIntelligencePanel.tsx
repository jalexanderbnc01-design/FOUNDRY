/**
 * FOUNDRY Phase 7 — Workflow Intelligence panel.
 *
 * Extends the existing Foundry inspector (RelationshipInspector) — no new
 * independent AI window. Provides the Section 2 analysis modes, Section 9
 * context controls, Section 4 results display (overview / recommendations /
 * task suggestions with evidence), and the "Ask about this workflow" input
 * routed through the EXISTING AI chat interface.
 *
 * All displayed results come from actual analysis runs. Relationship
 * suggestions are accepted into the EXISTING `proposed` relationship flow
 * (final approval still requires the user). Task suggestions remain
 * suggestions only — nothing is dispatched or executed.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  Sparkles,
  Loader2,
  X,
  RefreshCw,
  Ban,
  Send,
  Check,
  Eye,
  AlertTriangle,
  ListTodo,
  GitBranch,
  FileSearch,
} from "lucide-react";
import { BoardElement, CanvasRelationship } from "../../types";
import {
  foundryAnalysisBridge,
  ANALYSIS_MODE_LABELS,
  AnalysisMode,
  AnalysisOptions,
  FoundryAnalysisResult,
} from "../../services/ai/FoundryAnalysisBridge";
import { documentSyncService } from "../../services/slateLibrary/DocumentSyncService";
import { slateProviderLabel } from "../../services/slateLibrary/SlateLibraryService";

type ScopeMode = "selected_document" | "selected_documents" | "connected_workflow" | "active_board" | "kg_context";

const SCOPE_LABELS: Record<ScopeMode, string> = {
  selected_document: "Selected Document",
  selected_documents: "Selected Documents",
  connected_workflow: "Connected Workflow",
  active_board: "Active Board",
  kg_context: "Related Knowledge Graph Context",
};

const MODES: AnalysisMode[] = [
  "analyze_document",
  "analyze_selection",
  "analyze_workflow",
  "analyze_board",
  "identify_missing",
  "dependency_analysis",
  "task_extraction",
  "relationship_suggestions",
  "change_analysis",
  "workflow_review",
];

export const WorkflowIntelligencePanel: React.FC<{
  boardId: string;
  elements: BoardElement[];
  selectedIds: string[];
  relationships: CanvasRelationship[];
  onNotify?: (msg: string) => void;
}> = ({ boardId, elements, selectedIds, relationships, onNotify }) => {
  const [scope, setScope] = useState<ScopeMode>("selected_document");
  const [mode, setMode] = useState<AnalysisMode>("analyze_workflow");
  const [options, setOptions] = useState<AnalysisOptions>({
    includeContent: true,
    includeMetadata: true,
    includeRelationships: true,
    includeChecklist: true,
    includeChanges: false,
    maxTraversal: 2,
  });
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState<string>("");
  const [result, setResult] = useState<FoundryAnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outdated, setOutdated] = useState(false);
  const [rejectedSuggestions, setRejectedSuggestions] = useState<Set<string>>(new Set());
  const [showEvidence, setShowEvidence] = useState<Set<string>>(new Set());
  const [askInput, setAskInput] = useState("");
  const [askResponse, setAskResponse] = useState("");
  const [asking, setAsking] = useState(false);

  // Load the existing Ollama provider model list once.
  useEffect(() => {
    void foundryAnalysisBridge.listOllamaModels().then((list) => {
      setModels(list);
      if (list.length > 0) setModel((m) => m || list[0]);
    });
  }, []);

  // Mark results outdated when a referenced document's revision changes.
  useEffect(() => {
    if (!result) return;
    const unsub = documentSyncService.subscribeAll((state) => {
      const known = result.sourceRevisions[state.key];
      if (known && state.lastModified && state.lastModified !== known) setOutdated(true);
    });
    return unsub;
  }, [result]);

  const selectedElements = useMemo(
    () => elements.filter((el) => selectedIds.includes(el.id)),
    [elements, selectedIds]
  );
  const primaryEl = selectedElements[0] || null;

  const boardDocCards = useMemo(
    () => elements.filter((el) => el.type === "document-card" && el.slateDocument),
    [elements]
  );

  // Resolve the analysis scope into document references.
  const scopeRefs = useMemo(() => {
    const refs: Array<{ provider: string; documentId: string; title?: string; lastModified?: string }> = [];
    const push = (el: BoardElement) => {
      const ref = el.slateDocument;
      if (!ref) return;
      if (!refs.some((r) => r.provider === ref.provider && r.documentId === ref.documentId)) {
        refs.push({ provider: ref.provider, documentId: ref.documentId, title: el.title || ref.title, lastModified: ref.lastModified });
      }
    };
    if (scope === "selected_document" && primaryEl?.slateDocument) push(primaryEl);
    else if (scope === "selected_documents") selectedElements.forEach((el) => el.slateDocument && push(el));
    else if (scope === "active_board") boardDocCards.forEach(push);
    else if (scope === "connected_workflow" && primaryEl) {
      // Documents connected to the primary card through approved relationships.
      const seen = new Set<string>([primaryEl.id]);
      let frontier = [primaryEl.id];
      for (let depth = 0; depth < (options.maxTraversal || 2) && frontier.length; depth += 1) {
        const next: string[] = [];
        for (const rel of relationships) {
          if (rel.status !== "approved") continue;
          if (seen.has(rel.fromId) && !seen.has(rel.toId)) {
            seen.add(rel.toId);
            next.push(rel.toId);
          } else if (seen.has(rel.toId) && !seen.has(rel.fromId)) {
            seen.add(rel.fromId);
            next.push(rel.fromId);
          }
        }
        frontier = next;
        for (const id of next) {
          const el = elements.find((e) => e.id === id);
          if (el?.slateDocument) push(el);
        }
      }
    } else if (scope === "kg_context" && primaryEl?.slateDocument) {
      push(primaryEl);
      // Related documents from the Phase 6 knowledge index (may not be on board;
      // the analysis service fetches their content directly from the Slate host).
      void foundryAnalysisBridge; // (KG context is assembled server-side)
    }
    return refs;
  }, [scope, primaryEl, selectedElements, boardDocCards, relationships, elements, options.maxTraversal]);

  const elementMap = useMemo(
    () =>
      boardDocCards.map((el) => ({
        elementId: el.id,
        documentKey: `${el.slateDocument!.provider}:${el.slateDocument!.documentId}`,
        title: el.title || el.slateDocument!.title,
      })),
    [boardDocCards]
  );

  const relationshipPayload = useMemo(
    () =>
      relationships
        .filter((r) => r.status === "approved")
        .map((r) => ({ id: r.id, fromId: r.fromId, toId: r.toId, type: r.type, status: r.status, label: r.label })),
    [relationships]
  );

  const canAnalyze = scopeRefs.length > 0 && !loading;

  const runAnalysis = async () => {
    if (!canAnalyze) return;
    setLoading(true);
    setError(null);
    setOutdated(false);
    setRejectedSuggestions(new Set());
    try {
      const res = await foundryAnalysisBridge.runAnalysis({
        mode,
        boardId,
        documentRefs: scopeRefs,
        elementMap,
        relationships: relationshipPayload,
        options: { ...options, model: model || undefined },
      });
      setResult(res);
      onNotify?.(`Analysis complete (${res.model}, ${res.documentsAnalyzed.length} document(s)).`);
    } catch (err: any) {
      setError(err?.message || "Analysis failed.");
      if (err?.code === "CANCELLED") setError("Analysis cancelled.");
    } finally {
      setLoading(false);
    }
  };

  const cancelAnalysis = async () => {
    const cancelled = await foundryAnalysisBridge.cancelActiveAnalysis();
    setLoading(false);
    if (cancelled) {
      setError("Analysis cancelled.");
      onNotify?.("Analysis cancelled.");
    }
  };

  const acceptSuggestion = async (idx: number) => {
    if (!result) return;
    const suggestion = result.suggestedRelationships[idx];
    const key = `${suggestion.sourceDocument}->${suggestion.targetDocument}`;
    const res = await foundryAnalysisBridge.acceptRelationshipSuggestion({
      boardId,
      elements: boardDocCards,
      suggestion,
    });
    if (res.ok) {
      onNotify?.("Suggestion added to Proposed Connections — review and approve it there.");
      setRejectedSuggestions((prev) => new Set(prev).add(key));
    } else {
      onNotify?.(res.reason || "Could not accept suggestion.");
    }
  };

  const ask = async () => {
    if (!askInput.trim() || asking) return;
    setAsking(true);
    setAskResponse("");
    const contextSummary = result
      ? `Documents analyzed: ${result.documentsAnalyzed.map((d) => d.title).join(", ") || "none"}. Summary: ${result.summary}`
      : `Board "${boardId}" with ${boardDocCards.length} document card(s) and ${relationshipPayload.length} approved relationship(s).`;
    try {
      await foundryAnalysisBridge.askAboutScope({
        question: askInput,
        contextSummary,
        onStreamEvent: (ev) => {
          if (ev?.type === "chunk" && ev.content) setAskResponse((prev) => prev + ev.content);
          if (ev?.type === "error") setAskResponse((prev) => prev + `\n[error] ${ev.error || "stream error"}`);
        },
      });
    } catch (err: any) {
      setAskResponse((prev) => prev + `\n[error] ${err?.message || "Chat failed"}`);
    } finally {
      setAsking(false);
      setAskInput("");
    }
  };

  const toggleOption = (key: keyof AnalysisOptions, value: any) =>
    setOptions((prev) => ({ ...prev, [key]: value }));

  const activeSuggestions = result?.suggestedRelationships
    .map((s, i) => ({ s, i, key: `${s.sourceDocument}->${s.targetDocument}` }))
    .filter(({ key }) => !rejectedSuggestions.has(key)) || [];

  return (
    <div id="workflow-intelligence-panel" className="foundry-glass-raised p-3 rounded-lg border border-[var(--su-border)] space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)] flex items-center gap-1.5">
          <Sparkles size={11} className="text-[var(--su-warning)]" /> Workflow Intelligence
        </div>
        {loading && <RefreshCw size={11} className="animate-spin text-[var(--su-accent)]" />}
      </div>

      {/* Scope selector */}
      <select
        value={scope}
        onChange={(e) => setScope(e.target.value as ScopeMode)}
        className="foundry-glass-input w-full px-2 py-1 text-[11px]"
      >
        {(Object.keys(SCOPE_LABELS) as ScopeMode[]).map((s) => (
          <option key={s} value={s}>{SCOPE_LABELS[s]}</option>
        ))}
      </select>
      <div className="text-[10px] text-[var(--su-text-muted)] tabular-nums">
        Documents: {scopeRefs.length} · Relationships: {relationshipPayload.length}
      </div>

      {/* Analysis mode */}
      <select
        value={mode}
        onChange={(e) => setMode(e.target.value as AnalysisMode)}
        className="foundry-glass-input w-full px-2 py-1 text-[11px]"
      >
        {MODES.map((m) => (
          <option key={m} value={m}>{ANALYSIS_MODE_LABELS[m]}</option>
        ))}
      </select>

      {/* Context controls (Section 9) */}
      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] text-[var(--su-text-secondary)]">
        {(
          [
            ["includeContent", "Content"],
            ["includeMetadata", "Metadata"],
            ["includeRelationships", "Relationships"],
            ["includeChecklist", "Checklist"],
            ["includeChanges", "Recent changes"],
          ] as Array<[keyof AnalysisOptions, string]>
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(options[key])}
              onChange={(e) => toggleOption(key, e.target.checked)}
              className="accent-[var(--su-accent)]"
            />
            {label}
          </label>
        ))}
        <label className="flex items-center gap-1">
          Traversal
          <input
            type="number"
            min={1}
            max={3}
            value={options.maxTraversal || 2}
            onChange={(e) => toggleOption("maxTraversal", Math.max(1, Math.min(3, Number(e.target.value) || 2)))}
            className="foundry-glass-input w-10 px-1 py-0.5 text-[10px]"
          />
        </label>
        {models.length > 0 && (
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="foundry-glass-input px-1 py-0.5 text-[10px] col-span-2"
            title="Ollama provider model (existing provider settings)"
          >
            {models.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        )}
      </div>

      {/* Run / cancel */}
      <div className="flex gap-1.5">
        <button
          onClick={runAnalysis}
          disabled={!canAnalyze}
          className="flex-1 px-2 py-1.5 rounded-lg bg-[var(--su-warning-soft)] hover:opacity-90 border border-[var(--su-warning)]/35 text-[var(--su-warning)] text-[11px] font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors"
        >
          {loading ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
          {loading ? "Analyzing…" : ANALYSIS_MODE_LABELS[mode]}
        </button>
        {loading && (
          <button
            onClick={cancelAnalysis}
            className="su-btn px-2 py-1.5 text-[11px] flex items-center gap-1 cursor-pointer"
            title="Cancel active analysis"
          >
            <Ban size={12} /> Cancel
          </button>
        )}
      </div>
      {scopeRefs.length === 0 && (
        <div className="text-[10px] text-[var(--su-text-muted)]">No documents in the selected scope.</div>
      )}

      {error && <div className="text-[10px] text-[var(--su-error)] leading-snug">{error}</div>}
      {outdated && result && (
        <div className="text-[10px] text-[var(--su-warning)] flex items-center gap-1">
          <AlertTriangle size={11} /> Source documents changed since this analysis — run it again for fresh results.
        </div>
      )}

      {/* Results (Section 4/5/7/8) — only from actual analysis */}
      {result && (
        <div className="space-y-2 pt-1 border-t border-[var(--su-border)]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)]">Overview</div>
          <div className="text-[11px] text-[var(--su-text-primary)] leading-snug">{result.summary}</div>
          <div className="grid grid-cols-3 gap-1 text-[10px]">
            <div className="p-1.5 rounded bg-[var(--su-bg-surface)] border border-[var(--su-border)]">
              <div className="text-[var(--su-text-muted)]">Missing refs</div>
              <div className="font-mono text-[var(--su-warning)] tabular-nums">{result.missingInformation.length}</div>
            </div>
            <div className="p-1.5 rounded bg-[var(--su-bg-surface)] border border-[var(--su-border)]">
              <div className="text-[var(--su-text-muted)]">Dep. conflicts</div>
              <div className="font-mono text-[var(--su-warning)] tabular-nums">{result.dependencyIssues.length}</div>
            </div>
            <div className="p-1.5 rounded bg-[var(--su-bg-surface)] border border-[var(--su-border)]">
              <div className="text-[var(--su-text-muted)]">Tasks</div>
              <div className="font-mono text-[var(--su-success)] tabular-nums">{result.suggestedTasks.length}</div>
            </div>
          </div>
          <div className="text-[9px] text-[var(--su-text-muted)]">
            {result.provider} · {result.model} · {result.documentsAnalyzed.length} analyzed
            {result.documentsExcluded.length > 0 && ` · ${result.documentsExcluded.length} excluded`}
          </div>

          {result.documentsExcluded.length > 0 && (
            <div className="text-[10px] text-[var(--su-text-muted)]">
              Excluded: {result.documentsExcluded.map((d) => `${d.documentId} (${d.reason})`).join("; ")}
            </div>
          )}

          {result.findings.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)] flex items-center gap-1">
                <FileSearch size={11} /> Findings ({result.findings.length})
              </div>
              {result.findings.slice(0, 8).map((f, i) => (
                <div key={i} className="p-1.5 rounded bg-[var(--su-bg-surface)] border border-[var(--su-border)] space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="px-1 py-0.5 rounded bg-[var(--su-accent-soft)] text-[var(--su-accent)] text-[9px]">{f.type}</span>
                    <span className="text-[11px] text-[var(--su-text-primary)] font-medium truncate">{f.title}</span>
                  </div>
                  <div className="text-[10px] text-[var(--su-text-secondary)] leading-snug">{f.detail}</div>
                  <button
                    onClick={() =>
                      setShowEvidence((prev) => {
                        const next = new Set(prev);
                        const k = String(i);
                        if (next.has(k)) next.delete(k);
                        else next.add(k);
                        return next;
                      })
                    }
                    className="text-[9px] text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)] flex items-center gap-1 cursor-pointer"
                  >
                    <Eye size={9} /> {showEvidence.has(String(i)) ? "Hide evidence" : "View evidence"}
                  </button>
                  {showEvidence.has(String(i)) && (
                    <div className="text-[9px] text-[var(--su-text-muted)] italic leading-snug border-l-2 border-[var(--su-border-strong)] pl-1.5">
                      “{f.evidence}” — {f.sourceDocument}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeSuggestions.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)] flex items-center gap-1">
                <GitBranch size={11} /> Recommendations ({activeSuggestions.length})
              </div>
              {activeSuggestions.map(({ s, i, key }) => (
                <div key={key} className="p-1.5 rounded border border-dashed border-[var(--su-warning)]/40 bg-[var(--su-warning-soft)] space-y-1">
                  <div className="text-[10px] text-[var(--su-text-primary)]">
                    Connect <span className="text-[var(--su-warning)] font-medium">{s.sourceDocument.split(":").pop()}</span> →{" "}
                    <span className="text-[var(--su-warning)] font-medium">{s.targetDocument.split(":").pop()}</span>
                    <span className="text-[var(--su-text-muted)]"> ({s.type})</span>
                  </div>
                  <div className="text-[10px] text-[var(--su-text-secondary)] leading-snug">{s.reason}</div>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => acceptSuggestion(i)}
                      className="px-1.5 py-0.5 rounded bg-[var(--su-success-soft)] hover:opacity-90 border border-[var(--su-success)]/40 text-[var(--su-success)] text-[10px] flex items-center gap-1 cursor-pointer"
                    >
                      <Check size={10} /> Accept
                    </button>
                    <button
                      onClick={() => setRejectedSuggestions((prev) => new Set(prev).add(key))}
                      className="su-btn px-1.5 py-0.5 text-[10px] cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {result.suggestedTasks.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)] flex items-center gap-1">
                <ListTodo size={11} /> Potential tasks ({result.suggestedTasks.length}) — suggestions only
              </div>
              {result.suggestedTasks.slice(0, 10).map((t, i) => (
                <div key={i} className="p-1.5 rounded bg-[var(--su-bg-surface)] border border-[var(--su-border)]">
                  <div className="text-[10px] text-[var(--su-text-primary)]">{t.title}</div>
                  <div className="text-[9px] text-[var(--su-text-muted)]">{t.reason}{t.sourceItem ? ` — “${t.sourceItem}”` : ""}</div>
                </div>
              ))}
            </div>
          )}

          {result.missingInformation.length > 0 && (
            <div className="space-y-0.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)]">Missing information</div>
              {result.missingInformation.map((m, i) => (
                <div key={i} className="text-[10px] text-[var(--su-warning)] leading-snug">• {m}</div>
              ))}
            </div>
          )}
          {result.dependencyIssues.length > 0 && (
            <div className="space-y-0.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-text-muted)]">Dependency issues</div>
              {result.dependencyIssues.map((d, i) => (
                <div key={i} className="text-[10px] text-[var(--su-error)] leading-snug">• {d}</div>
              ))}
            </div>
          )}
          {result.rawResponse && (
            <div className="text-[9px] text-[var(--su-text-muted)] italic">Unstructured response: {result.rawResponse.slice(0, 300)}…</div>
          )}
        </div>
      )}

      {/* Ask about this workflow (existing AI chat interface) */}
      <div className="pt-1 border-t border-[var(--su-border)] space-y-1">
        <div className="flex gap-1.5">
          <input
            value={askInput}
            onChange={(e) => setAskInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !asking) void ask();
            }}
            placeholder="Ask about this workflow…"
            className="foundry-glass-input flex-1 px-2 py-1 text-[11px]"
          />
          <button
            onClick={() => void ask()}
            disabled={asking || !askInput.trim()}
            className="px-2 py-1 rounded bg-[var(--su-accent-soft)] hover:bg-[var(--su-glass-bg-control-hover)] border border-[var(--su-accent)]/40 text-[var(--su-accent)] text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
          >
            {asking ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />}
          </button>
        </div>
        {askResponse && (
          <div className="text-[10px] text-[var(--su-text-primary)] leading-relaxed whitespace-pre-wrap max-h-40 foundry-scroll-area overflow-y-auto p-1.5 rounded bg-[var(--su-bg-surface)] border border-[var(--su-border)]">
            {askResponse}
          </div>
        )}
      </div>
    </div>
  );
};
