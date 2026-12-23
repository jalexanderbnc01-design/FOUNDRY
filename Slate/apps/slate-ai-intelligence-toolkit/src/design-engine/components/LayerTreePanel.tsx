import React, { useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Layers,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
  FolderPlus,
  Ungroup,
  Search,
} from 'lucide-react';
import { DesignNode } from '../types';

interface LayerTreePanelProps {
  rootNode: DesignNode;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onToggleVisible: (id: string) => void;
  onToggleLocked: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onMoveOrder: (id: string, dir: 'up' | 'down') => void;
  onDuplicate: (ids: string[]) => void;
  onDelete: (ids: string[]) => void;
  onGroup: () => void;
  onUngroup: () => void;
}

export const LayerTreePanel: React.FC<LayerTreePanelProps> = ({
  rootNode,
  selectedIds,
  onSelect,
  onToggleVisible,
  onToggleLocked,
  onRename,
  onMoveOrder,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  const toggleExpand = (id: string) => {
    setCollapsed(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const renderTreeItem = (node: DesignNode, depth = 0): React.ReactNode => {
    const matchesFilter =
      !filter ||
      node.name.toLowerCase().includes(filter.toLowerCase()) ||
      node.type.toLowerCase().includes(filter.toLowerCase());

    const isSelected = selectedIds.includes(node.id);
    const hasChildren = node.children.length > 0;
    const isCollapsed = collapsed[node.id];

    return (
      <div key={node.id}>
        {matchesFilter && (
          <div
            onClick={e => {
              if (e.shiftKey) {
                const next = isSelected
                  ? selectedIds.filter(id => id !== node.id)
                  : [...selectedIds, node.id];
                onSelect(next);
              } else {
                onSelect([node.id]);
              }
            }}
            onDoubleClick={() => setEditingId(node.id)}
            style={{ paddingLeft: `${8 + depth * 12}px` }}
            className={`group flex items-center justify-between pr-2 py-1 text-xs border-b border-transparent cursor-pointer transition-colors ${
              isSelected
                ? 'bg-amber-500/15 text-amber-200 border-amber-500/20'
                : 'text-zinc-300 hover:bg-[#1c1c20]'
            }`}
          >
            <div className="flex items-center space-x-1.5 min-w-0 flex-1">
              {hasChildren ? (
                <button
                  onClick={e => {
                    e.stopPropagation();
                    toggleExpand(node.id);
                  }}
                  className="text-zinc-500 hover:text-zinc-200 p-0.5"
                >
                  {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              ) : (
                <span className="w-4 shrink-0" />
              )}

              <span className="text-[10px] font-mono text-zinc-500 uppercase shrink-0">
                {node.type.slice(0, 3)}
              </span>

              {editingId === node.id ? (
                <input
                  autoFocus
                  value={node.name}
                  onChange={e => onRename(node.id, e.target.value)}
                  onBlur={() => setEditingId(null)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === 'Escape') setEditingId(null);
                  }}
                  className="bg-[#121214] border border-amber-500 text-amber-200 px-1 py-0 text-xs outline-none w-full"
                />
              ) : (
                <span className={`truncate ${!node.visible ? 'opacity-40 line-through' : ''}`}>
                  {node.name}
                </span>
              )}
            </div>

            {node.id !== rootNode.id && (
              <div className="flex items-center space-x-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                <button
                  onClick={e => {
                    e.stopPropagation();
                    onMoveOrder(node.id, 'up');
                  }}
                  className="p-0.5 text-zinc-500 hover:text-zinc-200"
                  title="Move layer up"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  onClick={e => {
                    e.stopPropagation();
                    onMoveOrder(node.id, 'down');
                  }}
                  className="p-0.5 text-zinc-500 hover:text-zinc-200"
                  title="Move layer down"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                <button
                  onClick={e => {
                    e.stopPropagation();
                    onToggleVisible(node.id);
                  }}
                  className="p-0.5 text-zinc-500 hover:text-zinc-200"
                  title={node.visible ? 'Hide' : 'Show'}
                >
                  {node.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3 text-amber-400" />}
                </button>
                <button
                  onClick={e => {
                    e.stopPropagation();
                    onToggleLocked(node.id);
                  }}
                  className="p-0.5 text-zinc-500 hover:text-zinc-200"
                  title={node.locked ? 'Unlock' : 'Lock'}
                >
                  {node.locked ? <Lock className="w-3 h-3 text-amber-400" /> : <Unlock className="w-3 h-3" />}
                </button>
              </div>
            )}
          </div>
        )}

        {hasChildren && !isCollapsed && node.children.map(c => renderTreeItem(c, depth + 1))}
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col overflow-hidden select-none">
      {/* Search + Layer Toolbar */}
      <div className="p-2 border-b border-[#27272a] space-y-2">
        <div className="relative">
          <Search className="w-3 h-3 text-zinc-500 absolute left-2.5 top-2" />
          <input
            type="text"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Filter layers..."
            className="w-full bg-[#121214] border border-[#27272a] rounded pl-7 pr-2 py-1 text-xs text-zinc-200 outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-zinc-400">
          <span className="flex items-center space-x-1">
            <Layers className="w-3 h-3 text-amber-400" />
            <span>{selectedIds.length} selected</span>
          </span>
          <div className="flex items-center space-x-1">
            <button
              onClick={onGroup}
              disabled={selectedIds.length < 2}
              className="p-1 rounded hover:bg-[#202024] disabled:opacity-30 text-zinc-300 cursor-pointer"
              title="Group selected (Ctrl+G)"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onUngroup}
              disabled={selectedIds.length !== 1}
              className="p-1 rounded hover:bg-[#202024] disabled:opacity-30 text-zinc-300 cursor-pointer"
              title="Ungroup container"
            >
              <Ungroup className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onDuplicate(selectedIds)}
              disabled={selectedIds.length === 0 || selectedIds.includes(rootNode.id)}
              className="p-1 rounded hover:bg-[#202024] disabled:opacity-30 text-zinc-300 cursor-pointer"
              title="Duplicate (Ctrl+D)"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onDelete(selectedIds)}
              disabled={selectedIds.length === 0 || selectedIds.includes(rootNode.id)}
              className="p-1 rounded hover:bg-[#202024] disabled:opacity-30 text-red-400 cursor-pointer"
              title="Delete (Del)"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Tree */}
      <div className="flex-1 overflow-y-auto py-1">{renderTreeItem(rootNode, 0)}</div>
    </div>
  );
};
