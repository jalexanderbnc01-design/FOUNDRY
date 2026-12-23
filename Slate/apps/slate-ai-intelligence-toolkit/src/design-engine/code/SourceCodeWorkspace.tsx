import React, { useState, useEffect, useMemo } from 'react';
import {
  FileCode,
  FolderOpen,
  Monitor,
  Tablet,
  Smartphone,
  RefreshCw,
  Terminal,
  Trash2,
  ArrowLeftRight,
  Download,
  Lock,
} from 'lucide-react';
import { DesignDocument, DesignNode, ViewportPreset } from '../types';
import { SourceCodeEngine } from './SourceCodeEngine';

interface SourceCodeWorkspaceProps {
  document: DesignDocument;
  activeRoot: DesignNode;
  viewport: ViewportPreset;
  onViewportChange: (v: ViewportPreset) => void;
  onSyncHtmlToRoot: (nextRoot: DesignNode) => void;
  onUpdateCustomCode: (css: string, js: string) => void;
  onExportHtml: () => void;
  onExportZip: () => void;
}

interface ConsoleEntry {
  id: string;
  level: 'log' | 'warn' | 'error';
  message: string;
  time: string;
}

export const SourceCodeWorkspace: React.FC<SourceCodeWorkspaceProps> = ({
  document: doc,
  activeRoot,
  viewport,
  onViewportChange,
  onSyncHtmlToRoot,
  onUpdateCustomCode,
  onExportHtml,
  onExportZip,
}) => {
  const compiledFiles = useMemo(
    () => SourceCodeEngine.compileProjectFiles(doc, activeRoot, viewport),
    [doc, activeRoot, viewport]
  );

  const [activeFile, setActiveFile] = useState<'index.html' | 'tokens.css' | 'styles.css' | 'app.js' | 'document.slate.json'>('index.html');
  const [draftHtml, setDraftHtml] = useState<string>(compiledFiles['index.html']);
  const [draftCss, setDraftCss] = useState<string>(doc.customCSS);
  const [draftJs, setDraftJs] = useState<string>(doc.customJS);
  const [previewKey, setPreviewKey] = useState<number>(0);
  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [isConsoleOpen, setIsConsoleOpen] = useState<boolean>(true);

  useEffect(() => {
    setDraftHtml(compiledFiles['index.html']);
  }, [compiledFiles]);

  useEffect(() => {
    setDraftCss(doc.customCSS);
    setDraftJs(doc.customJS);
  }, [doc.customCSS, doc.customJS]);

  // Listen to sandboxed iframe console postMessage events
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data && e.data.source === 'slate-design-sandbox') {
        setConsoleLogs(prev => [
          ...prev.slice(-49),
          {
            id: Math.random().toString(36).slice(2, 8),
            level: e.data.level || 'log',
            message: String(e.data.message || ''),
            time: new Date().toLocaleTimeString(),
          },
        ]);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const currentCode = useMemo(() => {
    if (activeFile === 'index.html') return draftHtml;
    if (activeFile === 'styles.css') return draftCss;
    if (activeFile === 'app.js') return draftJs;
    return compiledFiles[activeFile] || '';
  }, [activeFile, draftHtml, draftCss, draftJs, compiledFiles]);

  const handleCodeEdit = (val: string) => {
    if (activeFile === 'index.html') {
      setDraftHtml(val);
    } else if (activeFile === 'styles.css') {
      setDraftCss(val);
      onUpdateCustomCode(val, draftJs);
    } else if (activeFile === 'app.js') {
      setDraftJs(val);
      onUpdateCustomCode(draftCss, val);
    }
  };

  const handleSyncToVisual = () => {
    const parsed = SourceCodeEngine.parseHtmlIntoNode(draftHtml, activeRoot);
    onSyncHtmlToRoot(parsed);
    setPreviewKey(k => k + 1);
  };

  const sandboxSrcDoc = useMemo(
    () => SourceCodeEngine.buildSandboxedPreviewHtml(doc, activeRoot, viewport),
    [doc, activeRoot, viewport, previewKey]
  );

  const previewWidth = viewport === 'mobile' ? '375px' : viewport === 'tablet' ? '768px' : '100%';
  const lineCount = currentCode.split('\n').length;

  return (
    <div className="flex-1 flex flex-col bg-[#121214] overflow-hidden select-none">
      {/* Sub-toolbar */}
      <div className="h-10 bg-[#18181b] border-b border-[#27272a] px-3 flex items-center justify-between text-xs">
        <div className="flex items-center space-x-2">
          <span className="font-semibold text-zinc-200">Synchronized HTML / CSS / JS Studio</span>
          <span className="text-zinc-600">·</span>
          <button
            onClick={handleSyncToVisual}
            className="px-2.5 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 rounded flex items-center space-x-1.5 transition-colors cursor-pointer"
            title="Parse HTML changes back into Visual Document AST"
          >
            <ArrowLeftRight className="w-3 h-3" />
            <span>Sync HTML to Canvas</span>
          </button>
          <button
            onClick={() => setPreviewKey(k => k + 1)}
            className="px-2 py-1 bg-[#202024] hover:bg-[#27272a] text-zinc-300 border border-[#27272a] rounded flex items-center space-x-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Reload Sandbox</span>
          </button>
        </div>

        <div className="flex items-center space-x-2">
          <div className="flex bg-[#121214] border border-[#27272a] rounded p-0.5">
            {([
              { id: 'desktop', icon: Monitor, label: 'Desktop' },
              { id: 'tablet', icon: Tablet, label: 'Tablet (768px)' },
              { id: 'mobile', icon: Smartphone, label: 'Mobile (375px)' },
            ] as const).map(v => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  onClick={() => onViewportChange(v.id)}
                  className={`p-1 rounded cursor-pointer ${
                    viewport === v.id ? 'bg-amber-500/20 text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  title={v.label}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>

          <button
            onClick={onExportHtml}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] text-zinc-200 border border-[#27272a] rounded flex items-center space-x-1 cursor-pointer"
          >
            <Download className="w-3 h-3 text-amber-400" />
            <span>HTML</span>
          </button>
          <button
            onClick={onExportZip}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] text-zinc-200 border border-[#27272a] rounded flex items-center space-x-1 cursor-pointer"
          >
            <Download className="w-3 h-3 text-emerald-400" />
            <span>ZIP Bundle</span>
          </button>
        </div>
      </div>

      {/* Main Split: File Explorer + Code Editor | Isolated Sandbox Preview + Console */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Project File Explorer */}
        <div className="w-48 bg-[#141417] border-r border-[#27272a] flex flex-col">
          <div className="px-3 py-2 border-b border-[#27272a] flex items-center space-x-1.5 text-[11px] font-semibold text-zinc-400">
            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
            <span>Project Files</span>
          </div>
          <div className="p-1.5 space-y-0.5 flex-1 overflow-y-auto">
            {(['index.html', 'tokens.css', 'styles.css', 'app.js', 'document.slate.json'] as const).map(fname => {
              const isReadonly = fname === 'tokens.css' || fname === 'document.slate.json';
              return (
                <button
                  key={fname}
                  onClick={() => setActiveFile(fname)}
                  className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-mono flex items-center justify-between cursor-pointer ${
                    activeFile === fname
                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      : 'text-zinc-400 hover:bg-[#1c1c20] hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <span className="flex items-center space-x-1.5 truncate">
                    <FileCode className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{fname}</span>
                  </span>
                  {isReadonly && <Lock className="w-3 h-3 text-zinc-600 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Center Code Editor */}
        <div className="flex-1 flex flex-col border-r border-[#27272a] bg-[#0e0e11] overflow-hidden">
          <div className="h-8 bg-[#141417] border-b border-[#27272a] px-3 flex items-center justify-between text-[11px] font-mono text-zinc-400">
            <span>{activeFile}</span>
            <span className="tabular-nums">{lineCount} lines</span>
          </div>
          <div className="flex-1 flex overflow-auto relative font-mono text-xs leading-5">
            <div className="w-10 py-3 px-2 text-right text-zinc-600 bg-[#121214] border-r border-[#27272a] select-none shrink-0 tabular-nums">
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
            <textarea
              value={currentCode}
              readOnly={activeFile === 'tokens.css' || activeFile === 'document.slate.json'}
              onChange={e => handleCodeEdit(e.target.value)}
              spellCheck={false}
              className="flex-1 bg-transparent text-zinc-200 p-3 outline-none resize-none font-mono text-xs leading-5 whitespace-pre overflow-x-auto"
            />
          </div>
        </div>

        {/* Right Isolated Sandboxed Preview + Console */}
        <div className="w-[46%] flex flex-col bg-[#0d0d0f] overflow-hidden">
          <div className="h-8 bg-[#141417] border-b border-[#27272a] px-3 flex items-center justify-between text-[11px] font-mono text-zinc-400">
            <span>Isolated Sandbox Preview ({viewport})</span>
            <button
              onClick={() => setIsConsoleOpen(!isConsoleOpen)}
              className="flex items-center space-x-1 text-zinc-400 hover:text-amber-400 cursor-pointer"
            >
              <Terminal className="w-3 h-3" />
              <span>Console ({consoleLogs.length})</span>
            </button>
          </div>

          <div className="flex-1 overflow-auto p-4 flex justify-center bg-[#09090b]">
            <iframe
              key={previewKey}
              title="Slate Isolated Sandbox"
              sandbox="allow-scripts"
              srcDoc={sandboxSrcDoc}
              style={{ width: previewWidth }}
              className="h-full min-h-[420px] bg-[#121214] border border-[#27272a] rounded transition-all"
            />
          </div>

          {isConsoleOpen && (
            <div className="h-32 bg-[#121214] border-t border-[#27272a] flex flex-col">
              <div className="h-7 px-3 border-b border-[#27272a] flex items-center justify-between text-[10px] font-mono text-zinc-400">
                <span>Sandbox Runtime Console</span>
                <button
                  onClick={() => setConsoleLogs([])}
                  className="text-zinc-500 hover:text-zinc-200 flex items-center space-x-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1 font-mono text-[11px]">
                {consoleLogs.length === 0 ? (
                  <div className="text-zinc-600 px-1">No console messages captured.</div>
                ) : (
                  consoleLogs.map(entry => (
                    <div
                      key={entry.id}
                      className={`px-2 py-0.5 rounded flex items-start justify-between gap-2 ${
                        entry.level === 'error'
                          ? 'bg-red-950/30 text-red-300'
                          : entry.level === 'warn'
                          ? 'bg-amber-950/30 text-amber-300'
                          : 'text-zinc-300'
                      }`}
                    >
                      <span className="truncate">{entry.message}</span>
                      <span className="text-[10px] text-zinc-500 shrink-0 tabular-nums">{entry.time}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
