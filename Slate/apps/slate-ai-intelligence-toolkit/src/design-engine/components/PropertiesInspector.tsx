import React, { useState } from 'react';
import { Sliders, Link2, Unlink, Monitor, Tablet, Smartphone } from 'lucide-react';
import {
  DesignNode,
  DesignStyle,
  DesignTokens,
  TokenBindings,
  ViewportPreset,
} from '../types';
import { DesignTokenManager } from '../tokens/DesignTokenManager';

interface PropertiesInspectorProps {
  selectedNode: DesignNode | null;
  selectedCount: number;
  tokens: DesignTokens;
  viewport: ViewportPreset;
  onUpdateNode: (id: string, updater: (node: DesignNode) => DesignNode) => void;
}

export const PropertiesInspector: React.FC<PropertiesInspectorProps> = ({
  selectedNode,
  selectedCount,
  tokens,
  viewport,
  onUpdateNode,
}) => {
  const [editScope, setEditScope] = useState<'base' | 'responsive'>('base');

  if (!selectedNode) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-xs text-zinc-500">
        <Sliders className="w-6 h-6 mb-2 text-zinc-600" />
        <p>Select any element on the canvas or layer tree to inspect layout, tokens, and attributes.</p>
      </div>
    );
  }

  const activeStyle: DesignStyle =
    editScope === 'responsive' && viewport !== 'desktop'
      ? { ...selectedNode.style, ...(selectedNode.responsiveOverrides?.[viewport] || {}) }
      : selectedNode.style;

  const updateStyle = (patch: Partial<DesignStyle>) => {
    onUpdateNode(selectedNode.id, node => {
      if (editScope === 'responsive' && viewport !== 'desktop') {
        return {
          ...node,
          responsiveOverrides: {
            ...node.responsiveOverrides,
            [viewport]: {
              ...(node.responsiveOverrides?.[viewport] || {}),
              ...patch,
            },
          },
        };
      }
      return { ...node, style: { ...node.style, ...patch } };
    });
  };

  const updateBinding = (field: keyof TokenBindings, tokenPath: string) => {
    onUpdateNode(selectedNode.id, node => {
      const nextBindings = { ...(node.tokenBindings || {}) };
      if (!tokenPath) {
        delete nextBindings[field];
      } else {
        nextBindings[field] = tokenPath;
      }
      return { ...node, tokenBindings: nextBindings };
    });
  };

  const colorOptions = DesignTokenManager.listTokenOptions(tokens, 'colors');
  const spacingOptions = DesignTokenManager.listTokenOptions(tokens, 'spacing');
  const typoOptions = DesignTokenManager.listTokenOptions(tokens, 'typography');

  return (
    <div className="flex-1 overflow-y-auto text-xs select-none divide-y divide-[#27272a]">
      {/* Header & Responsive Scope Switch */}
      <div className="p-3 space-y-2 bg-[#141417]">
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <div className="font-semibold text-zinc-100 truncate">{selectedNode.name}</div>
            <div className="text-[10px] font-mono text-zinc-500">
              {selectedCount > 1 ? `${selectedCount} selected · ` : ''}
              {selectedNode.type} · #{selectedNode.id}
            </div>
          </div>
          <select
            value={selectedNode.props.tagName || 'div'}
            onChange={e =>
              onUpdateNode(selectedNode.id, n => ({
                ...n,
                props: { ...n.props, tagName: e.target.value as any },
              }))
            }
            className="bg-[#121214] border border-[#27272a] rounded px-1.5 py-0.5 text-[11px] font-mono text-amber-300 outline-none"
          >
            {['div', 'section', 'header', 'nav', 'main', 'footer', 'h1', 'h2', 'h3', 'p', 'span', 'button', 'form', 'input'].map(t => (
              <option key={t} value={t}>
                &lt;{t}&gt;
              </option>
            ))}
          </select>
        </div>

        {viewport !== 'desktop' && viewport !== 'slide' && (
          <div className="flex items-center justify-between bg-[#121214] border border-[#27272a] rounded p-1 text-[10px]">
            <span className="text-zinc-400 flex items-center space-x-1 px-1">
              {viewport === 'tablet' ? <Tablet className="w-3 h-3 text-amber-400" /> : <Smartphone className="w-3 h-3 text-amber-400" />}
              <span>Scope:</span>
            </span>
            <div className="flex space-x-1">
              <button
                onClick={() => setEditScope('base')}
                className={`px-2 py-0.5 rounded cursor-pointer ${editScope === 'base' ? 'bg-zinc-700 text-white' : 'text-zinc-400'}`}
              >
                Base
              </button>
              <button
                onClick={() => setEditScope('responsive')}
                className={`px-2 py-0.5 rounded cursor-pointer ${editScope === 'responsive' ? 'bg-amber-500/20 text-amber-300' : 'text-zinc-400'}`}
              >
                {viewport} Override
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Layout & Geometry */}
      <div className="p-3 space-y-2.5">
        <div className="text-[11px] font-semibold text-zinc-400">Layout & Geometry</div>
        <div className="grid grid-cols-4 gap-1.5 font-mono text-[11px]">
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">X</span>
            <input
              type="number"
              value={activeStyle.left ?? 0}
              onChange={e => updateStyle({ position: 'relative', left: Number(e.target.value) })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 tabular-nums outline-none focus:border-amber-500"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">Y</span>
            <input
              type="number"
              value={activeStyle.top ?? 0}
              onChange={e => updateStyle({ position: 'relative', top: Number(e.target.value) })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 tabular-nums outline-none focus:border-amber-500"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">W</span>
            <input
              type="text"
              value={activeStyle.width ?? 'auto'}
              onChange={e => updateStyle({ width: e.target.value })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 tabular-nums outline-none focus:border-amber-500"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">H</span>
            <input
              type="text"
              value={activeStyle.height ?? 'auto'}
              onChange={e => updateStyle({ height: e.target.value })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 tabular-nums outline-none focus:border-amber-500"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">Display</span>
            <select
              value={activeStyle.display || 'block'}
              onChange={e => updateStyle({ display: e.target.value as any })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-zinc-200 outline-none focus:border-amber-500"
            >
              <option value="block">block</option>
              <option value="flex">flex</option>
              <option value="grid">grid</option>
              <option value="inline-flex">inline-flex</option>
            </select>
          </label>

          {activeStyle.display === 'flex' || activeStyle.display === 'inline-flex' ? (
            <label className="space-y-0.5">
              <span className="text-[10px] text-zinc-500">Direction</span>
              <select
                value={activeStyle.flexDirection || 'row'}
                onChange={e => updateStyle({ flexDirection: e.target.value as any })}
                className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-zinc-200 outline-none focus:border-amber-500"
              >
                <option value="row">row</option>
                <option value="column">column</option>
              </select>
            </label>
          ) : activeStyle.display === 'grid' ? (
            <label className="space-y-0.5">
              <span className="text-[10px] text-zinc-500">Columns</span>
              <input
                type="text"
                value={activeStyle.gridTemplateColumns || '1fr 1fr'}
                onChange={e => updateStyle({ gridTemplateColumns: e.target.value })}
                className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-zinc-200 font-mono text-[11px] outline-none focus:border-amber-500"
              />
            </label>
          ) : (
            <label className="space-y-0.5">
              <span className="text-[10px] text-zinc-500">Z-Index</span>
              <input
                type="number"
                value={activeStyle.zIndex ?? 0}
                onChange={e => updateStyle({ zIndex: Number(e.target.value) })}
                className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-zinc-200 font-mono text-[11px] outline-none focus:border-amber-500"
              />
            </label>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500 flex justify-between">
              <span>Padding</span>
              {selectedNode.tokenBindings?.padding && <Link2 className="w-3 h-3 text-amber-400" />}
            </span>
            <input
              type="text"
              value={activeStyle.padding ?? '0px'}
              onChange={e => updateStyle({ padding: e.target.value })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-zinc-200 font-mono text-[11px] outline-none focus:border-amber-500"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500 flex justify-between">
              <span>Gap</span>
              {selectedNode.tokenBindings?.gap && <Link2 className="w-3 h-3 text-amber-400" />}
            </span>
            <select
              value={selectedNode.tokenBindings?.gap || ''}
              onChange={e => {
                if (e.target.value) updateBinding('gap', e.target.value);
                else updateBinding('gap', '');
              }}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 text-[11px] outline-none focus:border-amber-500"
            >
              <option value="">Custom ({activeStyle.gap || '0px'})</option>
              {spacingOptions.map(opt => (
                <option key={opt.path} value={opt.path}>
                  Token: {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Appearance & Token Bindings */}
      <div className="p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-zinc-400">Appearance & Tokens</span>
          {selectedNode.type === 'button' && (
            <select
              value={selectedNode.props.variant || 'primary'}
              onChange={e =>
                onUpdateNode(selectedNode.id, n => ({
                  ...n,
                  props: { ...n.props, variant: e.target.value as any },
                }))
              }
              className="bg-[#121214] border border-[#27272a] rounded px-1.5 py-0.5 text-[10px] text-amber-300 outline-none"
            >
              <option value="primary">Variant: Primary</option>
              <option value="secondary">Variant: Secondary</option>
              <option value="ghost">Variant: Ghost</option>
            </select>
          )}
        </div>

        {/* Background Color + Token Link */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] text-zinc-500">
            <span>Background Fill</span>
            <span className="text-amber-400 font-mono">
              {selectedNode.tokenBindings?.backgroundColor ? 'Token Linked' : 'Raw'}
            </span>
          </div>
          <div className="flex items-center space-x-1.5">
            <input
              type="color"
              value={activeStyle.backgroundColor?.startsWith('#') ? activeStyle.backgroundColor : '#18181b'}
              onChange={e => {
                updateBinding('backgroundColor', '');
                updateStyle({ backgroundColor: e.target.value });
              }}
              className="w-7 h-7 bg-transparent border border-[#27272a] rounded cursor-pointer shrink-0"
            />
            <select
              value={selectedNode.tokenBindings?.backgroundColor || ''}
              onChange={e => updateBinding('backgroundColor', e.target.value)}
              className="flex-1 bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-[11px] text-zinc-200 outline-none focus:border-amber-500"
            >
              <option value="">Raw: {activeStyle.backgroundColor || 'transparent'}</option>
              {colorOptions.map(opt => (
                <option key={opt.path} value={opt.path}>
                  var(--{opt.path.replace('colors.', 'color-')})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Text Color + Token Link */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] text-zinc-500">
            <span>Foreground Color</span>
            {selectedNode.tokenBindings?.color && (
              <button
                onClick={() => updateBinding('color', '')}
                className="text-zinc-400 hover:text-amber-400 flex items-center space-x-0.5 cursor-pointer"
              >
                <Unlink className="w-2.5 h-2.5" />
                <span>Unlink</span>
              </button>
            )}
          </div>
          <div className="flex items-center space-x-1.5">
            <input
              type="color"
              value={activeStyle.color?.startsWith('#') ? activeStyle.color : '#f4f4f5'}
              onChange={e => {
                updateBinding('color', '');
                updateStyle({ color: e.target.value });
              }}
              className="w-7 h-7 bg-transparent border border-[#27272a] rounded cursor-pointer shrink-0"
            />
            <select
              value={selectedNode.tokenBindings?.color || ''}
              onChange={e => updateBinding('color', e.target.value)}
              className="flex-1 bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-[11px] text-zinc-200 outline-none focus:border-amber-500"
            >
              <option value="">Raw: {activeStyle.color || 'inherit'}</option>
              {colorOptions.map(opt => (
                <option key={opt.path} value={opt.path}>
                  var(--{opt.path.replace('colors.', 'color-')})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">Radius</span>
            <input
              type="text"
              value={activeStyle.borderRadius ?? '0px'}
              onChange={e => updateStyle({ borderRadius: e.target.value })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 font-mono text-[11px] outline-none focus:border-amber-500"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">Border W</span>
            <input
              type="text"
              value={activeStyle.borderWidth ?? '0px'}
              onChange={e => updateStyle({ borderWidth: e.target.value, borderStyle: 'solid' })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 font-mono text-[11px] outline-none focus:border-amber-500"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">Opacity</span>
            <input
              type="number"
              step="0.1"
              min="0"
              max="1"
              value={activeStyle.opacity ?? 1}
              onChange={e => updateStyle({ opacity: Number(e.target.value) })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 font-mono text-[11px] outline-none focus:border-amber-500"
            />
          </label>
        </div>
      </div>

      {/* Typography */}
      <div className="p-3 space-y-2">
        <div className="text-[11px] font-semibold text-zinc-400">Typography</div>
        <select
          value={selectedNode.tokenBindings?.fontFamily || ''}
          onChange={e => updateBinding('fontFamily', e.target.value)}
          className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-[11px] text-zinc-200 outline-none focus:border-amber-500"
        >
          <option value="">Custom Typography</option>
          {typoOptions.map(opt => (
            <option key={opt.path} value={opt.path}>
              Token: {opt.label}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-3 gap-1.5">
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">Size</span>
            <input
              type="text"
              value={activeStyle.fontSize ?? '14px'}
              onChange={e => {
                updateBinding('fontFamily', '');
                updateStyle({ fontSize: e.target.value });
              }}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 font-mono text-[11px] outline-none focus:border-amber-500"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">Weight</span>
            <select
              value={activeStyle.fontWeight ?? '400'}
              onChange={e => updateStyle({ fontWeight: e.target.value })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 text-[11px] outline-none focus:border-amber-500"
            >
              <option value="400">400</option>
              <option value="500">500</option>
              <option value="600">600</option>
              <option value="700">700</option>
            </select>
          </label>
          <label className="space-y-0.5">
            <span className="text-[10px] text-zinc-500">Align</span>
            <select
              value={activeStyle.textAlign ?? 'left'}
              onChange={e => updateStyle({ textAlign: e.target.value as any })}
              className="w-full bg-[#121214] border border-[#27272a] rounded px-1.5 py-1 text-zinc-200 text-[11px] outline-none focus:border-amber-500"
            >
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </label>
        </div>
      </div>

      {/* Node Content & Structured Attributes */}
      <div className="p-3 space-y-2.5">
        <div className="text-[11px] font-semibold text-zinc-400">Content & Component Data</div>

        {['heading', 'text', 'button', 'badge'].includes(selectedNode.type) && (
          <textarea
            rows={3}
            value={selectedNode.props.text || ''}
            onChange={e =>
              onUpdateNode(selectedNode.id, n => ({
                ...n,
                props: { ...n.props, text: e.target.value },
              }))
            }
            className="w-full bg-[#121214] border border-[#27272a] rounded p-2 text-xs text-zinc-200 outline-none focus:border-amber-500"
          />
        )}

        {selectedNode.type === 'input' && (
          <label className="block space-y-1">
            <span className="text-[10px] text-zinc-500">Placeholder</span>
            <input
              type="text"
              value={selectedNode.props.placeholder || ''}
              onChange={e =>
                onUpdateNode(selectedNode.id, n => ({
                  ...n,
                  props: { ...n.props, placeholder: e.target.value },
                }))
              }
              className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-xs text-zinc-200 outline-none focus:border-amber-500"
            />
          </label>
        )}

        {selectedNode.type === 'image' && (
          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-[10px] text-zinc-500">Alt Description</span>
              <input
                type="text"
                value={selectedNode.props.alt || ''}
                onChange={e =>
                  onUpdateNode(selectedNode.id, n => ({
                    ...n,
                    props: { ...n.props, alt: e.target.value },
                  }))
                }
                className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-xs text-zinc-200 outline-none focus:border-amber-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] text-zinc-500">Image Data / Local Src</span>
              <input
                type="text"
                value={selectedNode.props.src || ''}
                onChange={e =>
                  onUpdateNode(selectedNode.id, n => ({
                    ...n,
                    props: { ...n.props, src: e.target.value },
                  }))
                }
                placeholder="data:image/svg+xml..."
                className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-xs font-mono text-zinc-200 outline-none focus:border-amber-500"
              />
            </label>
          </div>
        )}

        {selectedNode.type === 'svg' && (
          <label className="block space-y-1">
            <span className="text-[10px] text-zinc-500">Inline SVG Markup</span>
            <textarea
              rows={5}
              value={selectedNode.props.svgMarkup || ''}
              onChange={e =>
                onUpdateNode(selectedNode.id, n => ({
                  ...n,
                  props: { ...n.props, svgMarkup: e.target.value },
                }))
              }
              className="w-full bg-[#121214] border border-[#27272a] rounded p-2 text-[11px] font-mono text-zinc-200 outline-none focus:border-amber-500"
            />
          </label>
        )}

        {selectedNode.type === 'chart' && (
          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-[10px] text-zinc-500">Chart Title</span>
              <input
                type="text"
                value={selectedNode.props.chartTitle || ''}
                onChange={e =>
                  onUpdateNode(selectedNode.id, n => ({
                    ...n,
                    props: { ...n.props, chartTitle: e.target.value },
                  }))
                }
                className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-xs text-zinc-200 outline-none focus:border-amber-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] text-zinc-500">Chart Mode</span>
              <select
                value={selectedNode.props.chartType || 'bar'}
                onChange={e =>
                  onUpdateNode(selectedNode.id, n => ({
                    ...n,
                    props: { ...n.props, chartType: e.target.value as any },
                  }))
                }
                className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-xs text-zinc-200 outline-none focus:border-amber-500"
              >
                <option value="bar">Bar Chart</option>
                <option value="line">Line Chart</option>
                <option value="area">Area Chart</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] text-zinc-500">Series (label:value per line)</span>
              <textarea
                rows={4}
                value={(selectedNode.props.chartData || []).map(d => `${d.label}:${d.value}`).join('\n')}
                onChange={e => {
                  const next = e.target.value
                    .split('\n')
                    .map(line => {
                      const [label, val] = line.split(':');
                      return label ? { label: label.trim(), value: Number(val) || 0 } : null;
                    })
                    .filter(Boolean) as { label: string; value: number }[];
                  onUpdateNode(selectedNode.id, n => ({
                    ...n,
                    props: { ...n.props, chartData: next },
                  }));
                }}
                className="w-full bg-[#121214] border border-[#27272a] rounded p-2 text-[11px] font-mono text-zinc-200 outline-none focus:border-amber-500"
              />
            </label>
          </div>
        )}

        {selectedNode.type === 'table' && (
          <div className="space-y-2">
            <label className="block space-y-1">
              <span className="text-[10px] text-zinc-500">Columns (comma separated)</span>
              <input
                type="text"
                value={(selectedNode.props.tableColumns || []).join(', ')}
                onChange={e =>
                  onUpdateNode(selectedNode.id, n => ({
                    ...n,
                    props: {
                      ...n.props,
                      tableColumns: e.target.value.split(',').map(s => s.trim()),
                    },
                  }))
                }
                className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-xs font-mono text-zinc-200 outline-none focus:border-amber-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] text-zinc-500">Rows (comma separated per line)</span>
              <textarea
                rows={4}
                value={(selectedNode.props.tableRows || []).map(r => r.join(', ')).join('\n')}
                onChange={e =>
                  onUpdateNode(selectedNode.id, n => ({
                    ...n,
                    props: {
                      ...n.props,
                      tableRows: e.target.value
                        .split('\n')
                        .filter(Boolean)
                        .map(line => line.split(',').map(c => c.trim())),
                    },
                  }))
                }
                className="w-full bg-[#121214] border border-[#27272a] rounded p-2 text-[11px] font-mono text-zinc-200 outline-none focus:border-amber-500"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
