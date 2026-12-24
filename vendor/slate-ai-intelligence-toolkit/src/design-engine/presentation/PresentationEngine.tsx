import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Plus,
  Trash2,
  Copy,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Play,
  X,
  Download,
  FileText,
  Sparkles,
  LayoutTemplate,
  Maximize2,
  Minimize2,
  Grid3X3,
  RotateCcw,
} from 'lucide-react';
import {
  DesignDocument,
  DesignNode,
  SlideDocument,
  SlideMasterId,
} from '../types';
import { CanvasEngine } from '../canvas/CanvasEngine';
import { createSlideFromMaster, createTenSlidePitchDeckPreset } from '../model/DocumentModel';
import { ComponentRegistry } from '../registry/ComponentRegistry';
import { SourceCodeEngine } from '../code/SourceCodeEngine';

interface PresentationEngineProps {
  document: DesignDocument;
  selectedIds: string[];
  zoom: number;
  pan: { x: number; y: number };
  showGrid: boolean;
  snapEnabled: boolean;
  onSelect: (ids: string[]) => void;
  onUpdateSlideRoot: (slideId: string, updater: (node: DesignNode) => DesignNode) => void;
  onUpdateSlides: (slides: SlideDocument[], nextActiveId?: string) => void;
  onSetTheme: (theme: DesignDocument['deckTheme']) => void;
  onDropComponent: (componentType: string, targetParentId: string) => void;
  onPanChange: (next: { x: number; y: number }) => void;
  onZoomChange: (next: number) => void;
  onShortcutAction: (action: 'delete' | 'duplicate' | 'group' | 'undo' | 'redo') => void;
  onExportPptx: () => void;
  onExportRevealHtml: () => void;
}

const SLIDE_THEMES: Record<DesignDocument['deckTheme'], { bg: string; accent: string }> = {
  'Dark Graphite': { bg: '#121214', accent: '#f59e0b' },
  'Architectural Slate': { bg: '#0f172a', accent: '#38bdf8' },
  'Amber Contrast': { bg: '#18181b', accent: '#fbbf24' },
  'Editorial Light': { bg: '#f8fafc', accent: '#d97706' },
};

export const PresentationEngine: React.FC<PresentationEngineProps> = ({
  document: doc,
  selectedIds,
  zoom,
  pan,
  showGrid,
  snapEnabled,
  onSelect,
  onUpdateSlideRoot,
  onUpdateSlides,
  onSetTheme,
  onDropComponent,
  onPanChange,
  onZoomChange,
  onShortcutAction,
  onExportPptx,
  onExportRevealHtml,
}) => {
  const [isPresenting, setIsPresenting] = useState(false);
  const [showNotesInPlayback, setShowNotesInPlayback] = useState(true);
  const [showOverview, setShowOverview] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [slideTransitionKey, setSlideTransitionKey] = useState(0);
  const playbackRef = useRef<HTMLDivElement>(null);

  const activeIndex = Math.max(0, doc.slides.findIndex(s => s.id === doc.activeSlideId));
  const activeSlide = doc.slides[activeIndex] || doc.slides[0];

  const goToSlide = useCallback((idx: number) => {
    const clamped = Math.max(0, Math.min(doc.slides.length - 1, idx));
    onUpdateSlides(doc.slides, doc.slides[clamped].id);
    setSlideTransitionKey(k => k + 1);
  }, [doc.slides, onUpdateSlides]);

  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      playbackRef.current?.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }, []);

  const handleExitPresenting = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    setIsPresenting(false);
    setShowOverview(false);
  }, []);

  // Track native fullscreen state changes
  useEffect(() => {
    const onFsChange = () => setIsNativeFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keyboard navigation during Playback
  useEffect(() => {
    if (!isPresenting) return;
    const onKey = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'Escape':
          if (showOverview) { setShowOverview(false); return; }
          handleExitPresenting();
          return;
        case 'f': case 'F':
          handleToggleFullscreen();
          return;
        case 'o': case 'O':
          setShowOverview(v => !v);
          return;
        case 'Home':
          e.preventDefault();
          goToSlide(0);
          return;
        case 'End':
          e.preventDefault();
          goToSlide(doc.slides.length - 1);
          return;
        case 'ArrowRight': case ' ':
          e.preventDefault();
          if (!showOverview) goToSlide(activeIndex + 1);
          return;
        case 'ArrowLeft':
          e.preventDefault();
          if (!showOverview) goToSlide(activeIndex - 1);
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPresenting, activeIndex, doc.slides, showOverview, goToSlide, handleToggleFullscreen, handleExitPresenting]);

  const handleAddSlide = (masterId: SlideMasterId = 'two-column') => {
    const num = doc.slides.length + 1;
    const extra =
      masterId === 'metrics-chart'
        ? ComponentRegistry.createNode('chart')
        : masterId === 'architecture'
        ? ComponentRegistry.createNode('svg')
        : undefined;
    const created = createSlideFromMaster(
      num,
      `Slide ${num}: New Section`,
      'Editable subtitle synced to shared Slate Design Tokens',
      ['Primary supporting insight', 'Measurable architectural outcome', 'Direct integration contract'],
      masterId,
      'Speaker notes for this slide.',
      extra
    );
    onUpdateSlides([...doc.slides, created], created.id);
  };

  const handleDuplicateSlide = (slide: SlideDocument) => {
    const cloned: SlideDocument = {
      ...slide,
      id: `slide_${Math.random().toString(36).slice(2, 8)}`,
      title: `${slide.title} (Copy)`,
      rootNode: ComponentRegistry.rekeyNodeTree(slide.rootNode),
    };
    const idx = doc.slides.findIndex(s => s.id === slide.id);
    const next = [...doc.slides];
    next.splice(idx + 1, 0, cloned);
    onUpdateSlides(next, cloned.id);
  };

  const handleDeleteSlide = (slideId: string) => {
    if (doc.slides.length <= 1) return;
    const next = doc.slides.filter(s => s.id !== slideId);
    const fallback = next[Math.max(0, activeIndex - 1)];
    onUpdateSlides(next, fallback.id);
  };

  const handleMoveSlide = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= doc.slides.length) return;
    const next = [...doc.slides];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onUpdateSlides(next, item.id);
  };

  const handleUpdateNotes = (notes: string) => {
    const next = doc.slides.map(s => (s.id === activeSlide.id ? { ...s, notes } : s));
    onUpdateSlides(next, activeSlide.id);
  };

  const handleLoadTenSlidePreset = () => {
    const preset = createTenSlidePitchDeckPreset();
    onUpdateSlides(preset, preset[0].id);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#121214] overflow-hidden select-none">
      {/* Presentation Sub-Toolbar */}
      <div className="h-10 bg-[#18181b] border-b border-[#27272a] px-3 flex items-center justify-between text-xs">
        <div className="flex items-center space-x-2">
          <span className="font-semibold text-zinc-200">
            Slide {activeIndex + 1} / {doc.slides.length}
          </span>
          <span className="text-zinc-600">·</span>
          <button
            onClick={handleLoadTenSlidePreset}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-[#27272a] rounded text-zinc-200 flex items-center space-x-1 cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-amber-400" />
            <span>10-Slide Pitch Preset</span>
          </button>

          <select
            value={doc.deckTheme}
            onChange={e => onSetTheme(e.target.value as DesignDocument['deckTheme'])}
            className="bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-zinc-300 outline-none focus:border-amber-500 text-xs"
          >
            {Object.keys(SLIDE_THEMES).map(t => (
              <option key={t} value={t}>
                Theme: {t}
              </option>
            ))}
          </select>

          <div className="flex items-center space-x-1">
            <LayoutTemplate className="w-3.5 h-3.5 text-zinc-400" />
            <select
              value={activeSlide.masterId}
              onChange={e => {
                const nextMaster = e.target.value as SlideMasterId;
                const nextSlides = doc.slides.map(s =>
                  s.id === activeSlide.id ? { ...s, masterId: nextMaster } : s
                );
                onUpdateSlides(nextSlides, activeSlide.id);
              }}
              className="bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-zinc-300 outline-none focus:border-amber-500 text-xs"
            >
              <option value="title-hero">Master: Title Hero</option>
              <option value="two-column">Master: Two-Column Split</option>
              <option value="metrics-chart">Master: Metrics & Chart</option>
              <option value="architecture">Master: Architecture Diagram</option>
              <option value="closing-cta">Master: Closing CTA</option>
            </select>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => handleAddSlide('metrics-chart')}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-[#27272a] rounded text-zinc-200 flex items-center space-x-1 cursor-pointer"
          >
            <Plus className="w-3 h-3 text-amber-400" />
            <span>Add Slide</span>
          </button>
          <button
            onClick={onExportRevealHtml}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-[#27272a] rounded text-zinc-200 flex items-center space-x-1 cursor-pointer"
          >
            <Download className="w-3 h-3 text-zinc-400" />
            <span>HTML Deck</span>
          </button>
          <button
            onClick={onExportPptx}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-[#27272a] rounded text-zinc-200 flex items-center space-x-1 cursor-pointer"
          >
            <Download className="w-3 h-3 text-emerald-400" />
            <span>Export .PPTX</span>
          </button>
          <button
            onClick={() => setIsPresenting(true)}
            className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-zinc-950 font-semibold rounded flex items-center space-x-1 cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>Present</span>
          </button>
        </div>
      </div>

      {/* Main Presentation Split: Slide Thumbnails Strip + Editable Canvas + Speaker Notes */}
      <div className="flex-1 flex overflow-hidden">
        {/* Slide Navigator Strip */}
        <div className="w-56 bg-[#141417] border-r border-[#27272a] flex flex-col overflow-hidden">
          <div className="px-3 py-2 border-b border-[#27272a] flex items-center justify-between text-[11px] font-semibold text-zinc-400">
            <span>Slides ({doc.slides.length})</span>
            <button
              onClick={() => handleAddSlide('two-column')}
              className="text-amber-400 hover:text-amber-300 cursor-pointer"
              title="Add slide"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {doc.slides.map((slide, idx) => {
              const isActive = slide.id === activeSlide.id;
              return (
                <div
                  key={slide.id}
                  onClick={() => {
                    onUpdateSlides(doc.slides, slide.id);
                    onSelect([slide.rootNode.id]);
                  }}
                  className={`p-2 rounded border transition-colors cursor-pointer group ${
                    isActive
                      ? 'bg-amber-500/10 border-amber-500/40'
                      : 'bg-[#18181b] border-[#27272a] hover:border-zinc-600'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mb-1">
                    <span className={isActive ? 'text-amber-400 font-semibold' : ''}>
                      #{String(idx + 1).padStart(2, '0')} · {slide.masterId}
                    </span>
                    <div className="flex items-center space-x-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          handleMoveSlide(idx, -1);
                        }}
                        className="p-0.5 hover:text-zinc-100"
                        title="Move up"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          handleMoveSlide(idx, 1);
                        }}
                        className="p-0.5 hover:text-zinc-100"
                        title="Move down"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        onClick={e => {
                          e.stopPropagation();
                          handleDuplicateSlide(slide);
                        }}
                        className="p-0.5 hover:text-amber-400"
                        title="Duplicate slide"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      {doc.slides.length > 1 && (
                        <button
                          onClick={e => {
                            e.stopPropagation();
                            handleDeleteSlide(slide.id);
                          }}
                          className="p-0.5 hover:text-red-400"
                          title="Delete slide"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-xs font-medium text-zinc-200 truncate">{slide.title}</div>
                  <div className="text-[10px] text-zinc-500 truncate mt-0.5">
                    {slide.rootNode.children.length} root layers
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Center Shared Canvas Stage + Bottom Speaker Notes */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <CanvasEngine
            rootNode={activeSlide.rootNode}
            tokens={doc.tokens}
            viewport="slide"
            selectedIds={selectedIds}
            zoom={zoom}
            pan={pan}
            showGrid={showGrid}
            snapEnabled={snapEnabled}
            onSelect={onSelect}
            onUpdateNode={(nodeId, updater) => onUpdateSlideRoot(activeSlide.id, root => {
              const walk = (n: DesignNode): DesignNode =>
                n.id === nodeId ? updater(n) : { ...n, children: n.children.map(walk) };
              return walk(root);
            })}
            onDropComponent={onDropComponent}
            onPanChange={onPanChange}
            onZoomChange={onZoomChange}
            onShortcutAction={onShortcutAction}
          />

          {/* Speaker Notes Drawer */}
          <div className="h-24 bg-[#141417] border-t border-[#27272a] p-2.5 flex flex-col gap-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400">
              <span className="flex items-center space-x-1.5">
                <FileText className="w-3 h-3 text-amber-400" />
                <span>Speaker Notes — {activeSlide.title}</span>
              </span>
              <span>Included in HTML & .PPTX export</span>
            </div>
            <textarea
              value={activeSlide.notes}
              onChange={e => handleUpdateNotes(e.target.value)}
              placeholder="Write presenter notes for this slide..."
              className="flex-1 bg-[#121214] border border-[#27272a] rounded px-2.5 py-1.5 text-xs text-zinc-200 resize-none outline-none focus:border-amber-500"
            />
          </div>
        </div>
      </div>

      {/* Playback Modal — CSS fullscreen overlay; native fullscreen via F key or toolbar button */}
      {isPresenting && (
        <div ref={playbackRef} className="fixed inset-0 z-50 bg-[#09090b] flex flex-col">
          <style>{`@keyframes slideIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}`}</style>

          {/* Playback Toolbar */}
          <div className="h-11 px-4 bg-[#141417] border-b border-[#27272a] flex items-center justify-between text-xs flex-shrink-0">
            <div className="flex items-center space-x-3 font-mono text-zinc-300">
              <span className="text-amber-400 font-semibold">SLATE PRESENT</span>
              <span>Slide {activeIndex + 1} / {doc.slides.length}</span>
              <span className="text-zinc-600">·</span>
              <span className="text-zinc-500 hidden sm:inline">←/→ navigate · F fullscreen · O overview · Esc exit</span>
            </div>
            <div className="flex items-center space-x-1.5">
              <button
                onClick={() => goToSlide(0)}
                title="Restart (Home)"
                className="p-1.5 bg-[#202024] border border-[#27272a] rounded text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setShowOverview(v => !v)}
                title="Slide overview (O)"
                className={`p-1.5 border border-[#27272a] rounded cursor-pointer ${showOverview ? 'bg-amber-500/20 text-amber-400 border-amber-500/40' : 'bg-[#202024] text-zinc-400 hover:text-zinc-200'}`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setShowNotesInPlayback(!showNotesInPlayback)}
                title="Toggle speaker notes"
                className={`px-2.5 py-1 border border-[#27272a] rounded cursor-pointer text-xs ${showNotesInPlayback ? 'bg-amber-500/20 text-amber-400 border-amber-500/40' : 'bg-[#202024] text-zinc-400 hover:text-zinc-200'}`}
              >
                Notes
              </button>
              <button
                onClick={handleToggleFullscreen}
                title="Native fullscreen (F)"
                className="p-1.5 bg-[#202024] border border-[#27272a] rounded text-zinc-400 hover:text-zinc-200 cursor-pointer"
              >
                {isNativeFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={handleExitPresenting}
                title="Exit presentation (Esc)"
                className="p-1.5 bg-[#202024] border border-[#27272a] rounded text-zinc-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Slide Overview Grid */}
          {showOverview ? (
            <div className="flex-1 overflow-y-auto p-6 bg-[#0d0d0f]">
              <div className="max-w-5xl mx-auto">
                <p className="text-xs font-mono text-zinc-500 mb-4">SLIDE OVERVIEW — click to jump · O or Esc to close</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {doc.slides.map((slide, idx) => {
                    const isActive = slide.id === activeSlide.id;
                    return (
                      <button
                        key={slide.id}
                        onClick={() => { goToSlide(idx); setShowOverview(false); }}
                        className={`text-left rounded border p-3 transition-colors cursor-pointer ${
                          isActive
                            ? 'border-amber-500/60 bg-amber-500/10'
                            : 'border-[#27272a] bg-[#141417] hover:border-zinc-600'
                        }`}
                      >
                        <div className="aspect-video bg-[#09090b] rounded mb-2 flex items-center justify-center border border-[#1e1e22]">
                          <span className={`text-2xl font-bold font-mono ${isActive ? 'text-amber-400' : 'text-zinc-700'}`}>
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                        </div>
                        <div className="text-[11px] font-medium text-zinc-300 truncate">{slide.title}</div>
                        <div className="text-[10px] text-zinc-600 truncate mt-0.5">{slide.masterId}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* Slide Stage */
            <div className="flex-1 flex items-center justify-center p-6 overflow-hidden">
              <div className="w-full max-w-5xl aspect-video bg-[#121214] border border-[#27272a] rounded shadow-2xl overflow-hidden">
                <div
                  key={slideTransitionKey}
                  style={{ animation: 'slideIn 0.25s ease-out', width: '100%', height: '100%' }}
                >
                  <iframe
                    title="Playback Slide"
                    sandbox="allow-scripts"
                    srcDoc={SourceCodeEngine.buildSandboxedPreviewHtml(doc, activeSlide.rootNode, 'slide')}
                    className="w-full h-full border-0"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Speaker Notes */}
          {showNotesInPlayback && activeSlide.notes && !showOverview && (
            <div className="px-6 py-2.5 bg-[#141417] border-t border-[#27272a] text-xs text-zinc-300 max-w-5xl mx-auto w-full flex-shrink-0">
              <span className="text-amber-400 font-semibold mr-2">Notes:</span>
              {activeSlide.notes}
            </div>
          )}

          {/* Navigation Footer */}
          {!showOverview && (
            <div className="h-12 px-6 bg-[#141417] border-t border-[#27272a] flex items-center justify-between flex-shrink-0">
              <button
                disabled={activeIndex === 0}
                onClick={() => goToSlide(activeIndex - 1)}
                className="px-3 py-1 bg-[#202024] disabled:opacity-40 border border-[#27272a] rounded text-xs text-zinc-200 flex items-center space-x-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <div className="flex-1 mx-6 h-1 bg-[#27272a] rounded overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all duration-300"
                  style={{ width: `${((activeIndex + 1) / doc.slides.length) * 100}%` }}
                />
              </div>
              <button
                disabled={activeIndex === doc.slides.length - 1}
                onClick={() => goToSlide(activeIndex + 1)}
                className="px-3 py-1 bg-[#202024] disabled:opacity-40 border border-[#27272a] rounded text-xs text-zinc-200 flex items-center space-x-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
