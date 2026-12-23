import type { Activity } from './activityEngine';

const ACTIVITY_STORE_KEY = 'foundry-authored-activities-v1';

export interface StoredActivity extends Activity {
  storedAt: string;
}

function load(): Record<string, StoredActivity> {
  try {
    const raw = localStorage.getItem(ACTIVITY_STORE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function save(all: Record<string, StoredActivity>): void {
  try {
    localStorage.setItem(ACTIVITY_STORE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

export function saveActivity(activity: Activity): StoredActivity {
  const all = load();
  const stored: StoredActivity = { ...activity, storedAt: new Date().toISOString() };
  all[activity.id] = stored;
  save(all);
  return stored;
}

export function getActivity(id: string): StoredActivity | null {
  return load()[id] ?? null;
}

export function getActivitiesForCourse(courseId: string): StoredActivity[] {
  return Object.values(load()).filter(a => a.courseId === courseId);
}

export function deleteActivity(id: string): void {
  const all = load();
  delete all[id];
  save(all);
}

export function generateActivityId(): string {
  return `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function importActivityFromJson(json: string): { activity: Activity; errors: string[] } {
  try {
    const parsed = JSON.parse(json) as Activity;
    return { activity: parsed, errors: [] };
  } catch {
    return { activity: {} as Activity, errors: ['IMPORT_PARSE_FAILED'] };
  }
}
