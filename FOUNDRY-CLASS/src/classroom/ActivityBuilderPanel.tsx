// Activity Builder Panel — inline in ComponentBay's configure section.
// Allows creating/editing an activity for the interactive-activity module.
// Uses activityEngine + activityStore (no AI, no academic records).

import { useState, useEffect } from 'react';
import { Plus, Trash2, Download, Upload, Eye, EyeOff } from 'lucide-react';
import type { Activity } from '@shared-engines/activityEngine';
import type { ActivityType } from '@shared-engines/activityEngine';
import { validateActivity } from '@shared-engines/activityEngine';
import {
  saveActivity,
  getActivitiesForCourse,
  generateActivityId,
  importActivityFromJson,
} from '@shared-engines/activityStore';

const SUPPORTED_TYPES: ActivityType[] = ['quiz', 'fill-blank', 'matching', 'ordering', 'flashcards'];

interface Props {
  courseId: string;
  onPreview?: (activity: Activity) => void;
}

function makeBlankActivity(courseId: string): Activity {
  return {
    id: generateActivityId(),
    type: 'quiz',
    title: '',
    instructions: '',
    questions: [],
    completion: 'all-questions',
    revision: 1,
    courseId,
  };
}

export function ActivityBuilderPanel({ courseId, onPreview }: Props) {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [editing, setEditing] = useState<Activity | null>(null);
  const [saveErrors, setSaveErrors] = useState<string[]>([]);
  const [importJson, setImportJson] = useState('');
  const [importError, setImportError] = useState('');
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    setActivities(getActivitiesForCourse(courseId));
  }, [courseId]);

  function handleNew() {
    setEditing(makeBlankActivity(courseId));
  }

  function handleSave() {
    if (!editing) return;
    const errors = validateActivity({ ...editing, courseId });
    if (errors.length) {
      setSaveErrors(errors);
      return;
    }
    setSaveErrors([]);
    saveActivity({ ...editing, courseId });
    setActivities(getActivitiesForCourse(courseId));
    setEditing(null);
  }

  function handleExport(act: Activity) {
    const json = JSON.stringify(act, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${act.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleImport() {
    const { activity, errors } = importActivityFromJson(importJson);
    if (errors.length) {
      setImportError('Invalid JSON — could not parse activity.');
      return;
    }
    const withCourse = { ...activity, courseId, id: activity.id || generateActivityId() };
    saveActivity(withCourse);
    setActivities(getActivitiesForCourse(courseId));
    setImportJson('');
    setImportError('');
    setShowImport(false);
  }

  if (editing) {
    return (
      <div className="mt-3 border-t border-border pt-3 space-y-3">
        <p className="text-xs font-semibold text-muted-foreground">Activity editor</p>

        <label className="block text-xs font-medium text-muted-foreground">
          Title
          <input
            value={editing.title}
            onChange={e => setEditing({ ...editing, title: e.target.value })}
            placeholder="e.g. Ecosystem quiz"
            className="mt-1 h-9 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-course"
          />
        </label>

        <label className="block text-xs font-medium text-muted-foreground">
          Activity type
          <select
            value={editing.type}
            onChange={e => setEditing({ ...editing, type: e.target.value as ActivityType })}
            className="mt-1 h-9 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-course"
          >
            {SUPPORTED_TYPES.map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>

        <label className="block text-xs font-medium text-muted-foreground">
          Instructions
          <textarea
            value={editing.instructions}
            onChange={e => setEditing({ ...editing, instructions: e.target.value })}
            rows={2}
            className="mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:ring-2 focus:ring-course resize-none"
          />
        </label>

        <label className="block text-xs font-medium text-muted-foreground">
          Learning objectives (comma-separated refs)
          <input
            value={(editing.objectives ?? []).join(', ')}
            onChange={e => setEditing({
              ...editing,
              objectives: e.target.value.split(',').map(s => s.trim()).filter(Boolean),
            })}
            placeholder="obj-01, obj-02"
            className="mt-1 h-9 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-course"
          />
        </label>

        {saveErrors.length > 0 && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2">
            <p className="text-xs font-medium text-destructive">Cannot save — fix these issues:</p>
            <ul className="mt-1 list-disc pl-4 text-xs text-destructive/80">
              {saveErrors.map(e => (
                <li key={e}>
                  {e === 'ACTIVITY_REQUIRED' ? 'Title and instructions are required' :
                   e === 'ACTIVITY_TYPE' ? 'Activity type is not recognised' :
                   e === 'ACTIVITY_QUESTION' ? 'One or more questions are missing an ID' : e}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex gap-2 pt-1">
          {onPreview && editing.title.trim() && (
            <button
              onClick={() => onPreview(editing)}
              className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent"
            >
              <Eye className="h-3.5 w-3.5" /> Preview
            </button>
          )}
          <button
            onClick={handleSave}
            disabled={!editing.title.trim()}
            className="flex-1 rounded-xl bg-course px-3 py-1.5 text-xs font-bold text-primary-foreground disabled:opacity-40 hover:opacity-90"
          >
            Save activity
          </button>
          <button
            onClick={() => { setEditing(null); setSaveErrors([]); }}
            className="rounded-xl border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-3 border-t border-border pt-3 space-y-3">
      <p className="text-xs font-semibold text-muted-foreground">Authored activities</p>

      {activities.length === 0 && (
        <p className="text-xs text-muted-foreground/70">No activities yet. Create one below.</p>
      )}

      {activities.map(act => (
        <div key={act.id} className="flex items-center gap-2 rounded-xl border border-border bg-card/60 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">{act.title}</p>
            <p className="text-[10px] text-muted-foreground">{act.type} · {act.questions?.length ?? 0} q</p>
          </div>
          {onPreview && (
            <button
              onClick={() => onPreview(act)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent"
              title="Preview"
            >
              <Eye className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            onClick={() => setEditing(act)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent"
            title="Edit"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => handleExport(act)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent"
            title="Export JSON"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      <div className="flex gap-2">
        <button
          onClick={handleNew}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent"
        >
          <Plus className="h-3.5 w-3.5" /> New activity
        </button>
        <button
          onClick={() => setShowImport(v => !v)}
          className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent"
        >
          <Upload className="h-3.5 w-3.5" /> Import
        </button>
      </div>

      {showImport && (
        <div className="space-y-2">
          <textarea
            value={importJson}
            onChange={e => { setImportJson(e.target.value); setImportError(''); }}
            rows={4}
            placeholder='{"id":"act-01","type":"quiz","title":"...","instructions":"...",...}'
            className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-mono text-foreground outline-none focus:ring-2 focus:ring-course resize-none"
          />
          {importError && <p className="text-xs text-destructive">{importError}</p>}
          <button
            onClick={handleImport}
            disabled={!importJson.trim()}
            className="w-full rounded-xl bg-course px-3 py-1.5 text-xs font-bold text-primary-foreground disabled:opacity-40 hover:opacity-90"
          >
            Import activity
          </button>
        </div>
      )}
    </div>
  );
}
