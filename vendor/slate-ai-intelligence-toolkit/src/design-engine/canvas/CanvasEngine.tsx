import React, { useState, useRef, useEffect } from 'react';
import {
  DesignNode,
  DesignTokens,
  SnapGuide,
  ViewportPreset,
} from '../types';
import { DesignTokenManager } from '../tokens/DesignTokenManager';
import { LayoutEngine } from '../layout/LayoutEngine';

interface CanvasEngineProps {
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
}

type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface InteractionState {
  mode: 'drag' | 'resize' | 'pan';
  nodeId?: string;
  handle?: ResizeHandle;
  startX: number;
  startY: number;
  origLeft: number;
  origTop: number;
  origWidth: number;
  origHeight: number;
  origPanX: number;
  origPanY: number;
}

export const CanvasEngine: React.FC<CanvasEngineProps> = ({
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
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const interactionRef = useRef<InteractionState | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const nodeRefs = useRef<Record<string, HTMLElement | null>>({});

  const canvasWidth = LayoutEngine.getViewportWidth(viewport);

  // Keyboard shortcuts & Arrow-key nudging
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea' || editingTextId) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        onShortcutAction(e.shiftKey ? 'redo' : 'undo');
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        onShortcutAction('redo');
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        onShortcutAction('duplicate');
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        onShortcutAction('group');
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0 && !selectedIds.includes(rootNode.id)) {
          e.preventDefault();
          onShortcutAction('delete');
        }
        return;
      }

      // Arrow nudging
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && selectedIds.length > 0) {
        const primaryId = selectedIds[0];
        if (primaryId === rootNode.id) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        onUpdateNode(primaryId, n => ({
          ...n,
          style: {
            ...n.style,
            position: n.style.position || 'relative',
            left: (n.style.left || 0) + dx,
            top: (n.style.top || 0) + dy,
          },
        }));
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [selectedIds, editingTextId, rootNode.id, onShortcutAction, onUpdateNode]);

  // Global mouse move / up for drag, resize, pan
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const state = interactionRef.current;
      if (!state) return;

      const scale = zoom / 100;
      const dx = (e.clientX - state.startX) / scale;
      const dy = (e.clientY - state.startY) / scale;

      if (state.mode === 'pan') {
        onPanChange({
          x: state.origPanX + (e.clientX - state.startX),
          y: state.origPanY + (e.clientY - state.startY),
        });
        return;
      }

      if (state.mode === 'drag' && state.nodeId) {
        const nextLeftRaw = LayoutEngine.snapToGrid(state.origLeft + dx, 8, snapEnabled);
        const nextTopRaw = LayoutEngine.snapToGrid(state.origTop + dy, 8, snapEnabled);

        const siblingBounds = Object.entries(nodeRefs.current)
          .filter(([id, el]) => id !== state.nodeId && id !== rootNode.id && el)
          .map(([id, el]) => {
            const rect = (el as HTMLElement).getBoundingClientRect();
            const stageRect = stageRef.current?.getBoundingClientRect();
            const l = stageRect ? (rect.left - stageRect.left) / scale : 0;
            const t = stageRect ? (rect.top - stageRect.top) / scale : 0;
            const w = rect.width / scale;
            const h = rect.height / scale;
            return {
              id,
              left: l,
              top: t,
              width: w,
              height: h,
              centerX: l + w / 2,
              centerY: t + h / 2,
              right: l + w,
              bottom: t + h,
            };
          });

        const snapResult = snapEnabled
          ? LayoutEngine.computeSnapGuides(
              { left: nextLeftRaw, top: nextTopRaw, width: state.origWidth, height: state.origHeight },
              siblingBounds,
              canvasWidth
            )
          : { snappedLeft: nextLeftRaw, snappedTop: nextTopRaw, guides: [] };

        setGuides(snapResult.guides);
        onUpdateNode(state.nodeId, n => ({
          ...n,
          style: {
            ...n.style,
            position: n.style.position || 'relative',
            left: Math.round(snapResult.snappedLeft),
            top: Math.round(snapResult.snappedTop),
          },
        }));
      }

      if (state.mode === 'resize' && state.nodeId && state.handle) {
        let nextW = state.origWidth;
        let nextH = state.origHeight;
        const h = state.handle;
        if (h.includes('e')) nextW = Math.max(40, LayoutEngine.snapToGrid(state.origWidth + dx, 4, snapEnabled));
        if (h.includes('w')) nextW = Math.max(40, LayoutEngine.snapToGrid(state.origWidth - dx, 4, snapEnabled));
        if (h.includes('s')) nextH = Math.max(28, LayoutEngine.snapToGrid(state.origHeight + dy, 4, snapEnabled));
        if (h.includes('n')) nextH = Math.max(28, LayoutEngine.snapToGrid(state.origHeight - dy, 4, snapEnabled));

        onUpdateNode(state.nodeId, n => ({
          ...n,
          style: {
            ...n.style,
            width: `${Math.round(nextW)}px`,
            height: `${Math.round(nextH)}px`,
          },
        }));
      }
    };

    const handleMouseUp = () => {
      if (interactionRef.current) {
        interactionRef.current = null;
        setGuides([]);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [zoom, snapEnabled, canvasWidth, rootNode.id, onPanChange, onUpdateNode]);

  const startDrag = (e: React.MouseEvent, node: DesignNode) => {
    if (spacePressed || node.locked || node.id === rootNode.id || editingTextId === node.id) return;
    e.stopPropagation();

    if (e.shiftKey) {
      const next = selectedIds.includes(node.id)
        ? selectedIds.filter(id => id !== node.id)
        : [...selectedIds, node.id];
      onSelect(next);
      return;
    }

    onSelect([node.id]);
    const el = nodeRefs.current[node.id];
    const rect = el?.getBoundingClientRect();
    const scale = zoom / 100;

    interactionRef.current = {
      mode: 'drag',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: node.style.left || 0,
      origTop: node.style.top || 0,
      origWidth: rect ? rect.width / scale : 160,
      origHeight: rect ? rect.height / scale : 48,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const startResize = (e: React.MouseEvent, node: DesignNode, handle: ResizeHandle) => {
    e.stopPropagation();
    e.preventDefault();
    const el = nodeRefs.current[node.id];
    const rect = el?.getBoundingClientRect();
    const scale = zoom / 100;
    interactionRef.current = {
      mode: 'resize',
      nodeId: node.id,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: node.style.left || 0,
      origTop: node.style.top || 0,
      origWidth: rect ? rect.width / scale : 200,
      origHeight: rect ? rect.height / scale : 100,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handleStagePanDown = (e: React.MouseEvent) => {
    if (spacePressed || e.button === 1) {
      e.preventDefault();
      interactionRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origLeft: 0,
        origTop: 0,
        origWidth: 0,
        origHeight: 0,
        origPanX: pan.x,
        origPanY: pan.y,
      };
    } else {
      onSelect([rootNode.id]);
    }
  };

  const renderVisualChart = (node: DesignNode) => {
    const data = node.props.chartData || [];
    const maxVal = Math.max(1, ...data.map(d => d.value));
    const chartType = node.props.chartType || 'bar';

    return (
      <div className="flex flex-col gap-3 w-full h-full pointer-events-none">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-200">{node.props.chartTitle || 'Chart'}</span>
          <span className="text-[10px] font-mono text-zinc-500 uppercase">{chartType}</span>
        </div>

        {chartType === 'bar' ? (
          <div className="flex items-end gap-3 h-32 pt-2 border-b border-zinc-800 px-2">
            {data.map((d, idx) => {
              const pct = Math.max(12, Math.round((d.value / maxVal) * 100));
              return (
                <div key={idx} className="flex-1 flex flex-col items-center justify-end h-full gap-1.5">
                  <span className="text-[10px] font-mono tabular-nums text-zinc-400">{d.value}</span>
                  <div
                    className="w-full max-w-[36px] rounded-t"
                    style={{
                      height: `${pct}%`,
                      backgroundColor: idx === data.length - 1 ? '#f59e0b' : '#3f3f46',
                    }}
                  />
                  <span className="text-[10px] text-zinc-500 truncate max-w-full">{d.label}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <svg viewBox="0 0 300 110" className="w-full h-32 overflow-visible">
            <line x1="0" y1="100" x2="300" y2="100" stroke="#27272a" strokeWidth="1" />
            {data.length > 1 && (
              <>
                {chartType === 'area' && (
                  <polygon
                    fill="rgba(245, 158, 11, 0.16)"
                    points={`0,100 ${data
                      .map((d, i) => {
                        const x = (i / (data.length - 1)) * 280 + 10;
                        const y = 95 - (d.value / maxVal) * 75;
                        return `${x},${y}`;
                      })
                      .join(' ')} 290,100`}
                  />
                )}
                <polyline
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="2"
                  points={data
                    .map((d, i) => {
                      const x = (i / (data.length - 1)) * 280 + 10;
                      const y = 95 - (d.value / maxVal) * 75;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
                {data.map((d, i) => {
                  const x = (i / (data.length - 1)) * 280 + 10;
                  const y = 95 - (d.value / maxVal) * 75;
                  return (
                    <g key={i}>
                      <circle cx={x} cy={y} r="3.5" fill="#f59e0b" />
                      <text x={x} y={109} textAnchor="middle" fill="#71717a" fontSize="9">
                        {d.label}
                      </text>
                    </g>
                  );
                })}
              </>
            )}
          </svg>
        )}
      </div>
    );
  };

  const renderVisualTable = (node: DesignNode) => {
    const cols = node.props.tableColumns || [];
    const rows = node.props.tableRows || [];
    return (
      <div className="w-full overflow-x-auto pointer-events-none">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[#27272a] bg-[#141417]">
              {cols.map((col, idx) => (
                <th key={idx} className="px-3 py-2 text-[11px] font-semibold text-zinc-400">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rIdx) => (
              <tr key={rIdx} className="border-b border-[#27272a]/70 last:border-none">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-3 py-2 text-xs text-zinc-200 font-mono tabular-nums">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderNode = (node: DesignNode, isRoot = false): React.ReactNode => {
    if (!node.visible) return null;

    const resolved = DesignTokenManager.resolveNodeStyle(node, tokens, viewport);
    const isSelected = selectedIds.includes(node.id);
    const isHovered = hoveredId === node.id && !isSelected;

    const inlineCss: React.CSSProperties = {
      position: resolved.position || 'relative',
      left: resolved.left !== undefined ? `${resolved.left}px` : undefined,
      top: resolved.top !== undefined ? `${resolved.top}px` : undefined,
      width: resolved.width,
      height: resolved.height,
      minHeight: resolved.minHeight,
      display: resolved.display,
      flexDirection: resolved.flexDirection,
      justifyContent: resolved.justifyContent,
      alignItems: resolved.alignItems,
      gridTemplateColumns: resolved.gridTemplateColumns,
      gap: resolved.gap,
      padding: resolved.padding,
      margin: resolved.margin,
      backgroundColor: resolved.backgroundColor,
      color: resolved.color,
      borderWidth: resolved.borderWidth,
      borderColor: resolved.borderColor,
      borderStyle: resolved.borderStyle,
      borderRadius: resolved.borderRadius,
      boxShadow: resolved.boxShadow,
      fontFamily: resolved.fontFamily,
      fontSize: resolved.fontSize,
      fontWeight: resolved.fontWeight as any,
      lineHeight: resolved.lineHeight,
      letterSpacing: resolved.letterSpacing,
      textAlign: resolved.textAlign,
      opacity: resolved.opacity,
      zIndex: resolved.zIndex,
      overflow: resolved.overflow,
      transition: resolved.transition,
    };

    const isContainerLike = ['container', 'flex', 'grid', 'navbar', 'sidebar', 'card', 'form'].includes(node.type);

    return (
      <div
        key={node.id}
        ref={el => {
          nodeRefs.current[node.id] = el;
        }}
        style={inlineCss}
        onMouseDown={e => startDrag(e, node)}
        onMouseEnter={e => {
          e.stopPropagation();
          setHoveredId(node.id);
        }}
        onMouseLeave={e => {
          e.stopPropagation();
          if (hoveredId === node.id) setHoveredId(null);
        }}
        onDoubleClick={e => {
          if (['heading', 'text', 'button'].includes(node.type) && !node.locked) {
            e.stopPropagation();
            setEditingTextId(node.id);
          }
        }}
        onDragOver={e => {
          if (isContainerLike) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onDrop={e => {
          if (isContainerLike) {
            e.preventDefault();
            e.stopPropagation();
            const compType = e.dataTransfer.getData('application/x-slate-component');
            if (compType) {
              onDropComponent(compType, node.id);
            }
          }
        }}
        className={`group/node ${isRoot ? '' : 'cursor-default'} ${
          isSelected ? 'ring-2 ring-amber-500 ring-offset-0' : isHovered ? 'ring-1 ring-amber-400/50' : ''
        }`}
      >
        {/* Selection / Type HUD badge */}
        {isSelected && !isRoot && (
          <div className="absolute -top-5 left-0 z-30 flex items-center gap-1 bg-amber-500 text-zinc-950 px-1.5 py-0.5 text-[10px] font-mono font-semibold whitespace-nowrap pointer-events-none">
            <span>{node.name}</span>
            {node.locked && <span>· Locked</span>}
          </div>
        )}

        {/* 8-Point Resize Handles on single selected non-root node */}
        {isSelected && !isRoot && selectedIds.length === 1 && !node.locked && (
          <>
            {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as ResizeHandle[]).map(handle => {
              const posClass: Record<ResizeHandle, string> = {
                nw: '-top-1 -left-1 cursor-nwse-resize',
                n: '-top-1 left-1/2 -translate-x-1/2 cursor-ns-resize',
                ne: '-top-1 -right-1 cursor-nesw-resize',
                e: 'top-1/2 -right-1 -translate-y-1/2 cursor-ew-resize',
                se: '-bottom-1 -right-1 cursor-nwse-resize',
                s: '-bottom-1 left-1/2 -translate-x-1/2 cursor-ns-resize',
                sw: '-bottom-1 -left-1 cursor-nesw-resize',
                w: 'top-1/2 -left-1 -translate-y-1/2 cursor-ew-resize',
              };
              return (
                <div
                  key={handle}
                  onMouseDown={e => startResize(e, node, handle)}
                  className={`absolute w-2 h-2 bg-zinc-950 border border-amber-400 z-40 ${posClass[handle]}`}
                />
              );
            })}
          </>
        )}

        {/* Inline text editing or content rendering */}
        {editingTextId === node.id ? (
          <textarea
            autoFocus
            value={node.props.text || ''}
            onChange={e =>
              onUpdateNode(node.id, n => ({
                ...n,
                props: { ...n.props, text: e.target.value },
              }))
            }
            onBlur={() => setEditingTextId(null)}
            onKeyDown={e => {
              if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
                e.preventDefault();
                setEditingTextId(null);
              }
            }}
            className="w-full bg-[#121214] text-amber-200 border border-amber-500 p-1 outline-none resize-none font-inherit text-inherit"
            rows={2}
          />
        ) : (
          <>
            {node.type === 'input' && (
              <input
                type={node.props.inputType || 'text'}
                readOnly
                placeholder={node.props.placeholder || 'Input'}
                className="w-full bg-transparent outline-none pointer-events-none text-inherit"
              />
            )}
            {node.type === 'svg' && (
              <div
                className="pointer-events-none flex items-center justify-center w-full"
                dangerouslySetInnerHTML={{ __html: node.props.svgMarkup || '' }}
              />
            )}
            {node.type === 'chart' && renderVisualChart(node)}
            {node.type === 'table' && renderVisualTable(node)}
            {node.type === 'image' && (
              node.props.src ? (
                <img
                  src={node.props.src}
                  alt={node.props.alt || 'Canvas asset'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover pointer-events-none"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-[#141417] text-zinc-500 text-xs gap-1 pointer-events-none">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <rect x="3" y="3" width="18" height="18" rx="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <path d="M21 15l-5-5L5 21" />
                  </svg>
                  <span>{node.props.alt || 'Media Placeholder'}</span>
                </div>
              )
            )}
            {['heading', 'text', 'button', 'badge'].includes(node.type) && (
              <span className="pointer-events-none block whitespace-pre-wrap">{node.props.text}</span>
            )}
          </>
        )}

        {/* Nested Children */}
        {node.children.map(child => renderNode(child, false))}
      </div>
    );
  };

  return (
    <div
      className={`flex-1 relative overflow-auto bg-[#0d0d0f] flex items-start justify-center p-8 select-none ${
        spacePressed ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
      style={{
        backgroundImage: showGrid
          ? 'radial-gradient(#27272a 1px, transparent 1px)'
          : undefined,
        backgroundSize: showGrid ? '16px 16px' : undefined,
      }}
      onMouseDown={handleStagePanDown}
      onWheel={e => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const delta = e.deltaY < 0 ? 10 : -10;
          onZoomChange(Math.max(30, Math.min(200, zoom + delta)));
        }
      }}
    >
      {/* Zoomed & Panned Artboard Wrapper */}
      <div
        ref={stageRef}
        style={{
          width: `${canvasWidth}px`,
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom / 100})`,
          transformOrigin: 'top center',
        }}
        className="relative shadow-2xl border border-[#27272a] bg-[#121214] transition-shadow"
      >
        {/* Artboard Frame Dimension Label */}
        <div className="h-6 bg-[#18181b] border-b border-[#27272a] px-3 flex items-center justify-between text-[10px] font-mono text-zinc-400">
          <span>
            {rootNode.name} · {viewport.toUpperCase()} ({canvasWidth}px)
          </span>
          <span>Double-click text to edit · Drop components anywhere</span>
        </div>

        {/* Rendered Design Tree */}
        <div className="relative">
          {renderNode(rootNode, true)}

          {/* Magnetic Alignment Snap Guides */}
          {guides.map((g, i) =>
            g.orientation === 'vertical' ? (
              <div
                key={`gv_${i}`}
                style={{ left: `${g.position}px` }}
                className="absolute top-0 bottom-0 w-px bg-amber-400/90 pointer-events-none z-50"
              />
            ) : (
              <div
                key={`gh_${i}`}
                style={{ top: `${g.position}px` }}
                className="absolute left-0 right-0 h-px bg-amber-400/90 pointer-events-none z-50"
              />
            )
          )}
        </div>
      </div>
    </div>
  );
};
