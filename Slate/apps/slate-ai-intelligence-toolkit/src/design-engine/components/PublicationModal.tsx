import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileOutput, X } from 'lucide-react';
import { SlateAdapter } from '../../adapters/SlateAdapter';
import { DesignDocument, DesignNode, ViewportPreset } from '../types';
import { ExportServices } from '../export/ExportServices';

interface Props { isOpen: boolean; doc: DesignDocument; activeRoot: DesignNode; viewport: ViewportPreset; onClose: () => void; }

export const PublicationModal: React.FC<Props> = ({ isOpen, doc, activeRoot, viewport, onClose }) => {
  const [format, setFormat] = useState<'html' | 'json' | 'pptx'>('html');
  const [notice, setNotice] = useState<string | null>(null);
  const warnings = useMemo(() => {
    const result: string[] = [];
    if (!activeRoot.children.length) result.push('The active document has no child content.');
    if (doc.customJS.trim()) result.push('Custom JavaScript is present; the HTML export remains sandboxed and should be reviewed.');
    const hasResearch = JSON.stringify(doc.rootNode).toLowerCase().includes('cite-');
    if (!hasResearch) result.push('No citation marker was detected in the current AST.');
    return result;
  }, [activeRoot, doc]);
  if (!isOpen) return null;
  const publish = async () => {
    const exportId = `export_${Date.now()}`;
    try {
      if (format === 'html') ExportServices.exportStandaloneHtml(doc, activeRoot, viewport);
      if (format === 'json') ExportServices.exportDocumentJson(doc);
      if (format === 'pptx') await ExportServices.exportEditablePptx(doc);
      setNotice(`Exported ${format.toUpperCase()} artifact ${exportId}`);
      SlateAdapter.events.emit({ id: `evt_${exportId}`, timestamp: new Date().toLocaleTimeString(), type: 'success', module: 'prototype-studio', title: `Publication export: ${format.toUpperCase()}`, detail: `Generated ${doc.name} from the preserved source document.`, status: 'completed', meta: { real: true, exportId, format, documentId: doc.id, sourceUnchanged: true } });
    } catch (error: any) {
      setNotice(`Export failed: ${error?.message || 'unknown error'}`);
      SlateAdapter.events.emit({ id: `evt_${exportId}`, timestamp: new Date().toLocaleTimeString(), type: 'error', module: 'prototype-studio', title: `Publication export failed: ${format.toUpperCase()}`, detail: error?.message || 'unknown error', status: 'failed', meta: { real: true, exportId, format, documentId: doc.id } });
    }
  };
  return <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none"><div className="bg-[#18181b] border border-[#27272a] w-full max-w-2xl rounded-md shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
    <div className="px-4 py-3 bg-[#141417] border-b border-[#27272a] flex items-center justify-between"><div className="flex items-center gap-2"><FileOutput className="w-4 h-4 text-amber-400" /><h3 className="text-sm font-semibold text-zinc-100">Publication & Export</h3><span className="text-[10px] text-zinc-500 font-mono">source-preserving</span></div><button onClick={onClose} className="text-zinc-400 p-1 cursor-pointer"><X className="w-4 h-4" /></button></div>
    <div className="p-4 space-y-4 overflow-y-auto flex-1"><div className="bg-[#121214] border border-[#27272a] rounded p-3 text-xs"><div className="text-zinc-400">Source document</div><div className="text-zinc-200 font-semibold">{doc.name}</div><div className="text-[10px] text-zinc-500 mt-1">{doc.id} · {viewport} preview · source remains unchanged</div></div>
      <div><div className="text-xs text-zinc-400 mb-2">Validation</div>{warnings.length ? <div className="space-y-1">{warnings.map(w => <div key={w} className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded p-2"><AlertTriangle className="w-3.5 h-3.5 inline mr-1" />{w}</div>)}</div> : <div className="text-[11px] text-emerald-300"><CheckCircle2 className="w-3.5 h-3.5 inline mr-1" />Structure and citation markers passed the local preflight.</div>}</div>
      <div><div className="text-xs text-zinc-400 mb-2">Output format</div><div className="flex gap-2">{(['html','json','pptx'] as const).map(value => <button key={value} onClick={() => setFormat(value)} className={`px-3 py-1.5 rounded text-xs border cursor-pointer ${format === value ? 'bg-amber-500 text-zinc-950 border-amber-400' : 'bg-[#202024] text-zinc-300 border-[#27272a]'}`}>{value.toUpperCase()}</button>)}</div></div>
      <button onClick={publish} className="px-3 py-2 bg-amber-500 text-zinc-950 rounded text-xs font-semibold cursor-pointer">Validate & export {format.toUpperCase()}</button>{notice && <div className="text-xs text-emerald-300">{notice}</div>}
    </div><div className="px-4 py-3 bg-[#141417] border-t border-[#27272a] flex justify-end"><button onClick={onClose} className="px-3 py-1.5 bg-[#202024] border border-[#27272a] rounded text-xs text-zinc-300 cursor-pointer">Close</button></div>
  </div></div>;
};
