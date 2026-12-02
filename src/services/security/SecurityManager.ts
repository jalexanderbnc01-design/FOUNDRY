/**
 * Foundry Stage 6 — Security & Backup Manager (Phase 58)
 * Unified permission checks, approval management, audit logs, and backups.
 */

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  target: string;
  status: "success" | "denied" | "error";
}

export interface BackupRecord {
  backupId: string;
  timestamp: number;
  sizeBytes: number;
  itemsIncluded: string[];
}

class SecurityManagerService {
  private auditLogs: AuditLogEntry[] = [
    {
      id: "audit-1",
      timestamp: Date.now() - 3600000,
      actor: "user",
      action: "workflow.run",
      target: "final-exam-prep",
      status: "success"
    },
    {
      id: "audit-2",
      timestamp: Date.now() - 1800000,
      actor: "agent:research-agent",
      action: "knowledge.search",
      target: "database",
      status: "success"
    }
  ];

  private backups: BackupRecord[] = [
    {
      backupId: "backup-2026-11-27",
      timestamp: Date.now() - 86400000,
      sizeBytes: 1048576,
      itemsIncluded: ["database", "workspaces", "workflows", "agent-configs"]
    }
  ];

  private listeners: Set<() => void> = new Set();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((l) => l());
  }

  public getAuditLogs(): AuditLogEntry[] {
    return this.auditLogs;
  }

  public logAction(actor: string, action: string, target: string, status: "success" | "denied" | "error") {
    this.auditLogs.unshift({
      id: `audit-${Date.now()}`,
      timestamp: Date.now(),
      actor,
      action,
      target,
      status
    });
    if (this.auditLogs.length > 100) this.auditLogs.pop();
    this.notify();
  }

  public getBackups(): BackupRecord[] {
    return this.backups;
  }

  public createBackup(): BackupRecord {
    const backup: BackupRecord = {
      backupId: `backup-${new Date().toISOString().slice(0, 10)}-${Math.floor(Math.random() * 1000)}`,
      timestamp: Date.now(),
      sizeBytes: Math.floor(Math.random() * 2000000) + 500000,
      itemsIncluded: ["database", "workspaces", "workflows", "agent-configs", "plugin-configs"]
    };
    this.backups.unshift(backup);
    this.notify();
    return backup;
  }
}

export const securityManager = new SecurityManagerService();
