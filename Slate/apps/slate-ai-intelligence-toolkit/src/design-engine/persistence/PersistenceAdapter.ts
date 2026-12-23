import { DesignDocument, DesignSnapshot, CustomComponentDef } from '../types';

const DOC_STORAGE_KEY = 'slate_design_engine_active_doc_v1';
const SNAPSHOTS_KEY = 'slate_design_engine_snapshots_v1';
const CUSTOM_COMPONENTS_KEY = 'slate_design_engine_custom_components_v1';
const KNOWLEDGE_KEY = 'slate_design_engine_knowledge_v1';
const PROJECTS_KEY = 'slate_design_engine_projects_v1';
const REVISIONS_KEY = 'slate_design_engine_revisions_v1';

export interface KnowledgeRecord { id: string; kind: 'document' | 'research' | 'source' | 'evaluation' | 'execution'; projectId: string; documentId: string; title: string; payload: unknown; updatedAt: string; }
export interface ProjectRecord { id: string; name: string; documentIds: string[]; updatedAt: string; }
export interface RevisionRecord { id: string; documentId: string; timestamp: string; document: DesignDocument; }

export interface DesignPersistenceProvider {
  saveDocument(doc: DesignDocument): void;
  loadDocument(): DesignDocument | null;
  saveSnapshot(name: string, doc: DesignDocument): DesignSnapshot[];
  listSnapshots(): DesignSnapshot[];
  deleteSnapshot(id: string): DesignSnapshot[];
  saveCustomComponentSchema(items: { id: string; name: string; description: string; nodeJson: string }[]): void;
  loadCustomComponentSchema(): { id: string; name: string; description: string; nodeJson: string }[];
  saveProject(project: ProjectRecord): ProjectRecord[];
  listProjects(): ProjectRecord[];
  saveKnowledgeRecord(record: KnowledgeRecord): KnowledgeRecord[];
  listKnowledgeRecords(projectId?: string): KnowledgeRecord[];
  saveRevision(document: DesignDocument): RevisionRecord[];
  listRevisions(documentId: string): RevisionRecord[];
  getLastError?(): string | null;
}

/**
 * LocalPersistenceAdapter:
 * Implements browser localStorage persistence with structured versioning.
 * Designed to be swapped cleanly for Slate's Electron IPC / SQLite persistence
 * in E:/slate/Slate/apps/slate-design-studio/.
 */
export class LocalPersistenceAdapter implements DesignPersistenceProvider {
  private lastError: string | null = null;

  private recordError(operation: string, error: unknown) {
    this.lastError = `${operation} failed: ${error instanceof Error ? error.message : String(error)}`;
  }

  public getLastError(): string | null { return this.lastError; }

  public saveDocument(doc: DesignDocument): void {
    try {
      localStorage.setItem(DOC_STORAGE_KEY, JSON.stringify(doc));
      this.lastError = null;
    } catch (error) { this.recordError('Document persistence', error); }
  }

  public loadDocument(): DesignDocument | null {
    try {
      const raw = localStorage.getItem(DOC_STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as DesignDocument;
    } catch {
      return null;
    }
  }

  public saveSnapshot(name: string, doc: DesignDocument): DesignSnapshot[] {
    const snapshots = this.listSnapshots();
    const next: DesignSnapshot = {
      id: 'snap_' + Math.random().toString(36).slice(2, 9),
      name: name || `${doc.name} (${new Date().toLocaleTimeString()})`,
      timestamp: new Date().toISOString(),
      workspace: doc.workspace,
      document: JSON.parse(JSON.stringify(doc)),
    };
    const updated = [next, ...snapshots].slice(0, 20);
    try {
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(updated));
      this.lastError = null;
    } catch (error) { this.recordError('Snapshot persistence', error); }
    return updated;
  }

  public listSnapshots(): DesignSnapshot[] {
    try {
      const raw = localStorage.getItem(SNAPSHOTS_KEY);
      if (!raw) return [];
      return JSON.parse(raw) as DesignSnapshot[];
    } catch {
      return [];
    }
  }

  public deleteSnapshot(id: string): DesignSnapshot[] {
    const updated = this.listSnapshots().filter(s => s.id !== id);
    try {
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(updated));
      this.lastError = null;
    } catch (error) { this.recordError('Snapshot deletion', error); }
    return updated;
  }

  public saveCustomComponentSchema(items: { id: string; name: string; description: string; nodeJson: string }[]): void {
    try {
      localStorage.setItem(CUSTOM_COMPONENTS_KEY, JSON.stringify(items));
      this.lastError = null;
    } catch (error) { this.recordError('Component schema persistence', error); }
  }

  public loadCustomComponentSchema(): { id: string; name: string; description: string; nodeJson: string }[] {
    try {
      const raw = localStorage.getItem(CUSTOM_COMPONENTS_KEY);
      if (!raw) return [];
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  private read<T>(key: string, fallback: T): T {
    try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
  }
  private write(key: string, value: unknown, operation: string): boolean {
    try { localStorage.setItem(key, JSON.stringify(value)); this.lastError = null; return true; }
    catch (error) { this.recordError(operation, error); return false; }
  }
  public saveProject(project: ProjectRecord): ProjectRecord[] {
    const next = [project, ...this.listProjects().filter(p => p.id !== project.id)].slice(0, 50);
    this.write(PROJECTS_KEY, next, 'Project persistence'); return next;
  }
  public listProjects(): ProjectRecord[] { return this.read<ProjectRecord[]>(PROJECTS_KEY, []); }
  public saveKnowledgeRecord(record: KnowledgeRecord): KnowledgeRecord[] {
    const next = [record, ...this.listKnowledgeRecords().filter(r => r.id !== record.id)].slice(0, 100);
    this.write(KNOWLEDGE_KEY, next, 'Knowledge persistence'); return next;
  }
  public listKnowledgeRecords(projectId?: string): KnowledgeRecord[] {
    const records = this.read<KnowledgeRecord[]>(KNOWLEDGE_KEY, []); return projectId ? records.filter(r => r.projectId === projectId) : records;
  }
  public saveRevision(document: DesignDocument): RevisionRecord[] {
    const existing = this.listRevisions(document.id);
    const revision: RevisionRecord = { id: `rev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`, documentId: document.id, timestamp: new Date().toISOString(), document: JSON.parse(JSON.stringify(document)) };
    const all = [...existing, revision].slice(-50); const others = this.read<RevisionRecord[]>(REVISIONS_KEY, []).filter(r => r.documentId !== document.id);
    this.write(REVISIONS_KEY, [...others, ...all], 'Revision persistence'); return all;
  }
  public listRevisions(documentId: string): RevisionRecord[] { return this.read<RevisionRecord[]>(REVISIONS_KEY, []).filter(r => r.documentId === documentId); }
}

export const PersistenceAdapter = new LocalPersistenceAdapter();
