import React, { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Clock, RefreshCw, X } from 'lucide-react';
import { SlateAdapter, IntegrationStatus } from '../../adapters/SlateAdapter';
import { ExecutionEvent } from '../../types';
import { DesignDocument } from '../types';
import { DesignPersistenceProvider } from '../persistence/PersistenceAdapter';

interface Props { isOpen: boolean; doc: DesignDocument; persistence: DesignPersistenceProvider; onClose: () => void; }

/**
 * Stage 02.06 visibility surface. SlateAdapter remains the event authority;
 * LocalPersistenceAdapter only keeps a bounded Prototype history for recovery.
 */
export const ExecutionMonitoringModal: React.FC<Props> = ({ isOpen, doc, persistence, onClose }) => {
  const [events, setEvents] = useState<ExecutionEvent[]>([]);
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [evidence, setEvidence] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      setStatus(await SlateAdapter.integration.getStatus());
      const traceEvidence = await SlateAdapter.integration.langfuse.evidence(`prototype-document-${doc.id}`);
      setEvidence(Array.isArray(traceEvidence?.events) ? traceEvidence.events : []);
      setEvidenceError(traceEvidence?.ok === false ? (traceEvidence.error || 'Langfuse evidence is unavailable; Slate execution monitoring remains active.') : null);
    }
    finally { setLoading(false); }
  };

  useEffect(() => {
    const saved = persistence.listKnowledgeRecords(`project_${doc.id}`).filter(r => r.kind === 'execution');
    setEvents(saved.map(r => r.payload as ExecutionEvent).filter(Boolean).slice(0, 30));
    const unsubscribe = SlateAdapter.events.subscribe((event) => {
      if (event.module !== 'prototype-studio' && event.module !== 'execution-inspector') return;
      setEvents(previous => {
        const next = [event, ...previous.filter(item => item.id !== event.id)].slice(0, 30);
        persistence.saveKnowledgeRecord({ id: `execution_${event.id}`, kind: 'execution', projectId: `project_${doc.id}`, documentId: doc.id, title: event.title, payload: event, updatedAt: new Date().toISOString() });
        return next;
      });
    });
    refresh();
    return unsubscribe;
  }, [doc.id, persistence]);

  const filteredEvents = events.filter(event => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return true;
    return [event.title, event.detail, event.status, event.module, event.meta?.model, event.meta?.sessionId]
      .filter(Boolean)
      .some(value => String(value).toLowerCase().includes(needle));
  });

  const cancelActive = () => {
    SlateAdapter.ai.cancelActiveRequests();
    setActionError(null);
  };

  const retryLast = async () => {
    setRetrying(true); setActionError(null);
    try {
      const result = await SlateAdapter.ai.retryLastRequest();
      if (result.error) setActionError(result.error);
      else await refresh();
    } catch (error: any) {
      setActionError(error?.message || 'Retry failed.');
    } finally { setRetrying(false); }
  };

  if (!isOpen) return null;
  const langfuse = status?.langfuse;
  return <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none">
    <div className="bg-[#18181b] border border-[#27272a] w-full max-w-4xl rounded-md shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
      <div className="px-4 py-3 bg-[#141417] border-b border-[#27272a] flex items-center justify-between">
        <div className="flex items-center gap-2"><Activity className="w-4 h-4 text-cyan-300" /><h3 className="text-sm font-semibold text-zinc-100">Execution Monitoring</h3><span className="text-[10px] font-mono text-zinc-500">Slate event authority</span></div>
        <button onClick={onClose} className="text-zinc-400 p-1 cursor-pointer"><X className="w-4 h-4" /></button>
      </div>
      <div className="p-4 space-y-3 overflow-y-auto flex-1">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
          <div className="bg-[#121214] border border-[#27272a] rounded p-2"><div className="text-zinc-500">Document</div><div className="text-zinc-200 truncate">{doc.id}</div></div>
          <div className="bg-[#121214] border border-[#27272a] rounded p-2"><div className="text-zinc-500">Session</div><div className="text-zinc-200 truncate">prototype-document-{doc.id}</div></div>
          <div className="bg-[#121214] border border-[#27272a] rounded p-2"><div className="text-zinc-500">Langfuse</div><div className={langfuse?.status === 'CONFIGURED' ? 'text-emerald-300' : 'text-amber-300'}>{langfuse?.status || 'UNKNOWN'}</div></div>
          <div className="bg-[#121214] border border-[#27272a] rounded p-2"><div className="text-zinc-500">Outbox</div><div className="text-zinc-200">{langfuse ? `${langfuse.sent || 0} sent · ${langfuse.queued || 0} queued` : '—'}</div></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2"><div className="text-xs text-zinc-400">{filteredEvents.length} of {events.length} persisted execution record(s)</div><div className="flex items-center gap-2"><input value={filter} onChange={event => setFilter(event.target.value)} placeholder="Filter events…" className="w-44 bg-[#121214] border border-[#27272a] rounded px-2 py-1.5 text-xs text-zinc-200" /><button onClick={cancelActive} className="px-2.5 py-1.5 bg-red-500/10 border border-red-500/30 rounded text-xs text-red-300 cursor-pointer">Cancel active AI</button><button onClick={retryLast} disabled={retrying} className="px-2.5 py-1.5 bg-amber-500/10 border border-amber-500/30 rounded text-xs text-amber-300 cursor-pointer">{retrying ? 'Retrying…' : 'Retry last AI'}</button><button onClick={refresh} disabled={loading} className="px-2.5 py-1.5 bg-[#202024] border border-[#27272a] rounded text-xs text-zinc-300 cursor-pointer"><RefreshCw className={`w-3.5 h-3.5 inline mr-1 ${loading ? 'animate-spin' : ''}`} />Refresh status</button></div></div>
        {actionError && <div role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded p-2"><AlertTriangle className="w-3.5 h-3.5 inline mr-1" />{actionError}</div>}
        {evidenceError && <div role="status" className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded p-2"><AlertTriangle className="w-3.5 h-3.5 inline mr-1" />{evidenceError}</div>}
        {status?.error && <div role="alert" className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded p-2"><AlertTriangle className="w-3.5 h-3.5 inline mr-1" />{status.error}</div>}
        <div className="space-y-2">{events.length === 0 ? <div className="text-xs text-zinc-500 bg-[#121214] border border-[#27272a] rounded p-3">No Prototype execution events recorded yet. Run generation, editing, research, evaluation, or export and reopen this monitor.</div> : filteredEvents.length === 0 ? <div className="text-xs text-zinc-500 bg-[#121214] border border-[#27272a] rounded p-3">No execution records match this filter.</div> : filteredEvents.map(event => <div key={event.id} className="bg-[#121214] border border-[#27272a] rounded p-3 text-[11px]"><div className="flex items-center justify-between"><span className="text-zinc-200 font-medium">{event.title}</span><span className={event.status === 'failed' ? 'text-red-300' : event.status === 'completed' ? 'text-emerald-300' : 'text-amber-300'}>{event.status.toUpperCase()}</span></div><div className="text-zinc-500 mt-1 flex items-center gap-2"><Clock className="w-3 h-3" />{event.timestamp}{event.durationMs != null ? ` · ${event.durationMs}ms` : ''}{event.tokens != null ? ` · ${event.tokens} tokens` : ''}</div><div className="text-zinc-400 mt-1">{event.detail}</div>{event.meta && <div className="text-[10px] text-zinc-600 mt-1">{Object.entries(event.meta).filter(([key]) => ['model','executionId','evaluationId','sessionId','endpoint','requestOrigin'].includes(key)).map(([key, value]) => `${key}=${String(value)}`).join(' · ')}</div>}</div>)}</div>
        {status?.langfuse?.status === 'CONFIGURED' && <div className="text-[10px] text-emerald-300"><CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />Langfuse correlation is session-based and redacted; Slate remains the canonical execution/session authority.</div>}
        {evidence.length > 0 && <div className="bg-[#121214] border border-[#27272a] rounded p-3 space-y-1"><div className="text-xs text-zinc-400">Redacted Langfuse evidence</div>{evidence.slice(0, 6).map(item => <div key={item.id} className="text-[10px] text-zinc-500">{item.type} · {item.traceId || 'no-trace'} · {item.model || 'no-model'} · {item.promptVersion || 'no-version'} · {item.acknowledged ? 'acknowledged' : 'pending'}{item.usage?.total != null ? ` · ${item.usage.total} tokens` : ''}{item.durationMs != null ? ` · ${item.durationMs}ms` : ''}</div>)}</div>}
      </div>
      <div className="px-4 py-3 bg-[#141417] border-t border-[#27272a] flex justify-end"><button onClick={onClose} className="px-3 py-1.5 bg-[#202024] border border-[#27272a] rounded text-xs text-zinc-300 cursor-pointer">Close</button></div>
    </div>
  </div>;
};
