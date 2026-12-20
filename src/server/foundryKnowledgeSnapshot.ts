/**
 * FOUNDRY Phase 6 — Foundry Knowledge Snapshot builder (server side).
 *
 * Builds the cross-board snapshot of FOUNDRY document references and workflow
 * relationships from the authoritative FOUNDRY stores (boardStore elements +
 * sharedDatabase canvas_relationships). The snapshot is pushed to the Slate
 * host, which indexes it into the EXISTING Slate Notes Knowledge Graph.
 *
 * FOUNDRY remains the authoritative owner of boards, cards and relationships;
 * the Slate-side index is derived and rebuildable from this snapshot.
 *
 * Identity rules:
 *  - Canonical document entity: provider:documentId (one entity no matter how
 *    many cards/boards reference it — duplicate cards never duplicate entities)
 *  - Card identity: element id (per board)
 *  - Board identity: board id (imported/duplicated boards get fresh ids)
 *  - Relationship identity: relationship id (retained on every indexed edge)
 */

export interface FoundryKnowledgeSnapshot {
  version: 1;
  generatedAt: string;
  boards: Array<{ id: string; title: string }>;
  documents: Array<{ key: string; provider: string; documentId: string; title: string; sourceUrl: string | null }>;
  cards: Array<{ elementId: string; boardId: string; documentKey: string; title: string }>;
  relationships: Array<{
    id: string;
    boardId: string;
    fromId: string;
    toId: string;
    type: string;
    status: string;
    label: string | null;
    fromDocumentKey: string | null;
    toDocumentKey: string | null;
  }>;
}

interface SnapshotBoardStore {
  getAllBoards(): Promise<Array<{ id: string; title?: string }>>;
  getElements(boardId: string): Promise<Array<any>>;
}

function docKeyOf(provider: string, documentId: string): string {
  return `${provider}:${documentId}`;
}

export async function buildFoundryKnowledgeSnapshot(
  boardStore: SnapshotBoardStore,
  getRelationships: () => Array<Record<string, any>>
): Promise<FoundryKnowledgeSnapshot> {
  const boards = await boardStore.getAllBoards();
  const documents = new Map<string, { key: string; provider: string; documentId: string; title: string; sourceUrl: string | null }>();
  const cards: FoundryKnowledgeSnapshot["cards"] = [];
  const elementToDocKey = new Map<string, string>();

  for (const board of boards) {
    const elements = await boardStore.getElements(board.id);
    for (const el of elements) {
      const ref = el?.slateDocument;
      if (!ref || !ref.provider || !ref.documentId) continue;
      const key = docKeyOf(String(ref.provider), String(ref.documentId));
      if (!documents.has(key)) {
        documents.set(key, {
          key,
          provider: String(ref.provider),
          documentId: String(ref.documentId),
          title: String(ref.title || el.title || "Untitled document"),
          sourceUrl: ref.sourceUrl ? String(ref.sourceUrl) : null,
        });
      }
      cards.push({
        elementId: String(el.id),
        boardId: String(board.id),
        documentKey: key,
        title: String(el.title || ref.title || "Untitled document"),
      });
      elementToDocKey.set(String(el.id), key);
    }
  }

  const relationships = getRelationships()
    .filter((r) => r && r.id && r.boardId && r.fromId && r.toId && r.status !== "rejected")
    .map((r) => ({
      id: String(r.id),
      boardId: String(r.boardId),
      fromId: String(r.fromId),
      toId: String(r.toId),
      type: String(r.type || "related_to"),
      status: String(r.status || "approved"),
      label: r.label ? String(r.label) : null,
      fromDocumentKey: elementToDocKey.get(String(r.fromId)) || null,
      toDocumentKey: elementToDocKey.get(String(r.toId)) || null,
    }));

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    boards: boards.map((b) => ({ id: String(b.id), title: String(b.title || b.id) })),
    documents: Array.from(documents.values()),
    cards,
    relationships,
  };
}
