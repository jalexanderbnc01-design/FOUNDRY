import React, { useState } from 'react';
import { Palette, RotateCcw, Sparkles, Copy, Check } from 'lucide-react';
import { DesignTokens } from '../types';
import { DEFAULT_DESIGN_TOKENS, DesignTokenManager } from '../tokens/DesignTokenManager';

interface DesignSystemPanelProps {
  tokens: DesignTokens;
  onUpdateTokens: (next: DesignTokens) => void;
  onAiTuneTokens: () => void;
}

export const DesignSystemPanel: React.FC<DesignSystemPanelProps> = ({
  tokens,
  onUpdateTokens,
  onAiTuneTokens,
}) => {
  const [activeGroup, setActiveGroup] = useState<
    'colors' | 'typography' | 'spacing' | 'dimensions' | 'borders' | 'shadows' | 'breakpoints' | 'animations' | 'variants'
  >('colors');
  const [copiedCss, setCopiedCss] = useState(false);

  const cssVars = DesignTokenManager.toCSSVariables(tokens);

  const updateFlatGroup = (
    group: 'colors' | 'spacing' | 'dimensions' | 'borders' | 'shadows' | 'animations',
    key: string,
    val: string
  ) => {
    onUpdateTokens({
      ...tokens,
      [group]: {
        ...tokens[group],
        [key]: val,
      },
    });
  };

  return (
    <div className="flex-1 flex flex-col bg-[#121214] overflow-hidden select-none">
      {/* Header */}
      <div className="h-10 bg-[#18181b] border-b border-[#27272a] px-4 flex items-center justify-between text-xs">
        <div className="flex items-center space-x-2">
          <Palette className="w-4 h-4 text-amber-400" />
          <span className="font-semibold text-zinc-200">Centralized Design Token Manager</span>
          <span className="text-zinc-500">· Live cascade across all linked canvas nodes & slides</span>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={onAiTuneTokens}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-[#27272a] rounded text-zinc-200 flex items-center space-x-1.5 cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-amber-400" />
            <span>Ollama Palette</span>
          </button>
          <button
            onClick={() => onUpdateTokens(JSON.parse(JSON.stringify(DEFAULT_DESIGN_TOKENS)))}
            className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-[#27272a] rounded text-zinc-300 flex items-center space-x-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Defaults</span>
          </button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Token Categories */}
        <div className="w-52 bg-[#141417] border-r border-[#27272a] p-2 space-y-1 text-xs">
          {([
            ['colors', 'Colors'],
            ['typography', 'Typography'],
            ['spacing', 'Spacing'],
            ['dimensions', 'Dimensions'],
            ['borders', 'Borders'],
            ['shadows', 'Shadows'],
            ['breakpoints', 'Breakpoints'],
            ['animations', 'Animations'],
            ['variants', 'Component Variants'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setActiveGroup(id)}
              className={`w-full text-left px-3 py-1.5 rounded transition-colors cursor-pointer ${
                activeGroup === id
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold'
                  : 'text-zinc-400 hover:bg-[#1c1c20] hover:text-zinc-200 border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Token Editor Grid */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {activeGroup === 'colors' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {Object.entries(tokens.colors).map(([key, val]) => (
                <div key={key} className="p-3 bg-[#18181b] border border-[#27272a] rounded space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-zinc-200">--color-{key}</span>
                    {val.startsWith('#') && (
                      <input
                        type="color"
                        value={val}
                        onChange={e => updateFlatGroup('colors', key, e.target.value)}
                        className="w-6 h-6 bg-transparent border border-[#27272a] rounded cursor-pointer"
                      />
                    )}
                  </div>
                  <input
                    type="text"
                    value={val}
                    onChange={e => updateFlatGroup('colors', key, e.target.value)}
                    className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-xs font-mono text-amber-300 outline-none focus:border-amber-500"
                  />
                </div>
              ))}
            </div>
          )}

          {activeGroup === 'typography' && (
            <div className="space-y-3">
              {Object.entries(tokens.typography).map(([key, val]) => (
                <div key={key} className="p-4 bg-[#18181b] border border-[#27272a] rounded space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-amber-400">{key}</span>
                    <span style={{ fontFamily: val.fontFamily, fontSize: '14px', fontWeight: val.fontWeight as any }} className="text-zinc-200">
                      Sample Heading · 0123456789
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-xs">
                    <input
                      value={val.fontFamily}
                      onChange={e =>
                        onUpdateTokens({
                          ...tokens,
                          typography: { ...tokens.typography, [key]: { ...val, fontFamily: e.target.value } },
                        })
                      }
                      className="col-span-2 bg-[#121214] border border-[#27272a] rounded px-2 py-1 font-mono text-zinc-200 outline-none"
                    />
                    <input
                      value={val.fontSize}
                      onChange={e =>
                        onUpdateTokens({
                          ...tokens,
                          typography: { ...tokens.typography, [key]: { ...val, fontSize: e.target.value } },
                        })
                      }
                      className="bg-[#121214] border border-[#27272a] rounded px-2 py-1 font-mono text-zinc-200 outline-none"
                    />
                    <input
                      value={val.fontWeight}
                      onChange={e =>
                        onUpdateTokens({
                          ...tokens,
                          typography: { ...tokens.typography, [key]: { ...val, fontWeight: e.target.value } },
                        })
                      }
                      className="bg-[#121214] border border-[#27272a] rounded px-2 py-1 font-mono text-zinc-200 outline-none"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {(activeGroup === 'spacing' ||
            activeGroup === 'dimensions' ||
            activeGroup === 'borders' ||
            activeGroup === 'shadows' ||
            activeGroup === 'animations') && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Object.entries(tokens[activeGroup]).map(([key, val]) => (
                <div key={key} className="p-3 bg-[#18181b] border border-[#27272a] rounded space-y-1.5">
                  <div className="font-mono text-xs text-zinc-300">{key}</div>
                  <input
                    type="text"
                    value={val}
                    onChange={e => updateFlatGroup(activeGroup, key, e.target.value)}
                    className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-xs font-mono text-amber-300 outline-none focus:border-amber-500"
                  />
                </div>
              ))}
            </div>
          )}

          {activeGroup === 'breakpoints' && (
            <div className="grid grid-cols-2 gap-3">
              {Object.entries(tokens.breakpoints).map(([key, val]) => (
                <div key={key} className="p-3 bg-[#18181b] border border-[#27272a] rounded space-y-1.5">
                  <div className="font-mono text-xs text-zinc-300 capitalize">{key} (px)</div>
                  <input
                    type="number"
                    value={val}
                    onChange={e =>
                      onUpdateTokens({
                        ...tokens,
                        breakpoints: { ...tokens.breakpoints, [key]: Number(e.target.value) || 375 },
                      })
                    }
                    className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-xs font-mono text-amber-300 outline-none"
                  />
                </div>
              ))}
            </div>
          )}

          {activeGroup === 'variants' && (
            <div className="space-y-3">
              {Object.entries(tokens.componentVariants).map(([variantKey, styleObj]) => (
                <div key={variantKey} className="p-4 bg-[#18181b] border border-[#27272a] rounded space-y-2">
                  <div className="font-mono text-xs text-amber-400 font-semibold">{variantKey}</div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <label className="space-y-1">
                      <span className="text-[10px] text-zinc-500">Background</span>
                      <input
                        value={styleObj.backgroundColor || ''}
                        onChange={e =>
                          onUpdateTokens({
                            ...tokens,
                            componentVariants: {
                              ...tokens.componentVariants,
                              [variantKey]: { ...styleObj, backgroundColor: e.target.value },
                            },
                          })
                        }
                        className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 font-mono text-zinc-200 outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-zinc-500">Text Color</span>
                      <input
                        value={styleObj.color || ''}
                        onChange={e =>
                          onUpdateTokens({
                            ...tokens,
                            componentVariants: {
                              ...tokens.componentVariants,
                              [variantKey]: { ...styleObj, color: e.target.value },
                            },
                          })
                        }
                        className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 font-mono text-zinc-200 outline-none"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-zinc-500">Radius</span>
                      <input
                        value={styleObj.borderRadius || ''}
                        onChange={e =>
                          onUpdateTokens({
                            ...tokens,
                            componentVariants: {
                              ...tokens.componentVariants,
                              [variantKey]: { ...styleObj, borderRadius: e.target.value },
                            },
                          })
                        }
                        className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 font-mono text-zinc-200 outline-none"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Live :root CSS Output */}
        <div className="w-80 bg-[#0e0e11] border-l border-[#27272a] flex flex-col">
          <div className="h-9 px-3 border-b border-[#27272a] flex items-center justify-between text-[11px] font-mono text-zinc-400">
            <span>Compiled tokens.css</span>
            <button
              onClick={() => {
                navigator.clipboard.writeText(cssVars);
                setCopiedCss(true);
                setTimeout(() => setCopiedCss(false), 1500);
              }}
              className="flex items-center space-x-1 text-zinc-300 hover:text-amber-400 cursor-pointer"
            >
              {copiedCss ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedCss ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <pre className="flex-1 overflow-auto p-3 font-mono text-[11px] text-zinc-300 leading-relaxed">
            {cssVars}
          </pre>
        </div>
      </div>
    </div>
  );
};
