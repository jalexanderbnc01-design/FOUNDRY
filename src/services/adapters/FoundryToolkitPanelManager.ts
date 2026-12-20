import type { DesignDocument } from '../../../../Slate/apps/slate-ai-intelligence-toolkit/src/design-engine/types';
import { ExportServices } from '../../../../Slate/apps/slate-ai-intelligence-toolkit/src/design-engine/export/ExportServices';
import {
  fromDesignDocument,
  StoredPresentation,
  toDesignDocument,
} from '../presentation/presentationDocumentAdapter';

const PRESENTATIONS_API = '/api/academic/presentations';
const EXPORT_API = '/api/education/presentations/export';

export interface PresentationSession {
  sessionId: string;
  presentationId: string;
  revision: number;
  record: StoredPresentation;
}

export class PresentationConflictError extends Error {
  readonly currentRevision: number;

  constructor(currentRevision: number) {
    super(`This presentation was changed elsewhere (now revision ${currentRevision}). Your edits were not saved.`);
    this.name = 'PresentationConflictError';
    this.currentRevision = currentRevision;
  }
}

async function readBody(res: Response): Promise<any> {
  return res.json().catch(() => ({}));
}

async function saveToFolder(presentationId: string, format: 'html' | 'pptx', content: string): Promise<string> {
  const res = await fetch(`${PRESENTATIONS_API}/${encodeURIComponent(presentationId)}/save-export`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ format, content }),
  });
  const body = await readBody(res);
  if (!res.ok || !body.ok) {
    throw new Error(body.error || `Save failed (HTTP ${res.status}).`);
  }
  return String(body.path);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export class FoundryToolkitPanelManager {
  private sessions = new Map<string, PresentationSession>();

  async openPresentation(presentationId: string): Promise<{ session: PresentationSession; document: DesignDocument }> {
    const res = await fetch(`${PRESENTATIONS_API}/${encodeURIComponent(presentationId)}`);
    const body = await readBody(res);
    if (!res.ok || !body.presentation) {
      throw new Error(body.error || `Could not open presentation (HTTP ${res.status}).`);
    }
    const record = body.presentation as StoredPresentation;
    const session: PresentationSession = {
      sessionId: `presentation_session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      presentationId,
      revision: record.revision,
      record,
    };
    this.sessions.set(session.sessionId, session);
    return { session, document: toDesignDocument(record) };
  }

  async savePresentation(sessionId: string, doc: DesignDocument): Promise<PresentationSession> {
    const session = this.requireSession(sessionId);
    const flat = fromDesignDocument(doc, session.record.slides);
    const res = await fetch(`${PRESENTATIONS_API}/${encodeURIComponent(session.presentationId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        expectedRevision: session.revision,
        title: flat.title,
        slides: flat.slides,
        slideDocuments: flat.slideDocuments,
        deckTheme: flat.deckTheme,
      }),
    });
    const body = await readBody(res);
    if (res.status === 409) {
      throw new PresentationConflictError(Number(body.currentRevision ?? session.revision));
    }
    if (!res.ok || !body.presentation) {
      throw new Error(body.error || `Save failed (HTTP ${res.status}).`);
    }
    session.record = body.presentation as StoredPresentation;
    session.revision = session.record.revision;
    return session;
  }

  /** Renders the deck as PPTX on the server and saves it to the export folder. Returns the saved path. */
  async exportPptx(presentationId: string): Promise<string> {
    const res = await fetch(`${EXPORT_API}/pptx`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ presentationId }),
    });
    if (!res.ok) {
      const body = await readBody(res);
      throw new Error(body.error || `PowerPoint export failed (HTTP ${res.status}).`);
    }
    const base64 = bytesToBase64(new Uint8Array(await res.arrayBuffer()));
    return saveToFolder(presentationId, 'pptx', base64);
  }

  /** Builds the standalone HTML deck and saves it to the export folder. Returns the saved path. */
  exportHtml(presentationId: string, doc: DesignDocument): Promise<string> {
    return saveToFolder(presentationId, 'html', ExportServices.buildHtmlPresentation(doc));
  }

  closeSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  private requireSession(sessionId: string): PresentationSession {
    const session = this.sessions.get(sessionId);
    if (!session) throw new Error('Presentation session is no longer open. Reopen the presentation.');
    return session;
  }
}

export const foundryToolkitPanelManager = new FoundryToolkitPanelManager();
