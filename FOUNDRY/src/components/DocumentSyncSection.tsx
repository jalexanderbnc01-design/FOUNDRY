/**
 * Phase 5 — Document Sync section for the Foundry properties panel.
 *
 * Board-level synchronization overview for document cards:
 *  - counts of documents on board by synchronization state
 *  - automatic refresh / refresh-on-board-open toggles (persisted through
 *    the existing SettingsManager, intervals reuse the Slate host cache window)
 *  - Refresh All Documents (metadata-only, deduplicated, bounded concurrency)
 *  - Refresh Selected Documents (full content refresh for selected cards)
 *  - View Changed Documents (jump list of cards whose source changed)
 *
 * Reads synchronization state from DocumentSyncService — the existing
 * Slate Notes document services remain the authority; nothing here stores
 * or owns document content.
 */
import React, { useEffect, useMemo, useState } from "react";
import { RefreshCw, RefreshCcw, Eye, ChevronDown, ChevronUp, Wifi, WifiOff } from "lucide-react";
import { BoardElement } from "../types";
import { settingsManager } from "../services/SettingsManager";
import {
  documentSyncService,
  syncKeyOf,
  DocumentSyncState,
} from "../services/slateLibrary/DocumentSyncService";
import { slateProviderLabel } from "../services/slateLibrary/SlateLibraryService";

const UNAVAILABLE_STATUSES = new Set(["offline", "restricted", "missing", "error"]);

function timeAgo(ts: number, now: number): string {
  const s = Math.max(0, Math.floor((now - ts) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function Row({ label, value, valueClass }: { label: string; value: React.ReactNode; valueClass?: string }) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <span className="text-[#9A9D93]">{label}</span>
      <span className={`font-mono font-semibold ${valueClass || "text-[#E7E2D8]"}`}>{value}</span>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between py-0.5 cursor-pointer text-left"
    >
      <span className="text-[#9A9D93]">{label}</span>
      <span
        className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold border transition-colors ${
          checked
            ? "bg-[#7E9B78]/20 text-[#A7C5C2] border-[#7E9B78]/40"
            : "bg-[#192126] text-[#9A9D93] border-[#39433F]/40"
        }`}
      >
        {checked ? "ON" : "OFF"}
      </span>
    </button>
  );
}

export const DocumentSyncSection: React.FC<{
  elements: BoardElement[];
  selectedElements: BoardElement[];
  isDarkMode?: boolean;
  onJumpToElement?: (el: BoardElement) => void;
  onNotify?: (msg: string) => void;
}> = ({ elements, selectedElements, onJumpToElement, onNotify }) => {
  const [states, setStates] = useState<DocumentSyncState[]>(() => documentSyncService.getAllStates());
  const [settings, setSettings] = useState(() => settingsManager.getSettings().documentSync);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [showChanged, setShowChanged] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const unsubStates = documentSyncService.subscribeAll((s) => {
      setStates(documentSyncService.getAllStates());
    });
    const unsubSettings = settingsManager.subscribe((all) => setSettings(all.documentSync));
    const tick = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => {
      unsubStates();
      unsubSettings();
      window.clearInterval(tick);
    };
  }, []);

  const docCards = useMemo(
    () => elements.filter((el) => el.type === "document-card" && el.slateDocument),
    [elements]
  );

  const stateByKey = useMemo(() => {
    const m = new Map<string, DocumentSyncState>();
    for (const s of states) m.set(s.key, s);
    return m;
  }, [states]);

  const counts = useMemo(() => {
    let synced = 0;
    let updates = 0;
    let unavailable = 0;
    let unchecked = 0;
    for (const el of docCards) {
      const key = el.slateDocument ? syncKeyOf(el.slateDocument) : "";
      const st = key ? stateByKey.get(key) : undefined;
      if (!st) unchecked += 1;
      else if (st.status === "synced") synced += 1;
      else if (st.status === "updated") updates += 1;
      else if (UNAVAILABLE_STATUSES.has(st.status)) unavailable += 1;
      else unchecked += 1; // syncing / stale
    }
    return { total: docCards.length, synced, updates, unavailable, unchecked };
  }, [docCards, stateByKey]);

  const changedCards = useMemo(
    () =>
      docCards.filter((el) => {
        const key = el.slateDocument ? syncKeyOf(el.slateDocument) : "";
        return key && stateByKey.get(key)?.status === "updated";
      }),
    [docCards, stateByKey]
  );

  const selectedDocCards = selectedElements.filter((el) => el.type === "document-card" && el.slateDocument);

  if (docCards.length === 0) return null;

  const refreshAll = async () => {
    setRefreshing(true);
    try {
      const refs = docCards.map((el) => el.slateDocument!).filter(Boolean);
      await documentSyncService.refreshDocuments(refs);
      onNotify?.(`Checked ${new Set(refs.map((r) => syncKeyOf(r))).size} document(s) for updates.`);
    } finally {
      setRefreshing(false);
    }
  };

  const refreshSelected = async () => {
    if (selectedDocCards.length === 0) return;
    setRefreshing(true);
    try {
      const refs = selectedDocCards.map((el) => el.slateDocument!);
      await documentSyncService.refreshDocuments(refs, { content: true });
      onNotify?.(`Refreshed ${selectedDocCards.length} selected document(s).`);
    } finally {
      setRefreshing(false);
    }
  };

  const syncing = states.some((s) => s.status === "syncing");

  return (
    <div className="rounded-xl border border-[#39433F]/60 bg-[#192126]/60 overflow-hidden">
      <div className="px-3 py-2 border-b border-[#39433F]/50 flex items-center justify-between">
        <span className="font-bold uppercase tracking-wider text-[10px] text-[#9A9D93] flex items-center gap-1.5">
          {settings.autoRefresh ? <Wifi size={12} className="text-[#7E9B78]" /> : <WifiOff size={12} />}
          Document Sync
        </span>
        {syncing && <RefreshCw size={11} className="animate-spin text-[#7FB5FF]" />}
      </div>

      <div className="px-3 py-2 space-y-0.5 text-[11px]">
        <Row label="Documents on board" value={counts.total} />
        <Row label="Synced" value={counts.synced} valueClass="text-[#A7C5C2]" />
        <Row label="Updates available" value={counts.updates} valueClass={counts.updates > 0 ? "text-[#C4934B]" : undefined} />
        <Row label="Unavailable" value={counts.unavailable} valueClass={counts.unavailable > 0 ? "text-[#A55445]" : undefined} />
        {counts.unchecked > 0 && <Row label="Not checked yet" value={counts.unchecked} />}
      </div>

      <div className="px-3 py-2 border-t border-[#39433F]/50 space-y-0.5">
        <Toggle
          label="Automatic refresh"
          checked={settings.autoRefresh}
          onChange={(v) => settingsManager.updateCategory("documentSync", { autoRefresh: v })}
        />
        <Toggle
          label="Refresh on board open"
          checked={settings.refreshOnBoardOpen}
          onChange={(v) => settingsManager.updateCategory("documentSync", { refreshOnBoardOpen: v })}
        />
        <div className="text-[10px] text-[#62685F] pt-0.5">
          Interval: every {settings.refreshIntervalMinutes} min (metadata only)
        </div>
      </div>

      <div className="px-3 py-2 border-t border-[#39433F]/50 space-y-1.5">
        <button
          onClick={refreshAll}
          disabled={refreshing}
          className="w-full py-1.5 px-2 rounded-lg bg-[#557C7B]/25 hover:bg-[#557C7B]/40 border border-[#557C7B]/40 text-[#E7E2D8] font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} />
          Refresh All Documents
        </button>
        {selectedDocCards.length > 0 && (
          <button
            onClick={refreshSelected}
            disabled={refreshing}
            className="w-full py-1.5 px-2 rounded-lg bg-[#7E9B78]/20 hover:bg-[#7E9B78]/35 border border-[#7E9B78]/40 text-[#E7E2D8] font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCcw size={12} />
            Refresh Selected ({selectedDocCards.length})
          </button>
        )}
        {changedCards.length > 0 && (
          <button
            onClick={() => setShowChanged((v) => !v)}
            className="w-full py-1.5 px-2 rounded-lg bg-[#C4934B]/15 hover:bg-[#C4934B]/25 border border-[#C4934B]/35 text-[#E7E2D8] font-semibold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Eye size={12} />
            View Changed Documents ({changedCards.length})
            {showChanged ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        )}
      </div>

      {showChanged && changedCards.length > 0 && (
        <div className="px-3 py-2 border-t border-[#39433F]/50 space-y-1 max-h-40 overflow-y-auto">
          {changedCards.map((el) => {
            const key = el.slateDocument ? syncKeyOf(el.slateDocument) : "";
            const st = key ? stateByKey.get(key) : undefined;
            return (
              <button
                key={el.id}
                onClick={() => onJumpToElement?.(el)}
                className="w-full text-left p-1.5 rounded-lg hover:bg-[#39433F]/40 cursor-pointer"
              >
                <div className="text-[11px] text-[#E7E2D8] truncate">
                  {slateProviderLabel(el.slateDocument?.provider)} · {el.title || el.slateDocument?.title || "Untitled"}
                </div>
                <div className="text-[10px] text-[#C4934B] truncate">
                  {st?.changeSummary[0] || "Source updated"}
                  {st?.lastCheckedAt ? ` · checked ${timeAgo(st.lastCheckedAt, nowTick)}` : ""}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
