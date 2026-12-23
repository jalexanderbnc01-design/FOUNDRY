import React from 'react';
import { LayoutTemplate, ArrowRight, Camera, Trash2, RotateCcw } from 'lucide-react';
import { DesignDocument, DesignSnapshot, DesignTemplate } from '../types';
import { DESIGN_TEMPLATES } from '../model/DocumentModel';

interface TemplateManagerPanelProps {
  snapshots: DesignSnapshot[];
  onApplyTemplate: (tpl: DesignTemplate) => void;
  onSaveSnapshot: (name: string) => void;
  onRestoreSnapshot: (snap: DesignSnapshot) => void;
  onDeleteSnapshot: (id: string) => void;
}

export const TemplateManagerPanel: React.FC<TemplateManagerPanelProps> = ({
  snapshots,
  onApplyTemplate,
  onSaveSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
}) => {
  const [snapName, setSnapName] = React.useState('');

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[#121214] space-y-6 select-none">
      <div className="flex items-center justify-between border-b border-[#27272a] pb-4">
        <div>
          <h2 className="text-sm font-semibold text-zinc-100 flex items-center space-x-2">
            <LayoutTemplate className="w-4 h-4 text-amber-400" />
            <span>Template Manager & Local Snapshots</span>
          </h2>
          <p className="text-xs text-zinc-400 mt-1">
            Load shared visual blueprints across Application, Website, Dashboard, Component, and 10-Slide Presentation workspaces.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <input
            type="text"
            value={snapName}
            onChange={e => setSnapName(e.target.value)}
            placeholder="Snapshot label..."
            className="bg-[#18181b] border border-[#27272a] rounded px-3 py-1.5 text-xs text-zinc-200 outline-none focus:border-amber-500"
          />
          <button
            onClick={() => {
              onSaveSnapshot(snapName.trim() || `Checkpoint ${new Date().toLocaleTimeString()}`);
              setSnapName('');
            }}
            className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-zinc-950 font-semibold text-xs rounded flex items-center space-x-1.5 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Save Snapshot</span>
          </button>
        </div>
      </div>

      {/* Templates Grid */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-zinc-300">Starter Architecture Blueprints</div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {DESIGN_TEMPLATES.map(tpl => (
            <div
              key={tpl.id}
              className="p-4 bg-[#18181b] border border-[#27272a] rounded flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-100">{tpl.name}</span>
                  <span className="text-[10px] font-mono text-amber-400 uppercase">{tpl.workspace}</span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">{tpl.description}</p>
              </div>
              <button
                onClick={() => onApplyTemplate(tpl)}
                className="w-full py-1.5 px-3 bg-[#202024] hover:bg-amber-500 hover:text-zinc-950 text-zinc-200 border border-[#27272a] rounded text-xs font-medium flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
              >
                <span>Load Blueprint</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Saved Local Snapshots */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-zinc-300">Local Persistence Checkpoints ({snapshots.length})</div>
        {snapshots.length === 0 ? (
          <div className="p-6 bg-[#18181b] border border-[#27272a] rounded text-xs text-zinc-500 text-center">
            No manual snapshots saved yet. Auto-save continuously preserves your active document in local storage.
          </div>
        ) : (
          <div className="space-y-2">
            {snapshots.map(snap => (
              <div
                key={snap.id}
                className="px-4 py-2.5 bg-[#18181b] border border-[#27272a] rounded flex items-center justify-between text-xs"
              >
                <div>
                  <span className="font-medium text-zinc-200">{snap.name}</span>
                  <span className="text-zinc-500 ml-3 font-mono text-[11px]">
                    {snap.workspace} · {new Date(snap.timestamp).toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => onRestoreSnapshot(snap)}
                    className="px-2.5 py-1 bg-[#202024] hover:bg-[#27272a] border border-[#27272a] rounded text-amber-300 flex items-center space-x-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restore</span>
                  </button>
                  <button
                    onClick={() => onDeleteSnapshot(snap.id)}
                    className="p-1 text-zinc-500 hover:text-red-400 cursor-pointer"
                    title="Delete snapshot"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
