import React, { useCallback, useEffect, useState } from 'react';
import type { DesignDocument, DesignNode } from '../../../../Slate/apps/slate-ai-intelligence-toolkit/src/design-engine/types';
import { PresentationEngine } from '../../../../Slate/apps/slate-ai-intelligence-toolkit/src/design-engine/presentation/PresentationEngine';
import {
  deleteNodesById,
  duplicateNodesById,
  groupNodesIntoContainer,
  insertChildNode,
} from '../../../../Slate/apps/slate-ai-intelligence-toolkit/src/design-engine/model/DocumentModel';
import { ComponentRegistry } from '../../../../Slate/apps/slate-ai-intelligence-toolkit/src/design-engine/registry/ComponentRegistry';
import {
  foundryToolkitPanelManager,
  PresentationConflictError,
  PresentationSession,
} from '../../services/adapters/FoundryToolkitPanelManager';

const HISTORY_LIMIT = 50;

interface EditState {
  doc: DesignDocument;
  past: DesignDocument[];
  future: DesignDocument[];
}

interface EmbeddedPresentationEditorProps {
  presentationId: string;
  onClose: () => void;
}

export const EmbeddedPresentationEditor: React.FC<EmbeddedPresentationEditorProps> = ({ presentationId, onClose }) => {
  const [session, setSession] = useState<PresentationSession | null>(null);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState<'load' | 'save' | 'export' | null>('load');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  const loadLatest = useCallback(async () => {
    setBusy('load');
    setLoadError(null);
    setConflict(null);
    try {
      const { session: opened, document } = await foundryToolkitPanelManager.openPresentation(presentationId);
      setSession(opened);
      setEdit({ doc: document, past: [], future: [] });
      setDirty(false);
      setSelectedIds([]);
      setStatus(`Revision ${opened.revision}`);
    } catch (err: any) {
      setLoadError(err?.message || 'Could not open presentation.');
    } finally {
      setBusy(null);
    }
  }, [presentationId]);

  useEffect(() => {
    void loadLatest();
  }, [loadLatest]);

  useEffect(() => {
    if (!session) return;
    const sessionId = session.sessionId;
    return () => foundryToolkitPanelManager.closeSession(sessionId);
  }, [session]);

  const applyEdit = useCallback((transform: (doc: DesignDocument) => DesignDocument) => {
    setEdit((state) => {
      if (!state) return state;
      const next = transform(state.doc);
      if (next === state.doc) return state;
      return { doc: next, past: [...state.past.slice(-(HISTORY_LIMIT - 1)), state.doc], future: [] };
    });
    setDirty(true);
  }, []);

  const undo = useCallback(() => {
    setEdit((state) => {
      if (!state || state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return { doc: previous, past: state.past.slice(0, -1), future: [state.doc, ...state.future] };
    });
    setDirty(true);
  }, []);

  const redo = useCallback(() => {
    setEdit((state) => {
      if (!state || state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return { doc: next, past: [...state.past, state.doc], future: rest };
    });
    setDirty(true);
  }, []);

  const mapActiveRoot = (doc: DesignDocument, mapper: (root: DesignNode) => DesignNode): DesignDocument => ({
    ...doc,
    slides: doc.slides.map((slide) =>
      slide.id === doc.activeSlideId ? { ...slide, rootNode: mapper(slide.rootNode) } : slide
    ),
  });

  const handleShortcutAction = (action: 'delete' | 'duplicate' | 'group' | 'undo' | 'redo') => {
    if (action === 'undo') return undo();
    if (action === 'redo') return redo();
    if (!edit || selectedIds.length === 0) return;
    const activeSlide = edit.doc.slides.find((slide) => slide.id === edit.doc.activeSlideId);
    if (!activeSlide) return;
    if (action === 'delete') {
      const nextRoot = deleteNodesById(activeSlide.rootNode, selectedIds);
      applyEdit((doc) => mapActiveRoot(doc, () => nextRoot));
      setSelectedIds([]);
    } else if (action === 'duplicate') {
      const result = duplicateNodesById(activeSlide.rootNode, selectedIds);
      applyEdit((doc) => mapActiveRoot(doc, () => result.root));
      setSelectedIds(result.newIds);
    } else if (action === 'group') {
      const result = groupNodesIntoContainer(activeSlide.rootNode, selectedIds);
      applyEdit((doc) => mapActiveRoot(doc, () => result.root));
      setSelectedIds([result.groupId]);
    }
  };

  const save = async (): Promise<boolean> => {
    if (!session || !edit) return false;
    setBusy('save');
    setActionError(null);
    setConflict(null);
    try {
      const saved = await foundryToolkitPanelManager.savePresentation(session.sessionId, edit.doc);
      setSession(saved);
      setDirty(false);
      setStatus(`Saved revision ${saved.revision}`);
      return true;
    } catch (err: any) {
      if (err instanceof PresentationConflictError) {
        setConflict(err.message);
      } else {
        setActionError(err?.message || 'Save failed.');
      }
      return false;
    } finally {
      setBusy(null);
    }
  };

  const reloadLatest = () => {
    if (dirty && !window.confirm('Reload the latest saved version? Unsaved edits in this editor will be discarded.')) return;
    void loadLatest();
  };

  const exportPptx = async () => {
    if (!session || !edit) return;
    if (dirty) {
      const saved = await save();
      if (!saved) return;
    }
    setBusy('export');
    setActionError(null);
    try {
      const path = await foundryToolkitPanelManager.exportPptx(session.presentationId);
      setSaveNotice(`PPTX saved to ${path}`);
    } catch (err: any) {
      setActionError(err?.message || 'PowerPoint export failed.');
    } finally {
      setBusy(null);
    }
  };

  const exportHtml = async () => {
    if (!session || !edit) return;
    setActionError(null);
    try {
      const path = await foundryToolkitPanelManager.exportHtml(session.presentationId, edit.doc);
      setSaveNotice(`HTML saved to ${path}`);
    } catch (err: any) {
      setActionError(err?.message || 'HTML export failed.');
    }
  };

  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-xs text-rose-300">
        <div>{loadError}</div>
        <button onClick={onClose} className="rounded bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700">Back</button>
      </div>
    );
  }

  if (!edit) {
    return <div className="flex h-full items-center justify-center text-xs text-slate-400">Opening presentation…</div>;
  }

  const buttonClass = 'rounded px-2 py-1 text-[10px] font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 disabled:opacity-40';

  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-800 pb-1">
        <div className="mr-auto truncate text-[11px] font-semibold text-cyan-300">{edit.doc.name}</div>
        <button className={buttonClass} onClick={undo} disabled={edit.past.length === 0}>Undo</button>
        <button className={buttonClass} onClick={redo} disabled={edit.future.length === 0}>Redo</button>
        <button className={buttonClass} onClick={() => void save()} disabled={!dirty || busy !== null}>
          {busy === 'save' ? 'Saving…' : 'Save'}
        </button>
        <button className={buttonClass} onClick={() => void exportPptx()} disabled={busy !== null}>PPTX</button>
        <button className={buttonClass} onClick={() => void exportHtml()} disabled={busy !== null}>HTML</button>
        <button className={buttonClass} onClick={onClose}>Close</button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
        <span>{dirty ? 'Unsaved changes' : status}</span>
      </div>

      {conflict && (
        <div className="flex items-center gap-2 rounded border border-amber-600/50 bg-amber-950/40 p-1.5 text-[10px] text-amber-200">
          <span className="flex-1">{conflict}</span>
          <button className={buttonClass} onClick={reloadLatest}>Reload latest</button>
        </div>
      )}
      {saveNotice && (
        <div className="rounded border border-emerald-600/40 bg-emerald-950/30 p-1.5 text-[10px] text-emerald-200">{saveNotice}</div>
      )}
      {actionError && (
        <div className="rounded border border-rose-600/50 bg-rose-950/40 p-1.5 text-[10px] text-rose-200">{actionError}</div>
      )}

      <div className="min-h-0 flex-1 overflow-hidden rounded border border-slate-800">
        <PresentationEngine
          document={edit.doc}
          selectedIds={selectedIds}
          zoom={zoom}
          pan={pan}
          showGrid={false}
          snapEnabled={false}
          onSelect={setSelectedIds}
          onUpdateSlideRoot={(slideId, updater) =>
            applyEdit((doc) => ({
              ...doc,
              slides: doc.slides.map((slide) =>
                slide.id === slideId ? { ...slide, rootNode: updater(slide.rootNode) } : slide
              ),
            }))
          }
          onUpdateSlides={(slides, nextActiveId) =>
            applyEdit((doc) => ({ ...doc, slides, activeSlideId: nextActiveId ?? doc.activeSlideId }))
          }
          onSetTheme={(theme) => applyEdit((doc) => ({ ...doc, deckTheme: theme }))}
          onDropComponent={(componentType, targetParentId) =>
            applyEdit((doc) =>
              mapActiveRoot(doc, (root) => insertChildNode(root, targetParentId, ComponentRegistry.createNode(componentType)))
            )
          }
          onPanChange={setPan}
          onZoomChange={setZoom}
          onShortcutAction={handleShortcutAction}
          onExportPptx={() => void exportPptx()}
          onExportRevealHtml={() => void exportHtml()}
        />
      </div>
    </div>
  );
};
