import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Grid,
  Magnet,
  Monitor,
  Tablet,
  Smartphone,
  Sparkles,
  Download,
  Layers,
  Boxes,
  Code2,
  Presentation,
  Palette,
  LayoutTemplate,
  AppWindow,
  Globe,
  BarChart3,
  Component,
  ChevronDown,
  Save,
  Database,
  Archive,
  ShieldCheck,
  Activity,
  BookOpen,
} from 'lucide-react';
import {
  DesignDocument,
  DesignNode,
  DesignSnapshot,
  DesignTemplate,
  DesignTokens,
  SlideDocument,
  ViewportPreset,
  WorkspaceMode,
} from './types';
import {
  createApplicationPreset,
  createDashboardPreset,
  createDefaultDocument,
  createWebsitePreset,
  deleteNodesById,
  duplicateNodesById,
  findNodeById,
  groupNodesIntoContainer,
  insertChildNode,
  moveNodeOrder,
  ungroupContainerNode,
  updateNodeById,
} from './model/DocumentModel';
import { ComponentRegistry } from './registry/ComponentRegistry';
import { CanvasEngine } from './canvas/CanvasEngine';
import { LayerTreePanel } from './components/LayerTreePanel';
import { PropertiesInspector } from './components/PropertiesInspector';
import { ComponentPalette } from './components/ComponentPalette';
import { DesignSystemPanel } from './components/DesignSystemPanel';
import { TemplateManagerPanel } from './components/TemplateManagerPanel';
import { SourceCodeWorkspace } from './code/SourceCodeWorkspace';
import { PresentationEngine } from './presentation/PresentationEngine';
import { AIDesignModal } from './components/AIDesignModal';
import { AIEditModal } from './components/AIEditModal';
import { ResearchEvidenceModal } from './components/ResearchEvidenceModal';
import { KnowledgePersistenceModal } from './components/KnowledgePersistenceModal';
import { DocumentEvaluationModal } from './components/DocumentEvaluationModal';
import { ExecutionMonitoringModal } from './components/ExecutionMonitoringModal';
import { PublicationModal } from './components/PublicationModal';
import { DesignEditProposal } from './ai/DesignAIAdapter';
import { ExportServices } from './export/ExportServices';
import { DesignPersistenceProvider, PersistenceAdapter } from './persistence/PersistenceAdapter';
import { DesignAIAdapter } from './ai/DesignAIAdapter';
import { ArticleImportResult, createArticleMetadata, createArticleRoot } from './wiki/ArticleDocument';
import { WikiArticleWorkspace } from './wiki/WikiArticleWorkspace';

export interface SlateDesignEngineProps {
  initialWorkspace?: WorkspaceMode;
  moduleContext?: 'prototype-studio' | 'presentation-studio' | 'standalone';
  persistence?: DesignPersistenceProvider;
  onDocumentChange?: (doc: DesignDocument) => void;
}

const WORKSPACE_TABS: { id: WorkspaceMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'application', label: 'Application', icon: AppWindow },
  { id: 'website', label: 'Website', icon: Globe },
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'wiki', label: 'Article / Wiki', icon: BookOpen },
  { id: 'presentation', label: 'Presentation', icon: Presentation },
  { id: 'component', label: 'Component', icon: Component },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'design-system', label: 'Design System', icon: Palette },
  { id: 'source-code', label: 'Source Code', icon: Code2 },
];

export const SlateDesignEngine: React.FC<SlateDesignEngineProps> = ({
  initialWorkspace = 'application',
  persistence = PersistenceAdapter,
  onDocumentChange,
}) => {
  const [doc, setDoc] = useState<DesignDocument>(() => {
    const loaded = persistence.loadDocument();
    if (loaded) {
      return {
        ...loaded,
        workspace: loaded.workspace === 'wiki' && initialWorkspace === 'application'
          ? 'wiki'
          : initialWorkspace,
      };
    }
    return createDefaultDocument(initialWorkspace);
  });

  const [historyPast, setHistoryPast] = useState<DesignDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<DesignDocument[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewport, setViewport] = useState<ViewportPreset>(
    initialWorkspace === 'presentation' ? 'slide' : 'desktop'
  );
  const [zoom, setZoom] = useState<number>(85);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [snapEnabled, setSnapEnabled] = useState<boolean>(true);

  const [leftTab, setLeftTab] = useState<'layers' | 'components'>('layers');
  const [leftWidth, setLeftWidth] = useState<number>(248);
  const [rightWidth, setRightWidth] = useState<number>(288);
  const [registryTick, setRegistryTick] = useState<number>(0);
  const [snapshots, setSnapshots] = useState<DesignSnapshot[]>(() => persistence.listSnapshots());
  const [isAiModalOpen, setIsAiModalOpen] = useState<boolean>(false);
  const [isAiEditModalOpen, setIsAiEditModalOpen] = useState<boolean>(false);
  const [isResearchModalOpen, setIsResearchModalOpen] = useState<boolean>(false);
  const [isKnowledgeModalOpen, setIsKnowledgeModalOpen] = useState<boolean>(false);
  const [isEvaluationModalOpen, setIsEvaluationModalOpen] = useState<boolean>(false);
  const [isMonitoringModalOpen, setIsMonitoringModalOpen] = useState<boolean>(false);
  const [isPublicationModalOpen, setIsPublicationModalOpen] = useState<boolean>(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const resizingPanelRef = useRef<'left' | 'right' | null>(null);

  const showNotice = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(prev => (prev === msg ? null : prev)), 2600);
  }, []);

  // Auto-persist active document
  useEffect(() => {
    persistence.saveDocument(doc);
    onDocumentChange?.(doc);
  }, [doc, persistence, onDocumentChange]);

  // Update workspace when initialWorkspace prop changes from outer shell
  useEffect(() => {
    // A persisted Wiki document owns its mode across a Prototype reload. The
    // outer Prototype module defaults to Application, but must not erase a
    // deliberately restored/imported article workspace.
    setDoc(prev => (prev.workspace === 'wiki' && initialWorkspace === 'application'
      ? prev
      : { ...prev, workspace: initialWorkspace }));
    setViewport(initialWorkspace === 'presentation' ? 'slide' : 'desktop');
  }, [initialWorkspace]);

  // Resizable panel mouse handling
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!resizingPanelRef.current) return;
      if (resizingPanelRef.current === 'left') {
        setLeftWidth(w => Math.max(200, Math.min(380, w + e.movementX)));
      } else {
        setRightWidth(w => Math.max(240, Math.min(420, w - e.movementX)));
      }
    };
    const onUp = () => {
      resizingPanelRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  const commitDocumentChange = useCallback((updater: (current: DesignDocument) => DesignDocument) => {
    setDoc(prev => {
      persistence.saveRevision(prev);
      setHistoryPast(past => [...past.slice(-29), prev]);
      setHistoryFuture([]);
      const next = updater(prev);
      return { ...next, updatedAt: new Date().toISOString() };
    });
  }, [persistence]);

  const handleUndo = useCallback(() => {
    setHistoryPast(past => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture(fut => [doc, ...fut]);
      setDoc(previous);
      return past.slice(0, -1);
    });
  }, [doc]);

  const handleRedo = useCallback(() => {
    setHistoryFuture(fut => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setHistoryPast(past => [...past, doc]);
      setDoc(next);
      return fut.slice(1);
    });
  }, [doc]);

  // Active root depends on whether we are in Presentation workspace or standard HTML/App/Web/Dashboard workspace
  const activeSlide =
    doc.slides.find(s => s.id === doc.activeSlideId) || doc.slides[0];
  const activeRoot: DesignNode =
    doc.workspace === 'presentation' ? activeSlide.rootNode : doc.rootNode;

  const updateActiveRoot = useCallback(
    (updater: (root: DesignNode) => DesignNode) => {
      commitDocumentChange(curr => {
        if (curr.workspace === 'presentation') {
          return {
            ...curr,
            slides: curr.slides.map(s =>
              s.id === curr.activeSlideId ? { ...s, rootNode: updater(s.rootNode) } : s
            ),
          };
        }
        return { ...curr, rootNode: updater(curr.rootNode) };
      });
    },
    [commitDocumentChange]
  );

  const selectedNode: DesignNode | null =
    selectedIds.length > 0 ? findNodeById(activeRoot, selectedIds[0]) : null;

  const handleWorkspaceSwitch = (mode: WorkspaceMode) => {
    commitDocumentChange(curr => {
      let nextRoot = curr.rootNode;
      if (mode === 'website' && curr.rootNode.id === 'root_app') {
        nextRoot = createWebsitePreset();
      } else if (mode === 'dashboard' && curr.rootNode.id === 'root_app') {
        nextRoot = createDashboardPreset();
      } else if (mode === 'application' && curr.rootNode.id === 'root_web') {
        nextRoot = createApplicationPreset();
      }
      // Keep a source-backed Wiki article when the user temporarily visits
      // another Design Engine mode. Only create the starter article when no
      // Wiki document has been imported or authored yet.
      if (mode === 'wiki' && curr.workspace !== 'wiki' && !curr.wiki?.sourceHtml) {
        nextRoot = createArticleRoot();
        return { ...curr, name: 'Prototype Wiki Article', workspace: mode, rootNode: nextRoot, wiki: createArticleMetadata() };
      }
      return { ...curr, workspace: mode, rootNode: nextRoot };
    });
    setViewport(mode === 'presentation' ? 'slide' : 'desktop');
    setSelectedIds([]);
  };

  const handleInsertComponent = (componentId: string, explicitParentId?: string) => {
    const newNode = ComponentRegistry.createNode(componentId);
    const parentId = explicitParentId || (selectedNode && ['container', 'flex', 'grid', 'navbar', 'card', 'form'].includes(selectedNode.type) ? selectedNode.id : activeRoot.id);
    updateActiveRoot(root => insertChildNode(root, parentId, newNode));
    setSelectedIds([newNode.id]);
    showNotice(`Inserted ${newNode.name}`);
  };

  const handleShortcutAction = useCallback(
    (action: 'delete' | 'duplicate' | 'group' | 'undo' | 'redo') => {
      if (action === 'undo') return handleUndo();
      if (action === 'redo') return handleRedo();
      if (action === 'delete') {
        const deletable = selectedIds.filter(id => id !== activeRoot.id);
        if (deletable.length === 0) return;
        updateActiveRoot(root => deleteNodesById(root, deletable));
        setSelectedIds([activeRoot.id]);
      } else if (action === 'duplicate') {
        const dupable = selectedIds.filter(id => id !== activeRoot.id);
        if (dupable.length === 0) return;
        let created: string[] = [];
        updateActiveRoot(root => {
          const res = duplicateNodesById(root, dupable);
          created = res.newIds;
          return res.root;
        });
        if (created.length > 0) setSelectedIds(created);
      } else if (action === 'group') {
        let gId: string | null = null;
        updateActiveRoot(root => {
          const res = groupNodesIntoContainer(root, selectedIds);
          gId = res.groupId;
          return res.root;
        });
        if (gId) setSelectedIds([gId]);
      }
    },
    [selectedIds, activeRoot.id, updateActiveRoot, handleUndo, handleRedo]
  );

  const aiStatus = DesignAIAdapter.getStatus();
  const isCanvasWorkspace = ['application', 'website', 'dashboard', 'component'].includes(doc.workspace);
  const isArticleWorkspace = doc.workspace === 'wiki';

  return (
    <div className="flex-1 flex flex-col bg-[#121214] text-[#ededed] overflow-hidden relative select-none">
      {/* ================================================================= */}
      {/* TOP WORKSPACE & ENGINE TOOLBAR                                    */}
      {/* ================================================================= */}
      <div className="h-11 bg-[#18181b] border-b border-[#27272a] px-3 flex items-center justify-between gap-3 text-xs shrink-0">
        {/* 8 Core Workspaces Switcher */}
        <div className="flex items-center space-x-1 overflow-x-auto">
          {WORKSPACE_TABS.map(tab => {
            const Icon = tab.icon;
            const active = doc.workspace === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => handleWorkspaceSwitch(tab.id)}
                className={`px-2.5 py-1 rounded flex items-center space-x-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/35 font-semibold'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-[#202024] border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Canvas Controls & Global Actions */}
        <div className="flex items-center space-x-2 shrink-0">
          {/* Undo / Redo */}
          <div className="flex items-center bg-[#121214] border border-[#27272a] rounded p-0.5">
            <button
              onClick={handleUndo}
              disabled={historyPast.length === 0}
              className="p-1 text-zinc-300 hover:text-amber-400 disabled:opacity-30 cursor-pointer"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleRedo}
              disabled={historyFuture.length === 0}
              className="p-1 text-zinc-300 hover:text-amber-400 disabled:opacity-30 cursor-pointer"
              title="Redo (Ctrl+Shift+Z)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Responsive Breakpoints */}
          {isCanvasWorkspace && (
            <div className="flex items-center bg-[#121214] border border-[#27272a] rounded p-0.5">
              {([
                ['desktop', Monitor, 'Desktop (1120px)'],
                ['tablet', Tablet, 'Tablet (768px)'],
                ['mobile', Smartphone, 'Mobile (375px)'],
              ] as const).map(([vp, Icon, title]) => (
                <button
                  key={vp}
                  onClick={() => setViewport(vp)}
                  className={`p-1 rounded cursor-pointer ${
                    viewport === vp ? 'bg-amber-500/20 text-amber-400' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  title={title}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>
          )}

          {isArticleWorkspace && (
            <WikiArticleWorkspace
              document={doc}
              rootNode={activeRoot}
              tokens={doc.tokens}
              viewport={viewport}
              selectedIds={selectedIds}
              zoom={zoom}
              pan={pan}
              showGrid={showGrid}
              snapEnabled={snapEnabled}
              onSelect={setSelectedIds}
              onUpdateNode={(id, updater) => updateActiveRoot(root => updateNodeById(root, id, updater))}
              onDropComponent={(compType, targetParentId) => handleInsertComponent(compType, targetParentId)}
              onPanChange={setPan}
              onZoomChange={setZoom}
              onShortcutAction={handleShortcutAction}
              onImport={(result: ArticleImportResult) => {
                commitDocumentChange(curr => ({
                  ...curr,
                  name: result.metadata.sourceName.replace(/\.html?$/i, '') || 'Prototype Wiki Article',
                  workspace: 'wiki',
                  rootNode: result.root,
                  wiki: result.metadata,
                }));
                setSelectedIds([]);
              }}
            />
          )}

          {/* Grid, Snap, Zoom */}
          {(isCanvasWorkspace || doc.workspace === 'presentation') && (
            <div className="flex items-center space-x-1 bg-[#121214] border border-[#27272a] rounded px-1.5 py-0.5">
              <button
                onClick={() => setShowGrid(!showGrid)}
                className={`p-1 rounded cursor-pointer ${showGrid ? 'text-amber-400' : 'text-zinc-500'}`}
                title="Toggle Canvas Grid"
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setSnapEnabled(!snapEnabled)}
                className={`p-1 rounded cursor-pointer ${snapEnabled ? 'text-amber-400' : 'text-zinc-500'}`}
                title="Toggle Magnetic Snap Guides"
              >
                <Magnet className="w-3.5 h-3.5" />
              </button>
              <span className="text-zinc-700">|</span>
              <button
                onClick={() => setZoom(z => Math.max(30, z - 10))}
                className="p-0.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  setZoom(100);
                  setPan({ x: 0, y: 0 });
                }}
                className="text-[11px] font-mono tabular-nums text-zinc-300 px-1 cursor-pointer"
                title="Reset Zoom & Pan"
              >
                {zoom}%
              </button>
              <button
                onClick={() => setZoom(z => Math.min(200, z + 10))}
                className="p-0.5 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Ollama Copilot */}
          <button
            onClick={() => setIsAiModalOpen(true)}
            className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-zinc-950 font-semibold rounded flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Ollama Design AI</span>
            {aiStatus.isDemo && <span className="text-[9px] bg-zinc-950/20 px-1 rounded">Demo</span>}
          </button>
          <button
            onClick={() => setIsAiEditModalOpen(true)}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-amber-500/30 text-amber-300 rounded flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Preview a validated AI edit for the selected element or document"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>AI Edit</span>
          </button>
          <button
            onClick={() => setIsResearchModalOpen(true)}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-emerald-500/30 text-emerald-300 rounded flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Retrieve source-backed evidence and insert a research brief"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Research</span>
          </button>
          <button
            onClick={() => setIsKnowledgeModalOpen(true)}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-sky-500/30 text-sky-300 rounded flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Persist project, knowledge document, and revision checkpoints"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>Knowledge</span>
          </button>
          <button
            onClick={() => setIsEvaluationModalOpen(true)}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-violet-500/30 text-violet-300 rounded flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Run real governed evaluation against the current document"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Evaluate</span>
          </button>
          <button
            onClick={() => setIsMonitoringModalOpen(true)}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-cyan-500/30 text-cyan-300 rounded flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Inspect real Prototype execution records and Langfuse correlation"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Monitor</span>
          </button>
          <button
            onClick={() => setIsPublicationModalOpen(true)}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-emerald-500/30 text-emerald-300 rounded flex items-center space-x-1.5 cursor-pointer whitespace-nowrap shrink-0"
            title="Validate and publish the current Prototype document"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Publish</span>
          </button>

          {/* Snapshot Save */}
          <button
            onClick={() => {
              const updated = persistence.saveSnapshot(`${doc.workspace} Save`, doc);
              setSnapshots(updated);
              showNotice('Saved local snapshot checkpoint');
            }}
            className="p-1.5 bg-[#202024] hover:bg-[#27272a] border border-[#27272a] rounded text-zinc-300 cursor-pointer"
            title="Save Snapshot"
          >
            <Save className="w-3.5 h-3.5" />
          </button>

          {/* Export Dropdown */}
          <div className="relative">
            <button
              onClick={() => setIsExportMenuOpen(!isExportMenuOpen)}
              className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-[#27272a] text-zinc-200 rounded flex items-center space-x-1 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-amber-400" />
              <span>Export</span>
              <ChevronDown className="w-3 h-3 text-zinc-400" />
            </button>

            {isExportMenuOpen && (
              <div className="absolute right-0 mt-1 w-52 bg-[#18181b] border border-[#27272a] rounded shadow-2xl py-1 z-50 text-xs">
                <button
                  onClick={() => {
                    ExportServices.exportStandaloneHtml(doc, activeRoot, viewport);
                    setIsExportMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#202024] text-zinc-200 cursor-pointer"
                >
                  Standalone HTML (.html)
                </button>
                <button
                  onClick={() => {
                    ExportServices.exportProjectZip(doc, activeRoot, viewport);
                    setIsExportMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#202024] text-zinc-200 cursor-pointer"
                >
                  Multi-File Project (.zip)
                </button>
                <button
                  onClick={() => {
                    ExportServices.exportHtmlPresentation(doc);
                    setIsExportMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#202024] text-zinc-200 cursor-pointer"
                >
                  HTML Presentation Deck (.html)
                </button>
                <button
                  onClick={() => {
                    ExportServices.exportEditablePptx(doc);
                    setIsExportMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#202024] text-amber-300 font-medium cursor-pointer"
                >
                  <span>Editable PowerPoint (.pptx)</span>
                  {doc.workspace === 'presentation' && (
                    <span className="ml-2 text-[9px] font-mono font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">
                      PptxGenJS 4.0.1
                    </span>
                  )}
                </button>
                <button
                  onClick={() => {
                    ExportServices.exportDocumentJson(doc);
                    setIsExportMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-[#202024] text-zinc-400 border-t border-[#27272a] cursor-pointer"
                >
                  Document AST (.slate.json)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* MAIN ENGINE BODY                                                  */}
      {/* ================================================================= */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Resizable Panel: Layer Tree & Component Registry (shown on Canvas & Presentation workspaces) */}
        {(isCanvasWorkspace || isArticleWorkspace || doc.workspace === 'presentation') && (
          <>
            <aside
              style={{ width: `${leftWidth}px` }}
              className="bg-[#141417] border-r border-[#27272a] flex flex-col shrink-0 overflow-hidden"
            >
              <div className="flex border-b border-[#27272a] text-xs font-medium">
                <button
                  onClick={() => setLeftTab('layers')}
                  className={`flex-1 py-2 flex items-center justify-center space-x-1.5 border-b-2 cursor-pointer ${
                    leftTab === 'layers'
                      ? 'border-amber-500 text-amber-400 bg-amber-500/5'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Layers</span>
                </button>
                <button
                  onClick={() => setLeftTab('components')}
                  className={`flex-1 py-2 flex items-center justify-center space-x-1.5 border-b-2 cursor-pointer ${
                    leftTab === 'components'
                      ? 'border-amber-500 text-amber-400 bg-amber-500/5'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Boxes className="w-3.5 h-3.5" />
                  <span>Library</span>
                </button>
              </div>

              {leftTab === 'layers' ? (
                <LayerTreePanel
                  rootNode={activeRoot}
                  selectedIds={selectedIds}
                  onSelect={setSelectedIds}
                  onToggleVisible={id =>
                    updateActiveRoot(root =>
                      updateNodeById(root, id, n => ({ ...n, visible: !n.visible }))
                    )
                  }
                  onToggleLocked={id =>
                    updateActiveRoot(root =>
                      updateNodeById(root, id, n => ({ ...n, locked: !n.locked }))
                    )
                  }
                  onRename={(id, name) =>
                    updateActiveRoot(root =>
                      updateNodeById(root, id, n => ({ ...n, name }))
                    )
                  }
                  onMoveOrder={(id, dir) =>
                    updateActiveRoot(root => moveNodeOrder(root, id, dir))
                  }
                  onDuplicate={ids => {
                    const dupable = ids.filter(id => id !== activeRoot.id);
                    if (dupable.length === 0) return;
                    updateActiveRoot(root => duplicateNodesById(root, dupable).root);
                  }}
                  onDelete={ids => {
                    const deletable = ids.filter(id => id !== activeRoot.id);
                    if (deletable.length === 0) return;
                    updateActiveRoot(root => deleteNodesById(root, deletable));
                    setSelectedIds([activeRoot.id]);
                  }}
                  onGroup={() => handleShortcutAction('group')}
                  onUngroup={() => {
                    if (selectedIds.length === 1) {
                      updateActiveRoot(root => ungroupContainerNode(root, selectedIds[0]));
                    }
                  }}
                />
              ) : (
                <ComponentPalette
                  selectedNode={selectedNode}
                  onInsertComponent={id => handleInsertComponent(id)}
                  onRegistryUpdated={() => {
                    setRegistryTick(t => t + 1);
                    showNotice('Custom component published to Component Registry');
                  }}
                  refreshTick={registryTick}
                />
              )}
            </aside>

            {/* Left Resize Handle */}
            <div
              onMouseDown={() => {
                resizingPanelRef.current = 'left';
              }}
              className="w-1 bg-transparent hover:bg-amber-500/50 cursor-col-resize shrink-0 transition-colors"
            />
          </>
        )}

        {/* Center Workspace Viewport */}
        <div className="flex-1 flex flex-col overflow-hidden min-w-0">
          {isCanvasWorkspace && (
            <CanvasEngine
              rootNode={activeRoot}
              tokens={doc.tokens}
              viewport={viewport}
              selectedIds={selectedIds}
              zoom={zoom}
              pan={pan}
              showGrid={showGrid}
              snapEnabled={snapEnabled}
              onSelect={setSelectedIds}
              onUpdateNode={(id, updater) =>
                updateActiveRoot(root => updateNodeById(root, id, updater))
              }
              onDropComponent={(compType, targetParentId) =>
                handleInsertComponent(compType, targetParentId)
              }
              onPanChange={setPan}
              onZoomChange={setZoom}
              onShortcutAction={handleShortcutAction}
            />
          )}

          {doc.workspace === 'presentation' && (
            <PresentationEngine
              document={doc}
              selectedIds={selectedIds}
              zoom={zoom}
              pan={pan}
              showGrid={showGrid}
              snapEnabled={snapEnabled}
              onSelect={setSelectedIds}
              onUpdateSlideRoot={(slideId, updater) =>
                commitDocumentChange(curr => ({
                  ...curr,
                  slides: curr.slides.map(s =>
                    s.id === slideId ? { ...s, rootNode: updater(s.rootNode) } : s
                  ),
                }))
              }
              onUpdateSlides={(slides, nextActiveId) =>
                commitDocumentChange(curr => ({
                  ...curr,
                  slides,
                  activeSlideId: nextActiveId || slides[0]?.id || curr.activeSlideId,
                }))
              }
              onSetTheme={theme =>
                commitDocumentChange(curr => ({ ...curr, deckTheme: theme }))
              }
              onDropComponent={(compType, targetParentId) =>
                handleInsertComponent(compType, targetParentId)
              }
              onPanChange={setPan}
              onZoomChange={setZoom}
              onShortcutAction={handleShortcutAction}
              onExportPptx={() => {
                ExportServices.exportEditablePptx(doc);
                showNotice('Exported editable PowerPoint (.pptx)');
              }}
              onExportRevealHtml={() => {
                ExportServices.exportHtmlPresentation(doc);
                showNotice('Exported standalone HTML presentation');
              }}
            />
          )}

          {doc.workspace === 'design-system' && (
            <DesignSystemPanel
              tokens={doc.tokens}
              onUpdateTokens={(nextTokens: DesignTokens) =>
                commitDocumentChange(curr => ({ ...curr, tokens: nextTokens }))
              }
              onAiTuneTokens={() => setIsAiModalOpen(true)}
            />
          )}

          {doc.workspace === 'templates' && (
            <TemplateManagerPanel
              snapshots={snapshots}
              onApplyTemplate={(tpl: DesignTemplate) => {
                commitDocumentChange(curr => ({
                  ...curr,
                  workspace: tpl.workspace,
                  rootNode: tpl.createRoot(),
                  slides: tpl.createSlides ? tpl.createSlides() : curr.slides,
                }));
                setSelectedIds([]);
                showNotice(`Loaded template: ${tpl.name}`);
              }}
              onSaveSnapshot={name => {
                const next = persistence.saveSnapshot(name, doc);
                setSnapshots(next);
                showNotice(`Snapshot "${name}" saved`);
              }}
              onRestoreSnapshot={snap => {
                setDoc(snap.document);
                showNotice(`Restored snapshot: ${snap.name}`);
              }}
              onDeleteSnapshot={id => setSnapshots(persistence.deleteSnapshot(id))}
            />
          )}

          {doc.workspace === 'source-code' && (
            <SourceCodeWorkspace
              document={doc}
              activeRoot={activeRoot}
              viewport={viewport}
              onViewportChange={setViewport}
              onSyncHtmlToRoot={nextRoot => {
                updateActiveRoot(() => nextRoot);
                showNotice('Synchronized HTML changes back into Visual Document AST');
              }}
              onUpdateCustomCode={(customCSS, customJS) =>
                commitDocumentChange(curr => ({ ...curr, customCSS, customJS }))
              }
              onExportHtml={() => ExportServices.exportStandaloneHtml(doc, activeRoot, viewport)}
              onExportZip={() => ExportServices.exportProjectZip(doc, activeRoot, viewport)}
            />
          )}
        </div>

        {/* Right Resizable Panel: Properties Inspector */}
        {(isCanvasWorkspace || isArticleWorkspace || doc.workspace === 'presentation') && (
          <>
            <div
              onMouseDown={() => {
                resizingPanelRef.current = 'right';
              }}
              className="w-1 bg-transparent hover:bg-amber-500/50 cursor-col-resize shrink-0 transition-colors"
            />
            <aside
              style={{ width: `${rightWidth}px` }}
              className="bg-[#141417] border-l border-[#27272a] flex flex-col shrink-0 overflow-hidden"
            >
              <div className="px-3 py-2 border-b border-[#27272a] text-[11px] font-semibold text-zinc-400 flex items-center justify-between">
                <span>Properties Inspector</span>
                <span className="font-mono text-[10px] text-amber-400 uppercase">{viewport}</span>
              </div>
              <PropertiesInspector
                selectedNode={selectedNode}
                selectedCount={selectedIds.length}
                tokens={doc.tokens}
                viewport={viewport}
                onUpdateNode={(id, updater) =>
                  updateActiveRoot(root => updateNodeById(root, id, updater))
                }
              />
            </aside>
          </>
        )}
      </div>

      {/* Ollama Design AI Copilot Modal */}
      <AIDesignModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        activeRoot={activeRoot}
        tokens={doc.tokens}
        onInsertGeneratedNode={node => {
          updateActiveRoot(root => insertChildNode(root, activeRoot.id, node));
          setSelectedIds([node.id]);
          showNotice('Inserted editable AI-generated AST node');
        }}
        onApplyTokens={tokens => {
          commitDocumentChange(curr => ({ ...curr, tokens }));
          showNotice('Updated design tokens across workspace');
        }}
        onApplySlides={(slides: SlideDocument[]) => {
          commitDocumentChange(curr => ({
            ...curr,
            workspace: 'presentation',
            slides,
            activeSlideId: slides[0]?.id || curr.activeSlideId,
          }));
          setViewport('slide');
          showNotice(`Generated ${slides.length} editable slides`);
        }}
        onSelectIssueNode={nodeId => {
          setSelectedIds([nodeId]);
        }}
      />

      <AIEditModal
        isOpen={isAiEditModalOpen}
        target={selectedNode || activeRoot}
        documentRoot={activeRoot}
        onClose={() => setIsAiEditModalOpen(false)}
        onApply={(proposal: DesignEditProposal) => {
          if (proposal.operation === 'remove') {
            if (proposal.targetId === activeRoot.id) {
              showNotice('The document root cannot be removed');
              return;
            }
            updateActiveRoot(root => deleteNodesById(root, [proposal.targetId]));
          } else if (proposal.operation === 'add_child' && proposal.node) {
            updateActiveRoot(root => insertChildNode(root, proposal.targetId, proposal.node!));
            setSelectedIds([proposal.node.id]);
          } else if (proposal.changes) {
            updateActiveRoot(root => updateNodeById(root, proposal.targetId, node => ({
              ...node,
              ...(proposal.changes?.name !== undefined ? { name: proposal.changes.name } : {}),
              ...(proposal.changes?.type !== undefined ? { type: proposal.changes.type } : {}),
              ...(proposal.changes?.style ? { style: { ...node.style, ...proposal.changes.style } } : {}),
              ...(proposal.changes?.props ? { props: { ...node.props, ...proposal.changes.props } } : {}),
            })));
          }
          setIsAiEditModalOpen(false);
          showNotice('Validated AI edit applied; use Undo to restore the previous document');
        }}
      />

      <ResearchEvidenceModal
        isOpen={isResearchModalOpen}
        persistence={persistence}
        documentId={doc.id}
        onClose={() => setIsResearchModalOpen(false)}
        onInsert={node => {
          updateActiveRoot(root => insertChildNode(root, activeRoot.id, node));
          setSelectedIds([node.id]);
          setIsResearchModalOpen(false);
          showNotice('Inserted source-supported research brief');
        }}
      />

      <KnowledgePersistenceModal
        isOpen={isKnowledgeModalOpen}
        doc={doc}
        persistence={persistence}
        onClose={() => setIsKnowledgeModalOpen(false)}
        onRestore={restored => {
          commitDocumentChange(() => restored);
          setIsKnowledgeModalOpen(false);
          showNotice('Restored persisted document revision');
        }}
      />

      <DocumentEvaluationModal
        isOpen={isEvaluationModalOpen}
        doc={doc}
        persistence={persistence}
        onClose={() => setIsEvaluationModalOpen(false)}
      />

      <ExecutionMonitoringModal
        isOpen={isMonitoringModalOpen}
        doc={doc}
        persistence={persistence}
        onClose={() => setIsMonitoringModalOpen(false)}
      />

      <PublicationModal
        isOpen={isPublicationModalOpen}
        doc={doc}
        activeRoot={activeRoot}
        viewport={viewport}
        onClose={() => setIsPublicationModalOpen(false)}
      />

      {/* Non-intrusive Status Toast */}
      {toast && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#18181b] border border-amber-500/40 text-amber-300 text-xs px-3.5 py-1.5 rounded shadow-xl z-50">
          {toast}
        </div>
      )}
    </div>
  );
};
