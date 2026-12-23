import React, { useRef, useState } from 'react';
import { X, Sparkles, RefreshCw, AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import {
  DesignAnalysisIssue,
  DesignNode,
  DesignTokens,
  SlideDocument,
} from '../types';
import { DesignAIAdapter } from '../ai/DesignAIAdapter';
import { AIProviderAdapter } from '../../adapters/AIProviderAdapter';

interface AIDesignModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeRoot: DesignNode;
  tokens: DesignTokens;
  onInsertGeneratedNode: (node: DesignNode) => void;
  onApplyTokens: (tokens: DesignTokens) => void;
  onApplySlides: (slides: SlideDocument[]) => void;
  onSelectIssueNode: (nodeId: string) => void;
}

export const AIDesignModal: React.FC<AIDesignModalProps> = ({
  isOpen,
  onClose,
  activeRoot,
  tokens,
  onInsertGeneratedNode,
  onApplyTokens,
  onApplySlides,
  onSelectIssueNode,
}) => {
  const [task, setTask] = useState<'layout' | 'component' | 'tokens' | 'presentation' | 'analyze'>('layout');
  const [prompt, setPrompt] = useState('Build an analytics telemetry section with a performance bar chart and active node table');
  const [isRunning, setIsRunning] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const [issues, setIssues] = useState<DesignAnalysisIssue[]>([]);
  const runningRef = useRef(false);

  if (!isOpen) return null;

  const status = DesignAIAdapter.getStatus();

  const handleRun = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setIsRunning(true);
    setStatusNote(null);
    setErrorNote(null);
    try {
      if (task === 'layout') {
        const res = await DesignAIAdapter.generateLayout(prompt);
        onInsertGeneratedNode(res.node);
        setStatusNote(res.summary);
      } else if (task === 'component') {
        const res = await DesignAIAdapter.generateComponent(prompt);
        onInsertGeneratedNode(res.node);
        setStatusNote(res.summary);
      } else if (task === 'tokens') {
        const res = await DesignAIAdapter.generateTokens(prompt, tokens);
        onApplyTokens(res.tokens);
        setStatusNote(res.summary);
      } else if (task === 'presentation') {
        const res = await DesignAIAdapter.generatePresentation(prompt, 10);
        onApplySlides(res.slides);
        setStatusNote(res.summary);
      } else if (task === 'analyze') {
        const res = await DesignAIAdapter.analyzeDesign(activeRoot, tokens);
        setIssues(res.issues);
        setStatusNote(res.summary);
      }
    } catch (error: any) {
      const message = String(error?.message || '');
      setErrorNote(error?.name === 'AbortError' || /aborted|cancelled/i.test(message) ? 'Generation cancelled; no simulated AST was inserted.' : (message || 'Prototype generation failed.'));
    } finally {
      runningRef.current = false;
      setIsRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none">
      <div className="bg-[#18181b] border border-[#27272a] w-full max-w-2xl rounded-md shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-4 py-3 bg-[#141417] border-b border-[#27272a] flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-zinc-100">Ollama Design Copilot</h3>
            <span className="text-[10px] font-mono text-zinc-400">
              {status.model} · {status.endpoint}
            </span>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-200 p-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Explicit Demonstration Banner when local Ollama unreachable */}
        {status.isDemo && status.mode === 'demo' && (
          <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/25 flex items-center space-x-2 text-xs text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Demonstration Mode active (hosted preview cannot reach local 127.0.0.1:11434 unless Direct Local CORS is configured). Generated nodes remain 100% editable in the Design Engine.
            </span>
          </div>
        )}
        {!status.connected && status.mode !== 'demo' && (
          <div className="px-4 py-2 bg-red-500/10 border-b border-red-500/25 flex items-center space-x-2 text-xs text-red-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Ollama provider unavailable. No simulated AST will be inserted; restore the configured provider and retry.</span>
          </div>
        )}

        <div className="p-4 space-y-4 overflow-y-auto flex-1">
          {/* Task Selector */}
          <div className="grid grid-cols-5 gap-1.5 text-xs">
            {([
              ['layout', 'Layout'],
              ['component', 'Component'],
              ['tokens', 'Design Tokens'],
              ['presentation', '10-Slide Deck'],
              ['analyze', 'Analyze & Debug'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTask(id)}
                className={`py-1.5 px-2 rounded border text-center cursor-pointer transition-colors ${
                  task === id
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 font-semibold'
                    : 'bg-[#121214] border-[#27272a] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {task !== 'analyze' && (
            <div className="space-y-1.5">
              <label className="text-xs text-zinc-400">Design Specification Prompt</label>
              <textarea
                rows={3}
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                className="w-full bg-[#121214] border border-[#27272a] rounded p-2.5 text-xs text-zinc-200 outline-none focus:border-amber-500"
              />
            </div>
          )}

          {statusNote && (
            <div className="px-3 py-2 bg-[#121214] border border-[#27272a] rounded text-xs text-emerald-300 flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusNote}</span>
            </div>
          )}

          {errorNote && (
            <div className="px-3 py-2 bg-red-500/10 border border-red-500/30 rounded text-xs text-red-300 flex items-center space-x-2" role="alert">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorNote}</span>
            </div>
          )}

          {/* Design Analysis Findings */}
          {task === 'analyze' && issues.length > 0 && (
            <div className="space-y-2">
              {issues.map(issue => (
                <div
                  key={issue.id}
                  onClick={() => {
                    if (issue.nodeId) {
                      onSelectIssueNode(issue.nodeId);
                      onClose();
                    }
                  }}
                  className="p-3 bg-[#121214] border border-[#27272a] hover:border-amber-500/40 rounded space-y-1 cursor-pointer"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-200 flex items-center space-x-1.5">
                      {issue.severity === 'error' ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                      ) : issue.severity === 'warning' ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                      ) : (
                        <Info className="w-3.5 h-3.5 text-zinc-400" />
                      )}
                      <span>{issue.title}</span>
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500 uppercase">{issue.category}</span>
                  </div>
                  <p className="text-xs text-zinc-400">{issue.detail}</p>
                  <p className="text-[11px] text-amber-400/90">Fix: {issue.fixHint}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-3 bg-[#141417] border-t border-[#27272a] flex justify-end space-x-2">
          <button
            onClick={() => {
              if (isRunning) AIProviderAdapter.cancelActiveRequests();
              onClose();
            }}
            className="px-3 py-1.5 bg-[#202024] border border-[#27272a] rounded text-xs text-zinc-300 cursor-pointer"
          >
            Close
          </button>
          <button
            onClick={handleRun}
            disabled={isRunning}
            className="px-4 py-1.5 bg-amber-500 hover:bg-amber-600 text-zinc-950 font-semibold rounded text-xs flex items-center space-x-1.5 cursor-pointer"
          >
            {isRunning ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{isRunning ? 'Synthesizing...' : task === 'analyze' ? 'Run Audit' : 'Generate Editable AST'}</span>
          </button>
          {isRunning && <button
            onClick={() => AIProviderAdapter.cancelActiveRequests()}
            className="px-3 py-1.5 bg-red-500/15 border border-red-500/40 text-red-300 rounded text-xs cursor-pointer"
          >Cancel generation</button>}
        </div>
      </div>
    </div>
  );
};
