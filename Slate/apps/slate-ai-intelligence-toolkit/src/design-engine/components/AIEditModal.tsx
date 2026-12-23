import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, RefreshCw, Sparkles, X } from 'lucide-react';
import { DesignEditProposal, DesignEditScope, DesignAIAdapter } from '../ai/DesignAIAdapter';
import { DesignNode } from '../types';

interface AIEditModalProps {
  isOpen: boolean;
  target: DesignNode;
  documentRoot?: DesignNode;
  onClose: () => void;
  onApply: (proposal: DesignEditProposal) => void;
}

export const AIEditModal: React.FC<AIEditModalProps> = ({ isOpen, target, documentRoot, onClose, onApply }) => {
  const [scope, setScope] = useState<DesignEditScope>('element');
  const [prompt, setPrompt] = useState('Improve the typography and spacing while preserving the existing content.');
  const [proposal, setProposal] = useState<DesignEditProposal | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isOpen) return null;
  const editTarget = scope === 'document' ? documentRoot || target : target;
  const status = DesignAIAdapter.getStatus();
  const run = async () => {
    setRunning(true); setError(null); setProposal(null);
    try { setProposal(await DesignAIAdapter.proposeEdit(editTarget, scope, prompt)); }
    catch (e: any) { setError(e?.message || 'Structured AI edit failed.'); }
    finally { setRunning(false); }
  };
  const apply = () => { if (proposal) { onApply(proposal); setProposal(null); } };
  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none">
      <div className="bg-[#18181b] border border-[#27272a] w-full max-w-2xl rounded-md shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-4 py-3 bg-[#141417] border-b border-[#27272a] flex items-center justify-between">
          <div className="flex items-center gap-2"><Sparkles className="w-4 h-4 text-amber-400" /><h3 className="text-sm font-semibold text-zinc-100">AI HTML / CSS Editor</h3><span className="text-[10px] font-mono text-zinc-500">{status.model}</span></div>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-200 p-1 cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          <div className="px-3 py-2 bg-[#121214] border border-[#27272a] rounded text-xs text-zinc-300">Target: <span className="text-amber-300">{editTarget.name}</span> <span className="text-zinc-500">({editTarget.type} · {editTarget.id})</span></div>
          <div className="grid grid-cols-3 gap-1.5 text-xs">
            {(['element', 'section', 'document'] as const).map(id => <button key={id} onClick={() => setScope(id)} className={`py-1.5 rounded border cursor-pointer ${scope === id ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 font-semibold' : 'bg-[#121214] border-[#27272a] text-zinc-400'}`}>{id === 'element' ? 'Selected element' : id === 'section' ? 'Selected section' : 'Entire document'}</button>)}
          </div>
          <div className="space-y-1.5"><label className="text-xs text-zinc-400">Requested change</label><textarea rows={4} value={prompt} onChange={e => setPrompt(e.target.value)} className="w-full bg-[#121214] border border-[#27272a] rounded p-2.5 text-xs text-zinc-200 outline-none focus:border-amber-500" /></div>
          {proposal && <div className="space-y-2"><div className="flex items-center gap-2 text-xs text-emerald-300"><Eye className="w-4 h-4" /> Preview — not applied</div><pre className="max-h-48 overflow-auto whitespace-pre-wrap bg-[#0e0e11] border border-[#27272a] rounded p-3 text-[11px] text-zinc-300">{JSON.stringify(proposal, null, 2)}</pre></div>}
          {error && <div role="alert" className="px-3 py-2 bg-red-500/10 border border-red-500/30 rounded text-xs text-red-300 flex gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{error}</div>}
          {!proposal && !error && <div className="text-[11px] text-zinc-500">The model may change only validated node fields. Scripts, event handlers, malformed AST, and uncontrolled replacement are rejected.</div>}
        </div>
        <div className="px-4 py-3 bg-[#141417] border-t border-[#27272a] flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 bg-[#202024] border border-[#27272a] rounded text-xs text-zinc-300 cursor-pointer">Reject / Close</button>
          {proposal ? <><button onClick={() => setProposal(null)} className="px-3 py-1.5 bg-[#202024] border border-[#27272a] rounded text-xs text-zinc-300 cursor-pointer">Discard</button><button onClick={apply} className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-semibold rounded text-xs flex items-center gap-1.5 cursor-pointer"><CheckCircle2 className="w-3.5 h-3.5" />Apply change</button></> : <button onClick={run} disabled={running || !prompt.trim()} className="px-4 py-1.5 bg-amber-500 hover:bg-amber-600 text-zinc-950 font-semibold rounded text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50">{running ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}{running ? 'Preparing preview…' : 'Preview change'}</button>}
        </div>
      </div>
    </div>
  );
};
