/**
 * ConnectedDataflowBar (UI-12)
 * Lightweight FOUNDRY Glass strip embedded on canvas Application Cards whenever
 * approved connected edges exist for that element. Publishes bounded real payloads
 * via relationshipEngine.publishTypedData and displays live incoming snapshots.
 */
import React, { useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Send } from "lucide-react";
import { BoardElement, CanvasRelationship } from "../../types";
import { relationshipEngine } from "../../services/canvas/RelationshipEngine";
import type { ConnectedDataEnvelope, PortType } from "../../services/canvas/ConnectedDataflow";

interface ConnectedDataflowBarProps {
  element: BoardElement;
  boardId?: string;
  buildSnapshot: () => {
    portType: PortType;
    sourceRecordRefs: string[];
    inlinePayload: Record<string, unknown>;
  };
  onReceivePayload?: (envelope: ConnectedDataEnvelope) => void;
}

export const ConnectedDataflowBar: React.FC<ConnectedDataflowBarProps> = ({
  element,
  boardId = "default",
  buildSnapshot,
  onReceivePayload,
}) => {
  const [incoming, setIncoming] = useState<CanvasRelationship[]>([]);
  const [outgoing, setOutgoing] = useState<CanvasRelationship[]>([]);
  const [lastReceived, setLastReceived] = useState<ConnectedDataEnvelope | null>(null);
  const [sending, setSending] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    const syncEdges = () => {
      const rels = relationshipEngine.getForObject(element.id, boardId);
      setIncoming(rels.incoming);
      setOutgoing(rels.outgoing);
    };
    syncEdges();
    return relationshipEngine.subscribe(syncEdges);
  }, [element.id, boardId]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.type !== "foundry:connected-data" || !Array.isArray(data.envelopes)) return;
      for (const env of data.envelopes as ConnectedDataEnvelope[]) {
        if (env.destinationPanelId === element.id) {
          setLastReceived(env);
          onReceivePayload?.(env);
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [element.id, onReceivePayload]);

  if (incoming.length === 0 && outgoing.length === 0 && !lastReceived) {
    return null;
  }

  const handlePublishAll = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (outgoing.length === 0 || sending) return;
    setSending(true);
    setStatusMsg(null);
    const snap = buildSnapshot();
    let delivered = 0;
    let firstErr: string | null = null;
    for (const edge of outgoing) {
      try {
        await relationshipEngine.publishTypedData({
          workspaceId: boardId,
          connectionId: edge.id,
          sourcePanelId: element.id,
          sourcePort: edge.sourcePort || "output",
          sourcePortType: edge.sourcePortType || snap.portType,
          destinationPanelId: edge.toId,
          destinationPort: edge.destinationPort || "input",
          destinationPortType: edge.destinationPortType || snap.portType,
          dataType: edge.sourcePortType || snap.portType,
          inlinePayload: snap.inlinePayload,
          courseId: element.courseId || undefined,
          sourceRecordRefs: snap.sourceRecordRefs,
          permissionClassification: "student_scoped",
        });
        delivered += 1;
      } catch (err: any) {
        if (!firstErr) firstErr = err?.message || "Transfer blocked";
      }
    }
    setSending(false);
    if (delivered > 0) {
      setStatusMsg(`Sent ${delivered} snapshot${delivered > 1 ? "s" : ""}`);
    } else if (firstErr) {
      setStatusMsg(firstErr);
    }
  };

  return (
    <div
      className="px-2.5 py-1.5 border-t border-[var(--su-border)] bg-[var(--su-bg-nav)] flex flex-wrap items-center justify-between gap-2 text-[10px] shrink-0"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2 min-w-0 text-[var(--su-text-secondary)]">
        {incoming.length > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums" title="Connected inputs">
            <ArrowDownLeft size={11} className="text-[var(--su-accent)] shrink-0" />
            <span>{incoming.length} in</span>
          </span>
        )}
        {outgoing.length > 0 && (
          <span className="inline-flex items-center gap-1 tabular-nums" title="Connected outputs">
            <ArrowUpRight size={11} className="text-[var(--su-success)] shrink-0" />
            <span>{outgoing.length} out</span>
          </span>
        )}
        {lastReceived && (
          <span className="truncate text-[var(--su-accent)]" title={`Last received from ${lastReceived.sourcePanelId}`}>
            · Received {lastReceived.dataType.replace(/_/g, " ")}
          </span>
        )}
        {statusMsg && (
          <span className="truncate text-[var(--su-text-muted)]">· {statusMsg}</span>
        )}
      </div>
      {outgoing.length > 0 && (
        <button
          type="button"
          onClick={handlePublishAll}
          disabled={sending}
          className="su-btn px-2 py-0.5 !min-h-[24px] text-[10px] shrink-0"
          title="Publish live data snapshot to connected cards"
        >
          <Send size={10} />
          <span>{sending ? "Syncing…" : "Sync Output"}</span>
        </button>
      )}
    </div>
  );
};
