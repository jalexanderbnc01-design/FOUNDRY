import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { AIProviderAdapter } from '../../adapters/AIProviderAdapter';
import { SlateAdapter } from '../../adapters/SlateAdapter';
import { DesignDocument, DesignNode } from '../types';
import { DesignPersistenceProvider } from '../persistence/PersistenceAdapter';

interface Props { isOpen: boolean; doc: DesignDocument; persistence: DesignPersistenceProvider; onClose: () => void; }
const route = (path: string) => `${window.location.port === '3002' ? '' : 'http://127.0.0.1:3002'}${path}`;
const collectText = (node: DesignNode, out: string[] = []) => { if (node.props.text) out.push(node.props.text); node.children.forEach(c => collectText(c, out)); return out; };

export const DocumentEvaluationModal: React.FC<Props> = ({ isOpen, doc, persistence, onClose }) => {
  const [running, setRunning] = useState(false); const [error, setError] = useState<string | null>(null); const [data, setData] = useState<any>(null);
  const context = useMemo(() => collectText(doc.rootNode).slice(0, 40).join(' '), [doc.rootNode]);
  if (!isOpen) return null;
  const run = async () => {
    setRunning(true); setError(null); setData(null);
    const model = AIProviderAdapter.getConfig().model || 'gpt-oss:20b';
    try {
      const res = await fetch(route('/api/slate-ai-intelligence-toolkit/evaluate'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model, sessionId: `prototype-document-${doc.id}`, promptVersion: 'stage-02.05-evaluation-v1', promptTemplate: '{{input}}', testCases: [
        { id: 'document-completeness', input: `Summarize this Prototype document in one sentence: ${doc.name}. Content: ${context.slice(0, 1400)}`, assertions: [{ type: 'length-greater-than', value: '20' }] },
        { id: 'document-readability', input: `Explain why the following document is usable: ${doc.name}.`, assertions: [{ type: 'length-greater-than', value: '20' }] },
        { id: 'deliberate-integrity-check', input: 'Return a short response.', assertions: [{ type: 'icontains', value: 'UNSUPPORTED_SENTINEL_02_05' }] },
      ] }) });
      const body = await res.json(); if (!res.ok || !body.ok) throw new Error(body.detail || body.error || `Evaluation HTTP ${res.status}`);
      setData(body); persistence.saveKnowledgeRecord({ id: `evaluation_${body.evaluationId}`, kind: 'evaluation', projectId: `project_${doc.id}`, documentId: doc.id, title: `Evaluation ${body.evaluationId}`, payload: body, updatedAt: new Date().toISOString() });
      SlateAdapter.events.emit({ id: `evt_eval_${body.evaluationId}`, timestamp: new Date().toLocaleTimeString(), type: 'success', module: 'prototype-studio', title: `Document Evaluation: ${body.evaluationId}`, detail: `Real ${model} evaluation completed with ${body.results?.filter((r: any) => r.passed).length || 0}/${body.results?.length || 0} passing cases.`, status: 'completed', meta: { real: true, evaluationId: body.evaluationId, sessionId: `prototype-document-${doc.id}`, model, promptVersion: 'stage-02.05-evaluation-v1' } });
    } catch (e: any) { setError(e?.message || 'Evaluation failed or is unavailable.'); }
    finally { setRunning(false); }
  };
  const scores = data?.results || []; const overall = scores.length ? Math.round(scores.reduce((sum: number, r: any) => sum + Number(r.score || 0), 0) / scores.length) : null;
  return <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none"><div className="bg-[#18181b] border border-[#27272a] w-full max-w-3xl rounded-md shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
    <div className="px-4 py-3 bg-[#141417] border-b border-[#27272a] flex items-center justify-between"><div className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-amber-400" /><h3 className="text-sm font-semibold text-zinc-100">Evaluate Prototype Document</h3><span className="text-[10px] font-mono text-zinc-500">Promptfoo-compatible · Ollama</span></div><button onClick={onClose} className="text-zinc-400 p-1 cursor-pointer"><X className="w-4 h-4" /></button></div>
    <div className="p-4 space-y-3 overflow-y-auto flex-1"><div className="bg-[#121214] border border-[#27272a] rounded p-3 text-xs text-zinc-300">Document: <span className="text-amber-300">{doc.name}</span><div className="text-[10px] text-zinc-500 mt-1">Criteria include completeness, readability, and a deliberate failing integrity assertion.</div></div><button onClick={run} disabled={running} className="px-3 py-2 bg-amber-500 text-zinc-950 rounded text-xs font-semibold cursor-pointer disabled:opacity-50">{running ? <><RefreshCw className="w-3.5 h-3.5 inline mr-1 animate-spin" />Evaluating…</> : 'Run real evaluation'}</button>{error && <div role="alert" className="px-3 py-2 text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded"><AlertTriangle className="w-3.5 h-3.5 inline mr-1" />{error}</div>}{data && <><div className="flex items-center gap-3 text-xs"><CheckCircle2 className="w-4 h-4 text-emerald-400" /><span>Overall calculated score: <strong className="text-amber-300">{overall}%</strong></span><span className="text-zinc-500">{data.evaluationId}</span></div><div className="space-y-2">{scores.map((r: any) => <div key={r.id} className="bg-[#121214] border border-[#27272a] rounded p-2 text-[11px]"><div className="flex justify-between"><span className="text-zinc-200">{r.id}</span><span className={r.passed ? 'text-emerald-300' : 'text-red-300'}>{r.passed ? 'PASS' : 'FAIL'} · {r.score}%</span></div><div className="text-zinc-500 mt-1">{r.assertions?.map((a: any) => a.reason).join(' · ')}</div></div>)}</div></>}</div><div className="px-4 py-3 bg-[#141417] border-t border-[#27272a] flex justify-end"><button onClick={onClose} className="px-3 py-1.5 bg-[#202024] border border-[#27272a] rounded text-xs text-zinc-300 cursor-pointer">Close</button></div>
  </div></div>;
};
