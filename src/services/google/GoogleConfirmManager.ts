/**
 * Foundry Google Workspace Explicit Confirmation Manager & Demo-Isolation Guard
 * Ensures NO mutating/write/delete Google Workspace API call executes silently,
 * and prevents synthetic Fall 2026 demo data from ever being pushed to real Google accounts.
 */

export interface GoogleWriteConfirmationRequest {
  id: string;
  service: string;
  actionLabel: string;
  targetTitle: string;
  details: string[];
  affectedCount?: number;
}

interface PendingConfirmItem {
  request: GoogleWriteConfirmationRequest;
  resolve: (approved: boolean) => void;
}

class GoogleConfirmManagerService {
  private queue: PendingConfirmItem[] = [];
  private listeners: Set<(current: GoogleWriteConfirmationRequest | null) => void> = new Set();

  public subscribe(cb: (current: GoogleWriteConfirmationRequest | null) => void): () => void {
    this.listeners.add(cb);
    cb(this.getCurrent());
    return () => this.listeners.delete(cb);
  }

  public getCurrent(): GoogleWriteConfirmationRequest | null {
    return this.queue[0]?.request || null;
  }

  private notify() {
    const current = this.getCurrent();
    this.listeners.forEach((cb) => {
      try {
        cb(current);
      } catch {}
    });
  }

  /**
   * Blocks until the user clicks Confirm or Cancel in the host React confirmation modal.
   */
  public requestConfirmation(params: Omit<GoogleWriteConfirmationRequest, "id">): Promise<boolean> {
    const id = `gconf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    return new Promise<boolean>((resolve) => {
      this.queue.push({
        request: { id, ...params },
        resolve,
      });
      this.notify();
    });
  }

  public respond(id: string, approved: boolean): void {
    const idx = this.queue.findIndex((item) => item.request.id === id);
    if (idx === -1) return;
    const [removed] = this.queue.splice(idx, 1);
    removed.resolve(approved);
    this.notify();
  }

  /**
   * Guardrail preventing synthetic Fall 2026 demo records from being pushed to Google accounts
   * during automated sync. Manual exports explicitly triggered by the user are allowed on user content.
   */
  public isDemoRecord(record: any): boolean {
    if (!record) return false;
    if (record.isDemo === true) return true;
    const id = String(record.id || "");
    return id.startsWith("demo_");
  }
}

export const googleConfirmManager = new GoogleConfirmManagerService();
