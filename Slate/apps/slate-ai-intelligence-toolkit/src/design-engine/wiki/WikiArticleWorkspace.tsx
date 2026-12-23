import React, { useRef, useState } from 'react';
import { BookOpen, FileText, FolderOpen, ShieldCheck, Upload, X } from 'lucide-react';
import { CanvasEngine } from '../canvas/CanvasEngine';
import { DesignDocument, DesignNode, DesignTokens, ViewportPreset, WikiArticleMetadata } from '../types';
import { ArticleImportResult, importArticleHtml } from './ArticleDocument';

interface Props {
  document: DesignDocument;
  rootNode: DesignNode;
  tokens: DesignTokens;
  viewport: ViewportPreset;
  selectedIds: string[];
  zoom: number;
  pan: { x: number; y: number };
  showGrid: boolean;
  snapEnabled: boolean;
  onSelect: (ids: string[]) => void;
  onUpdateNode: (id: string, updater: (node: DesignNode) => DesignNode) => void;
  onDropComponent: (componentType: string, targetParentId: string) => void;
  onPanChange: (next: { x: number; y: number }) => void;
  onZoomChange: (next: number) => void;
  onShortcutAction: (action: 'delete' | 'duplicate' | 'group' | 'undo' | 'redo') => void;
  onImport: (result: ArticleImportResult) => void;
}

export const WikiArticleWorkspace: React.FC<Props> = ({
  document: doc,
  rootNode,
  tokens,
  viewport,
  selectedIds,
  zoom,
  pan,
  showGrid,
  snapEnabled,
  onSelect,
  onUpdateNode,
  onDropComponent,
  onPanChange,
  onZoomChange,
  onShortcutAction,
  onImport,
}) => {
  const [showImport, setShowImport] = useState(false);
  const [sourceName, setSourceName] = useState('Imported article.html');
  const [sourceText, setSourceText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const metadata: WikiArticleMetadata | undefined = doc.wiki;

  const applyImport = (html: string, name: string) => {
    if (!html.trim()) {
      setNotice('Import requires HTML source; no document was changed.');
      return;
    }
    const result = importArticleHtml(html, name || 'Imported article.html');
    onImport(result);
    setSourceText('');
    setShowImport(false);
    setNotice(result.metadata.unsupportedElements.length
      ? `Article imported. Unsupported elements reported: ${result.metadata.unsupportedElements.join(', ')}`
      : 'Article imported and structure recognized. Original source is preserved.');
  };

  const readFile = async (file: File) => {
    const html = await file.text();
    setSourceName(file.name);
    applyImport(html, file.name);
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-[#0d0d0f]">
      <div className="h-10 bg-[#18181b] border-b border-[#27272a] px-3 flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-2">
          <BookOpen className="w-3.5 h-3.5 text-amber-400" />
          <span className="font-semibold text-zinc-200">Article / Wiki mode</span>
          <span className="text-zinc-600">·</span>
          <span className="text-zinc-500">Design Engine AST · source-preserving</span>
        </div>
        <div className="flex items-center gap-1.5">
          <input ref={fileInput} type="file" accept=".html,.htm,text/html" className="hidden" onChange={e => { const file = e.target.files?.[0]; if (file) void readFile(file); e.currentTarget.value = ''; }} />
          <button onClick={() => fileInput.current?.click()} className="px-2.5 py-1 bg-[#202024] border border-[#27272a] text-zinc-200 rounded flex items-center gap-1.5 cursor-pointer hover:border-amber-500/40">
            <Upload className="w-3 h-3 text-amber-400" /> Import HTML
          </button>
          <button onClick={() => setShowImport(value => !value)} className="px-2.5 py-1 bg-amber-500/15 border border-amber-500/30 text-amber-300 rounded flex items-center gap-1.5 cursor-pointer">
            <FileText className="w-3 h-3" /> Paste source
          </button>
        </div>
      </div>

      {showImport && (
        <div className="border-b border-[#27272a] bg-[#141417] p-3 space-y-2 shrink-0">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Import a copied article. The original source is retained in the document revision metadata.</span>
            <button onClick={() => setShowImport(false)} className="text-zinc-500 hover:text-zinc-200 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
          </div>
          <div className="flex gap-2">
            <input value={sourceName} onChange={e => setSourceName(e.target.value)} aria-label="Article source name" className="w-52 bg-[#121214] border border-[#27272a] rounded px-2 py-1.5 text-xs text-zinc-200" />
            <button onClick={() => applyImport(sourceText, sourceName)} className="px-3 py-1.5 bg-amber-500 text-zinc-950 rounded text-xs font-semibold cursor-pointer">Parse & import</button>
          </div>
          <textarea value={sourceText} onChange={e => setSourceText(e.target.value)} rows={5} placeholder="Paste article HTML here…" className="w-full bg-[#0e0e11] border border-[#27272a] rounded p-2 text-xs text-zinc-200 font-mono outline-none focus:border-amber-500" />
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden">
        <aside className="w-56 bg-[#141417] border-r border-[#27272a] overflow-y-auto shrink-0">
          <div className="px-3 py-2 border-b border-[#27272a] text-[11px] font-semibold text-zinc-400 flex items-center gap-1.5"><FolderOpen className="w-3.5 h-3.5 text-amber-400" /> Recognized structure</div>
          <div className="p-2 space-y-1">
            {metadata?.structure?.length ? metadata.structure.map(item => (
              <button key={item.id} onClick={() => onSelect([item.nodeId])} className={`w-full text-left px-2 py-1.5 rounded text-[11px] cursor-pointer ${selectedIds.includes(item.nodeId) ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30' : 'text-zinc-400 hover:bg-[#202024] hover:text-zinc-200'}`}>
                <span className="block text-[9px] uppercase tracking-wide text-zinc-600">{item.kind}{item.level ? ` · h${item.level}` : ''}</span>
                <span className="block truncate">{item.label}</span>
              </button>
            )) : <div className="text-[11px] text-zinc-600 p-2">Import an article to recognize headings, references, tables, illustrations, and technical panels.</div>}
          </div>
          {metadata && <div className="m-2 p-2 bg-[#121214] border border-[#27272a] rounded text-[10px] text-zinc-500 space-y-1"><div className="text-zinc-300 font-semibold">Source preserved</div><div className="truncate">{metadata.sourceName}</div><div className="font-mono">{metadata.sourceRevisionId}</div>{metadata.unsupportedElements.length > 0 && <div className="text-amber-300">Unsupported: {metadata.unsupportedElements.join(', ')}</div>}</div>}
          {metadata?.sourceHtml && <details className="m-2 text-[10px] text-zinc-500"><summary className="cursor-pointer hover:text-zinc-300">View original source</summary><pre className="mt-1 whitespace-pre-wrap break-words max-h-52 overflow-auto bg-[#0e0e11] p-2 rounded">{metadata.sourceHtml}</pre></details>}
        </aside>
        <div className="flex-1 flex flex-col min-w-0">
          {notice && <div role="status" className="px-3 py-2 bg-amber-500/10 border-b border-amber-500/25 text-[11px] text-amber-300 flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 shrink-0" />{notice}</div>}
          <CanvasEngine
            rootNode={rootNode}
            tokens={tokens}
            viewport={viewport}
            selectedIds={selectedIds}
            zoom={zoom}
            pan={pan}
            showGrid={showGrid}
            snapEnabled={snapEnabled}
            onSelect={onSelect}
            onUpdateNode={onUpdateNode}
            onDropComponent={onDropComponent}
            onPanChange={onPanChange}
            onZoomChange={onZoomChange}
            onShortcutAction={onShortcutAction}
          />
        </div>
      </div>
    </div>
  );
};
