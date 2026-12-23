import React, { useState } from 'react';
import { Plus, Search, PackagePlus, Trash2 } from 'lucide-react';
import { CustomComponentDef, DesignNode } from '../types';
import { ComponentRegistry } from '../registry/ComponentRegistry';

interface ComponentPaletteProps {
  selectedNode: DesignNode | null;
  onInsertComponent: (componentId: string) => void;
  onRegistryUpdated: () => void;
  refreshTick: number;
}

export const ComponentPalette: React.FC<ComponentPaletteProps> = ({
  selectedNode,
  onInsertComponent,
  onRegistryUpdated,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('all');
  const [customName, setCustomName] = useState('');
  const [customDesc, setCustomDesc] = useState('');

  const items: CustomComponentDef[] = ComponentRegistry.getAll().filter(item => {
    const matchesSearch =
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      item.description.toLowerCase().includes(search.toLowerCase());
    const matchesCat = category === 'all' || item.category === category;
    return matchesSearch && matchesCat;
  });

  const handlePublishSelected = () => {
    if (!selectedNode || !customName.trim()) return;
    ComponentRegistry.registerCustomComponent(
      customName.trim(),
      customDesc.trim() || `Reusable ${selectedNode.type} component`,
      selectedNode
    );
    setCustomName('');
    setCustomDesc('');
    onRegistryUpdated();
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden select-none">
      <div className="p-2.5 border-b border-[#27272a] space-y-2">
        <div className="relative">
          <Search className="w-3 h-3 text-zinc-500 absolute left-2.5 top-2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search elements & components..."
            className="w-full bg-[#121214] border border-[#27272a] rounded pl-7 pr-2 py-1 text-xs text-zinc-200 outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex gap-1 overflow-x-auto text-[10px]">
          {['all', 'layout', 'navigation', 'data', 'form', 'media', 'custom'].map(cat => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`px-2 py-0.5 rounded capitalize cursor-pointer ${
                category === cat
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 font-semibold'
                  : 'bg-[#18181b] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {items.map(comp => (
          <div
            key={comp.id}
            draggable
            onDragStart={e => {
              e.dataTransfer.setData('application/x-slate-component', comp.id);
            }}
            onClick={() => onInsertComponent(comp.id)}
            className="p-2 bg-[#18181b] hover:bg-[#202024] border border-[#27272a] hover:border-amber-500/40 rounded cursor-pointer transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-200 group-hover:text-amber-300">
                {comp.name}
              </span>
              <div className="flex items-center space-x-1">
                <span className="text-[10px] font-mono text-zinc-500">{comp.category}</span>
                {comp.category === 'custom' && (
                  <button
                    onClick={e => {
                      e.stopPropagation();
                      ComponentRegistry.deleteCustomComponent(comp.id);
                      onRegistryUpdated();
                    }}
                    className="p-0.5 text-zinc-500 hover:text-red-400"
                    title="Delete custom component"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
                <Plus className="w-3.5 h-3.5 text-zinc-500 group-hover:text-amber-400" />
              </div>
            </div>
            <p className="text-[10px] text-zinc-500 mt-0.5 line-clamp-2">{comp.description}</p>
          </div>
        ))}
      </div>

      {/* Publish Selected Node as Reusable Custom Component */}
      <div className="p-2.5 border-t border-[#27272a] bg-[#141417] space-y-1.5">
        <div className="flex items-center space-x-1.5 text-[11px] font-semibold text-zinc-300">
          <PackagePlus className="w-3.5 h-3.5 text-amber-400" />
          <span>Save Selection as Component</span>
        </div>
        <input
          type="text"
          value={customName}
          onChange={e => setCustomName(e.target.value)}
          placeholder={selectedNode ? `Name (${selectedNode.name})` : 'Select a node first'}
          className="w-full bg-[#121214] border border-[#27272a] rounded px-2 py-1 text-xs text-zinc-200 outline-none focus:border-amber-500"
        />
        <button
          onClick={handlePublishSelected}
          disabled={!selectedNode || !customName.trim()}
          className="w-full py-1 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-zinc-950 font-semibold text-xs rounded transition-colors cursor-pointer"
        >
          Publish to Registry
        </button>
      </div>
    </div>
  );
};
