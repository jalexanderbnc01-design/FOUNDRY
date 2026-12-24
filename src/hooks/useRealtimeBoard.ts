import { useState, useEffect, useRef, useCallback } from "react";
import {
  BoardElement,
  BoardPage,
  Point,
  UserPresence,
  ActivityLogItem,
  BoardOperation,
  BoardMetadata,
  LaserPoint,
  ReactionBurst,
  CreateElementOp,
  UpdateElementOp,
  DeleteElementOp,
  BatchCreateOp,
  BatchUpdateOp,
  BatchDeleteOp,
} from "../types";
import {
  createOperationId,
  createTransactionId,
  generateInverseOperation,
} from "../utils/undoManager";
import {
  DEFAULT_PAGE_ID,
  buildPageMetaElement,
  getBoardPages,
  getElementPageId,
  isPageMetaElement,
} from "../utils/boardPages";
import {
  saveStateManager,
  type PendingSaveOperation,
  type SaveStatus,
} from "../services/SaveStateManager";

const DEFAULT_BOARD_ID = "default";

const USER_COLORS = [
  "#3b82f6", // blue
  "#ec4899", // pink
  "#10b981", // emerald
  "#f59e0b", // amber
  "#8b5cf6", // purple
  "#06b6d4", // cyan
  "#f43f5e", // rose
  "#14b8a6", // teal
];

function getRandomUser() {
  const names = ["Alex Rivera", "Jordan Chen", "Taylor Morgan", "Morgan Blake", "Casey Kim", "Sam Patel"];
  const name = names[Math.floor(Math.random() * names.length)];
  const color = USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)];
  const id = "usr_" + Math.random().toString(36).substring(2, 8);
  return { id, name, color };
}

function getInitialBoardId(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get("boardId");
    if (requested) return requested;
    // Phase 8: restore the last active board only when the existing preference
    // allows it. URL board selection always wins.
    const settings = JSON.parse(localStorage.getItem("foundry_settings") || "{}");
    if (settings.saveRecovery?.restoreLastSession !== false) {
      const session = JSON.parse(localStorage.getItem("foundry.session.v1") || "null");
      if (typeof session?.boardId === "string" && session.boardId) return session.boardId;
    }
    return DEFAULT_BOARD_ID;
  } catch {
    return DEFAULT_BOARD_ID;
  }
}

export function useRealtimeBoard() {
  const [boardId, setBoardId] = useState<string>(getInitialBoardId);
  const currentBoardIdRef = useRef<string>(boardId);
  currentBoardIdRef.current = boardId;

  const [boardTitle, setBoardTitleState] = useState<string>("Collaborative Workspace");
  const [boardsList, setBoardsList] = useState<BoardMetadata[]>([]);
  const [isLoadingBoards, setIsLoadingBoards] = useState<boolean>(false);

  const [currentUser, setCurrentUser] = useState(() => {
    const saved = sessionStorage.getItem("miro_current_user");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
    const created = getRandomUser();
    sessionStorage.setItem("miro_current_user", JSON.stringify(created));
    return created;
  });

  const [elements, setElements] = useState<BoardElement[]>([]);
  const liveElementsRef = useRef(elements);
  liveElementsRef.current = elements;
  const [activeUsers, setActiveUsers] = useState<Record<string, UserPresence>>({});
  const [connectionStatus, setConnectionStatus] = useState<"connected" | "connecting" | "offline">("connecting");
  const committedElementsRef = useRef<BoardElement[]>([]);
  const boardRevisionRef = useRef(0);
  const hasUncheckpointedChangesRef = useRef(false);
  const draftBoardRef = useRef<string | null>(null);
  const draftTimerRef = useRef<number | null>(null);

  // UI-STD-001 Phase 7/8 — committed operation tracking. Failed/timed-out
  // operations remain pending so reconnect retry and durable recovery are possible.
  const pendingSavesRef = useRef<Map<string, { timeout: number | null; operation?: PendingSaveOperation }>>(new Map());
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [saveErrors, setSaveErrors] = useState(0);
  const [lastSaveError, setLastSaveError] = useState<string | null>(null);

  const scheduleDraftSave = useCallback(() => {
    if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
    draftTimerRef.current = window.setTimeout(() => {
      draftTimerRef.current = null;
      try {
        if (!saveStateManager.getAutosavePreferences().recoveryDrafts) return;
      } catch {
        return;
      }
      const boardId = currentBoardIdRef.current;
      const pending: PendingSaveOperation[] = [];
      pendingSavesRef.current.forEach((entry) => {
        if (entry.operation?.boardId === boardId) pending.push(entry.operation);
      });
      if (pending.length === 0) {
        if (draftBoardRef.current) {
          const previousBoard = draftBoardRef.current;
          draftBoardRef.current = null;
          void saveStateManager.clearRecoveryDrafts(previousBoard).catch(() => {});
        }
        return;
      }
      draftBoardRef.current = boardId;
      void saveStateManager.saveRecoveryDraft({
        boardId,
        elements: committedElementsRef.current,
        baseRevision: boardRevisionRef.current,
        revision: boardRevisionRef.current,
        pendingOperations: pending.map((operation) => ({
          id: operation.id,
          kind: operation.kind,
          retryCount: operation.retryCount,
        })),
      }).catch(() => {
        // A draft failure must not be reported as a confirmed board save.
        setSaveStatus((previous) => previous === "saved" ? "failed" : previous);
      });
    }, 600);
  }, []);

  const resolveSaveToken = useCallback((token: string, ok: boolean, data?: any) => {
    if (!token) return;
    const entry = pendingSavesRef.current.get(token);
    if (!entry) return;
    if (entry.timeout !== null) window.clearTimeout(entry.timeout);
    if (ok) {
      pendingSavesRef.current.delete(token);
      if (typeof data?.boardRevision === "number") boardRevisionRef.current = data.boardRevision;
      setLastSavedAt(Date.now());
      setLastSaveError(null);
      setSaveStatus(pendingSavesRef.current.size > 0 ? "saving" : "saved");
    } else {
      const code = String(data?.code || "PERSISTENCE_FAILED");
      if (entry.operation) {
        entry.operation.retryCount += 1;
        entry.operation.lastError = String(data?.error || code);
      }
      setSaveErrors((count) => count + 1);
      setLastSaveError(String(data?.error || code));
      setSaveStatus(code.includes("CONFLICT") ? "conflict" : "failed");
    }
    scheduleDraftSave();
  }, [scheduleDraftSave]);

  const trackSaveToken = useCallback(
    (token: string, operation?: PendingSaveOperation) => {
      const previous = pendingSavesRef.current.get(token);
      if (previous?.timeout !== null && previous?.timeout !== undefined) window.clearTimeout(previous.timeout);
      const timeout = window.setTimeout(() => resolveSaveToken(token, false, { code: "ACK_TIMEOUT", error: "Persistence acknowledgment timed out" }), 10000);
      pendingSavesRef.current.set(token, { timeout, operation: operation || previous?.operation });
      hasUncheckpointedChangesRef.current = true;
      setSaveStatus("saving");
      scheduleDraftSave();
    },
    [resolveSaveToken, scheduleDraftSave],
  );
  const [activityHistory, setActivityHistory] = useState<ActivityLogItem[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const cursorThrottleTimer = useRef<number | null>(null);
  const lastCursorSent = useRef<Point | null>(null);
  const transientBroadcastTimer = useRef<number | null>(null);
  const pendingTransientBroadcast = useRef<Record<string, unknown> | null>(null);

  // Operation-Based Multiplayer Undo / Redo history scoped per page
  const activePageIdRef = useRef<string>(DEFAULT_PAGE_ID);
  const undoStacksByPageRef = useRef<Map<string, BoardOperation[]>>(new Map());
  const redoStacksByPageRef = useRef<Map<string, BoardOperation[]>>(new Map());
  const getUndoStack = useCallback((pageId = activePageIdRef.current) => {
    let stack = undoStacksByPageRef.current.get(pageId);
    if (!stack) {
      stack = [];
      undoStacksByPageRef.current.set(pageId, stack);
    }
    return stack;
  }, []);
  const getRedoStack = useCallback((pageId = activePageIdRef.current) => {
    let stack = redoStacksByPageRef.current.get(pageId);
    if (!stack) {
      stack = [];
      redoStacksByPageRef.current.set(pageId, stack);
    }
    return stack;
  }, []);
  const [, setHistoryVersion] = useState(0);
  const [conflictNotice, setConflictNotice] = useState<{ message: string; timestamp: number } | null>(null);

  // Real-time collaborative laser trails and reaction bursts
  const [peerLaserPoints, setPeerLaserPoints] = useState<LaserPoint[]>([]);
  const [activeReactions, setActiveReactions] = useState<ReactionBurst[]>([]);
  const [syncedSlideIndex, setSyncedSlideIndex] = useState<number | null>(null);

  // Stable reference to switchBoard function for early lifecycle/event callbacks
  const switchBoardRef = useRef<(id: string) => Promise<void>>(() => Promise.resolve());

  // Fetch boards list from server
  const refreshBoards = useCallback(async () => {
    try {
      setIsLoadingBoards(true);
      const res = await fetch("/api/boards");
      const data = await res.json();
      if (Array.isArray(data.boards)) {
        setBoardsList(data.boards);
        const currentMeta = data.boards.find((b: BoardMetadata) => b.id === currentBoardIdRef.current);
        if (currentMeta && currentMeta.title) {
          setBoardTitleState(currentMeta.title);
        }
      }
    } catch (err) {
      console.error("Failed to load boards list:", err);
    } finally {
      setIsLoadingBoards(false);
    }
  }, []);

  // Update board title and persist via PATCH /api/boards/:id
  const setBoardTitle = useCallback(async (newTitle: string) => {
    const targetBoardId = currentBoardIdRef.current;
    setBoardTitleState(newTitle);
    setBoardsList((prev) =>
      prev.map((b) => (b.id === targetBoardId ? { ...b, title: newTitle, updatedAt: Date.now() } : b))
    );
    try {
      await fetch(`/api/boards/${targetBoardId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle }),
      });
    } catch (err) {
      console.error("Failed to persist board title:", err);
    }
  }, []);

  // Record an operation into the active page's undo stack and clear its redo stack
  const recordOperation = useCallback((op: BoardOperation) => {
    const undoStack = getUndoStack(activePageIdRef.current);
    undoStack.push(op);
    if (undoStack.length > 50) {
      undoStack.shift();
    }
    redoStacksByPageRef.current.set(activePageIdRef.current, []);
    setHistoryVersion((v) => v + 1);
  }, [getUndoStack]);

  const setHistoryPage = useCallback((pageId: string) => {
    const nextId = pageId || DEFAULT_PAGE_ID;
    if (activePageIdRef.current !== nextId) {
      activePageIdRef.current = nextId;
      setHistoryVersion((v) => v + 1);
    }
  }, []);

  // Update elements state safely
  const updateElementsLocally = useCallback((newElementsOrUpdater: BoardElement[] | ((prev: BoardElement[]) => BoardElement[])) => {
    setElements((prev) => {
      return typeof newElementsOrUpdater === "function" ? newElementsOrUpdater(prev) : newElementsOrUpdater;
    });
  }, []);

  // Recovery drafts use this committed-only view. Transient drag updates never
  // enter it, even if the visible canvas is currently mid-gesture.
  const updateCommittedElements = useCallback((newElementsOrUpdater: BoardElement[] | ((prev: BoardElement[]) => BoardElement[])) => {
    setElements((prev) => {
      const next = typeof newElementsOrUpdater === "function" ? newElementsOrUpdater(prev) : newElementsOrUpdater;
      committedElementsRef.current = next;
      return next;
    });
  }, []);

  // Broadcast helper
  const sendNetworkEvent = useCallback((msg: any) => {
    const payload = { boardId: currentBoardIdRef.current, ...msg };
    // 1. Via WebSocket
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
    // 2. Via BroadcastChannel for local tabs
    if (bcRef.current) {
      try {
        bcRef.current.postMessage({ ...payload, senderId: currentUser.id });
      } catch (e) {}
    }
  }, [currentUser.id]);

  // Phase 10: local transient geometry stays immediate, while collaboration
  // broadcasts are coalesced to one trailing message per 40 ms window. A
  // committed operation always cancels the pending transient frame so an older
  // drag position can never be delivered after the final committed state.
  const cancelTransientBroadcast = useCallback(() => {
    if (transientBroadcastTimer.current !== null) {
      window.clearTimeout(transientBroadcastTimer.current);
      transientBroadcastTimer.current = null;
    }
    pendingTransientBroadcast.current = null;
  }, []);

  const sendTransientNetworkEvent = useCallback((msg: Record<string, unknown>) => {
    pendingTransientBroadcast.current = msg;
    if (transientBroadcastTimer.current !== null) return;
    transientBroadcastTimer.current = window.setTimeout(() => {
      transientBroadcastTimer.current = null;
      const pending = pendingTransientBroadcast.current;
      pendingTransientBroadcast.current = null;
      if (pending) sendNetworkEvent(pending);
    }, 40);
  }, [sendNetworkEvent]);

  const queueCommittedSave = useCallback((token: string, message: Record<string, unknown>, boardId = currentBoardIdRef.current) => {
    cancelTransientBroadcast();
    const operation: PendingSaveOperation = {
      id: token,
      boardId,
      kind: String(message.type || "committed-save"),
      message,
      createdAt: Date.now(),
      retryCount: 0,
    };
    trackSaveToken(token, operation);
    sendNetworkEvent(message);
  }, [sendNetworkEvent, trackSaveToken, cancelTransientBroadcast]);

  // Handle incoming messages from WS or BroadcastChannel
  const handleIncomingMessage = useCallback((data: any) => {
    // If message is tagged with another boardId, discard it
    if (data.boardId && data.boardId !== currentBoardIdRef.current) {
      return;
    }

    const updateFromServer = (updater: (prev: BoardElement[]) => BoardElement[]) => {
      setElements((prev) => {
        const next = updater(prev);
        if (!data.transient) committedElementsRef.current = next;
        return next;
      });
    };

    switch (data.type) {
      // UI-STD-001 Phase 7 — persistence confirmations from the server.
      case "persistence:ack": {
        resolveSaveToken(String(data.clientToken ?? data.operationId ?? ""), true, data);
        break;
      }
      case "persistence:error": {
        resolveSaveToken(String(data.clientToken ?? data.operationId ?? ""), false, data);
        break;
      }

      case "board:init":
      case "board:synced":
      case "board:sync": {
        if (typeof data.revision === "number") boardRevisionRef.current = data.revision;
        if (Array.isArray(data.elements)) {
          setElements(data.elements);
          committedElementsRef.current = data.elements;
        }
        if (Array.isArray(data.users)) {
          const userMap: Record<string, UserPresence> = {};
          data.users.forEach((u: UserPresence) => {
            if (u.id !== currentUser.id) userMap[u.id] = u;
          });
          setActiveUsers(userMap);
        }
        if (Array.isArray(data.history)) {
          setActivityHistory(data.history);
        }
        break;
      }

      case "cursor:update": {
        if (data.userId && data.userId !== currentUser.id) {
          setActiveUsers((prev) => {
            const existing = prev[data.userId] || {
              id: data.userId,
              name: "Collaborator",
              color: "#3b82f6",
              lastActive: Date.now(),
            };
            return {
              ...prev,
              [data.userId]: {
                ...existing,
                cursor: data.cursor,
                selectedIds: data.selectedIds,
                lastActive: Date.now(),
              },
            };
          });
        }
        break;
      }

      case "user:join": {
        if (data.user && data.user.id !== currentUser.id) {
          setActiveUsers((prev) => ({
            ...prev,
            [data.user.id]: data.user,
          }));
        }
        break;
      }

      case "user:leave": {
        if (data.userId) {
          setActiveUsers((prev) => {
            const copy = { ...prev };
            delete copy[data.userId];
            return copy;
          });
        }
        break;
      }

      case "element:created": {
        if (data.element) {
          updateFromServer((prev) => {
            if (prev.some((e) => e.id === data.element.id)) return prev;
            return [...prev, data.element];
          });
        }
        break;
      }

      case "element:updated": {
        if (data.element) {
          updateFromServer((prev) =>
            prev.map((el) => (el.id === data.element.id ? { ...el, ...data.element } : el))
          );
        }
        break;
      }

      case "elements:batch_updated": {
        if (Array.isArray(data.elements)) {
          const updateMap = new Map<string, BoardElement>(data.elements.map((e: BoardElement) => [e.id, e]));
          updateFromServer((prev) => {
            const seen = new Set<string>();
            const mapped = prev.map((el) => {
              seen.add(el.id);
              const updatedItem = updateMap.get(el.id);
              return updatedItem ? { ...el, ...updatedItem } : el;
            });
            const appended = (data.elements as BoardElement[]).filter((el) => !seen.has(el.id));
            return appended.length > 0 ? [...mapped, ...appended] : mapped;
          });
        }
        break;
      }

      case "element:deleted": {
        if (data.id) {
          updateFromServer((prev) => prev.filter((el) => el.id !== data.id));
        }
        break;
      }

      case "elements:batch_deleted": {
        if (Array.isArray(data.ids)) {
          const idSet = new Set(data.ids);
          updateFromServer((prev) => prev.filter((el) => !idSet.has(el.id)));
        }
        break;
      }

      case "activity:new": {
        if (data.item) {
          setActivityHistory((prev) => [...prev.slice(-99), data.item]);
        }
        break;
      }

      case "operation:conflict": {
        resolveSaveToken(String(data.operationId || ""), false, { ...data, code: "OPERATION_CONFLICT" });
        if (data.reason) {
          setConflictNotice({
            message: data.reason,
            timestamp: Date.now(),
          });
        }
        break;
      }

      case "operation:conflict_resolved": {
        if (data.reason) {
          setConflictNotice({
            message: data.reason,
            timestamp: Date.now(),
          });
        }
        break;
      }

      case "laser:point": {
        if (data.point && data.userId !== currentUser.id) {
          const pt: LaserPoint = {
            x: data.point.x,
            y: data.point.y,
            color: data.color || "#ef4444",
            userId: data.userId,
            userName: data.userName,
            timestamp: Date.now(),
          };
          setPeerLaserPoints((prev) => [...prev.slice(-150), pt]);
        }
        break;
      }

      case "reaction:burst": {
        if (data.emoji) {
          const rx: ReactionBurst = {
            id: data.id || "rx_" + Math.random().toString(36).substring(2, 9),
            emoji: data.emoji,
            x: data.point?.x ?? (window.innerWidth / 2 + (Math.random() * 200 - 100)),
            y: data.point?.y ?? (window.innerHeight - 100),
            userId: data.userId || "peer",
            userName: data.userName || "Team",
            timestamp: Date.now(),
          };
          setActiveReactions((prev) => [...prev.slice(-30), rx]);
        }
        break;
      }

      case "presentation:slide": {
        if (typeof data.slideIndex === "number" && data.userId !== currentUser.id) {
          setSyncedSlideIndex(data.slideIndex);
        }
        break;
      }

      case "board:deleted": {
        const fallback = data.fallbackBoardId || DEFAULT_BOARD_ID;
        setConflictNotice({
          message: "The current board was deleted by a teammate. Migrated to primary workspace.",
          timestamp: Date.now(),
        });
        refreshBoards();
        switchBoardRef.current(fallback);
        break;
      }
    }
  }, [currentUser.id, refreshBoards, resolveSaveToken]);

  // Periodic cleanup for fading laser points and reaction bursts
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setPeerLaserPoints((prev) => (prev.length === 0 ? prev : prev.filter((p) => now - p.timestamp < 1500)));
      setActiveReactions((prev) => (prev.length === 0 ? prev : prev.filter((r) => now - r.timestamp < 4000)));
    }, 300);
    return () => clearInterval(timer);
  }, []);

  // UI-STD-001 Phase 8 — retry only unconfirmed committed operations. The
  // original operation ID and payload are reused; the server receipt gate
  // prevents a confirmed retry from writing twice.
  const retryPendingSaves = useCallback(() => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    pendingSavesRef.current.forEach((entry) => {
      const operation = entry.operation;
      if (!operation) return;
      operation.retryCount += 1;
      const message = { ...operation.message, baseBoardRevision: boardRevisionRef.current };
      operation.message = message;
      trackSaveToken(operation.id, operation);
      sendNetworkEvent(message);
    });
  }, [sendNetworkEvent, trackSaveToken]);

  const flushPendingSaves = useCallback(async () => {
    if (pendingSavesRef.current.size === 0) return;
    retryPendingSaves();
    const started = Date.now();
    while (pendingSavesRef.current.size > 0 && Date.now() - started < 2500) {
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }
  }, [retryPendingSaves]);

  const createCheckpoint = useCallback(async (name = "", reason = "manual") => {
    const preferences = saveStateManager.getAutosavePreferences();
    const result = await saveStateManager.createCheckpoint(
      currentBoardIdRef.current,
      name,
      reason,
      preferences.checkpointRetention,
    );
    hasUncheckpointedChangesRef.current = false;
    return result;
  }, []);

  const saveNow = useCallback(async () => {
    await flushPendingSaves();
    if (pendingSavesRef.current.size > 0) {
      const error = new Error("Some changes are still pending; Save Now did not confirm them") as Error & { code?: string };
      error.code = "SAVE_PENDING";
      setSaveStatus("failed");
      throw error;
    }
    const result = await createCheckpoint("Manual save", "manual-save");
    setLastSavedAt(Date.now());
    setSaveStatus("saved");
    return result;
  }, [createCheckpoint, flushPendingSaves]);

  // Connect WebSocket and BroadcastChannel
  useEffect(() => {
    refreshBoards();

    // 1. BroadcastChannel for fast multi-tab sync
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel("miro_whiteboard_sync");
      bcRef.current = bc;
      bc.onmessage = (event) => {
        const msg = event.data;
        if (!msg || msg.senderId === currentUser.id) return;
        handleIncomingMessage(msg);
      };
    } catch (e) {
      console.log("BroadcastChannel unavailable");
    }

    // 2. WebSocket connection
    let ws: WebSocket | null = null;
    let reconnectTimeout: number | null = null;

    function connectWs() {
      setConnectionStatus("connecting");
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}/ws`;

      try {
        ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          setConnectionStatus("connected");
          // Announce presence with current boardId
          ws?.send(
            JSON.stringify({
              type: "user:init",
              boardId: currentBoardIdRef.current,
              user: currentUser,
            })
          );
          // Reconnect retries use the same operation IDs; confirmed receipts
          // are acknowledged by the server without a duplicate write.
          retryPendingSaves();
        };

        ws.onmessage = (e) => {
          try {
            const data = JSON.parse(e.data);
            handleIncomingMessage(data);
          } catch (err) {
            console.error("Error parsing WS message:", err);
          }
        };

        ws.onclose = () => {
          setConnectionStatus("offline");
          reconnectTimeout = window.setTimeout(connectWs, 3000);
        };

        ws.onerror = () => {
          setConnectionStatus("offline");
        };
      } catch (err) {
        setConnectionStatus("offline");
        reconnectTimeout = window.setTimeout(connectWs, 3000);
      }
    }

    connectWs();

    // Fetch initial board state
    fetch(`/api/board?boardId=${currentBoardIdRef.current}`)
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.revision === "number") boardRevisionRef.current = data.revision;
        if (data.elements) {
          setElements(data.elements);
          committedElementsRef.current = data.elements;
        }
      })
      .catch(() => {});

    fetch(`/api/board/history?boardId=${currentBoardIdRef.current}`)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.history)) {
          setActivityHistory(data.history);
        }
      })
      .catch(() => {});

    return () => {
      cancelTransientBroadcast();
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (ws) ws.close();
      if (bc) bc.close();
    };
  }, [currentUser, handleIncomingMessage, refreshBoards, retryPendingSaves, cancelTransientBroadcast]);

  // Switch board logic
  const switchBoard = useCallback(async (targetBoardId: string) => {
    cancelTransientBroadcast();
    if (!targetBoardId) targetBoardId = DEFAULT_BOARD_ID;
    if (targetBoardId !== currentBoardIdRef.current) {
      try {
        if (saveStateManager.getAutosavePreferences().saveBeforeBoardSwitch) {
          await flushPendingSaves();
        }
      } catch { /* retain pending work and continue with the explicit board switch */ }
    }
    setBoardId(targetBoardId);
    currentBoardIdRef.current = targetBoardId;

    // Clear all per-page undo and redo stacks when switching boards
    undoStacksByPageRef.current.clear();
    redoStacksByPageRef.current.clear();
    activePageIdRef.current = DEFAULT_PAGE_ID;
    setHistoryVersion((v) => v + 1);

    // Update browser URL query params
    try {
      const url = new URL(window.location.href);
      if (targetBoardId === DEFAULT_BOARD_ID) {
        url.searchParams.delete("boardId");
      } else {
        url.searchParams.set("boardId", targetBoardId);
      }
      window.history.pushState({}, "", url.toString());
    } catch {}

    // Find and set board title from boards list
    const foundMeta = boardsList.find((b) => b.id === targetBoardId);
    if (foundMeta) {
      setBoardTitleState(foundMeta.title);
    }

    // Send board:switch WS message
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: "board:switch",
          boardId: targetBoardId,
        })
      );
    }

    // Fetch board elements & history immediately
    try {
      const [boardRes, historyRes] = await Promise.all([
        fetch(`/api/board?boardId=${targetBoardId}`),
        fetch(`/api/board/history?boardId=${targetBoardId}`),
      ]);
      const boardData = await boardRes.json();
      if (boardData.elements) {
        setElements(boardData.elements);
        committedElementsRef.current = boardData.elements;
      }
      const histData = await historyRes.json();
      if (Array.isArray(histData.history)) {
        setActivityHistory(histData.history);
      }
    } catch (e) {
      console.error("Failed fetching board data after switch:", e);
    }
  }, [boardsList, flushPendingSaves, cancelTransientBroadcast]);

  switchBoardRef.current = switchBoard;

  // Create new board
  const createBoard = useCallback(async (title?: string, template: "blank" | "starter" = "blank") => {
    try {
      const res = await fetch("/api/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title || "Untitled Board",
          template,
        }),
      });
      const data = await res.json();
      if (data.board) {
        await refreshBoards();
        await switchBoard(data.board.id);
        return data.board;
      }
    } catch (err) {
      console.error("Failed to create new board:", err);
    }
    return null;
  }, [refreshBoards, switchBoard]);

  // Delete board
  const deleteBoard = useCallback(async (targetBoardId: string) => {
    if (targetBoardId === DEFAULT_BOARD_ID) {
      console.warn("Cannot delete default workspace board");
      return false;
    }
    try {
      const res = await fetch(`/api/boards/${targetBoardId}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        await refreshBoards();
        if (currentBoardIdRef.current === targetBoardId) {
          await switchBoard(DEFAULT_BOARD_ID);
        }
        return true;
      }
    } catch (err) {
      console.error("Failed to delete board:", err);
    }
    return false;
  }, [refreshBoards, switchBoard]);

  const duplicateBoard = useCallback(async (targetBoardId = currentBoardIdRef.current) => {
    try {
      const res = await fetch(`/api/boards/${encodeURIComponent(targetBoardId)}/duplicate`, { method: "POST" });
      const data = await res.json();
      if (res.ok && data.board) {
        await refreshBoards();
        await switchBoard(data.board.id);
        return data.board;
      }
    } catch (err) {
      console.error("Failed to duplicate board:", err);
    }
    return null;
  }, [refreshBoards, switchBoard]);

  // Apply an operation locally to state
  const applyOperationLocally = useCallback((op: BoardOperation) => {
    updateCommittedElements((prev) => {
      switch (op.type) {
        case "create": {
          if (prev.some((e) => e.id === op.element.id)) {
            return prev.map((e) => (e.id === op.element.id ? op.element : e));
          }
          return [...prev, op.element];
        }
        case "delete": {
          return prev.filter((e) => e.id !== op.elementId);
        }
        case "update": {
          return prev.map((e) => (e.id === op.elementId ? { ...e, ...op.after } : e));
        }
        case "batch_create": {
          const newMap = new Map(op.elements.map((e) => [e.id, e]));
          const unchanged = prev.filter((e) => !newMap.has(e.id));
          return [...unchanged, ...op.elements];
        }
        case "batch_delete": {
          const delIds = new Set(op.elements.map((e) => e.id));
          return prev.filter((e) => !delIds.has(e.id));
        }
        case "batch_update": {
          const updateMap = new Map(op.updates.map((u) => [u.id, u.after]));
          return prev.map((e) => {
            const after = updateMap.get(e.id);
            return after ? { ...e, ...after } : e;
          });
        }
      }
    });
  }, [updateCommittedElements]);

  // Mutations
  const createElement = useCallback((element: BoardElement, description?: string) => {
    const currentId = currentBoardIdRef.current;
    const taggedElement: BoardElement = isPageMetaElement(element) || element.pageId
      ? element
      : { ...element, pageId: activePageIdRef.current };
    const op: CreateElementOp = {
      type: "create",
      operationId: createOperationId(),
      transactionId: createTransactionId(),
      boardId: currentId,
      actorId: currentUser.id,
      actorName: currentUser.name,
      timestamp: Date.now(),
      description: description || `Create ${taggedElement.type}`,
      element: JSON.parse(JSON.stringify(taggedElement)),
    };
    recordOperation(op);
    updateCommittedElements((prev) => [...prev, taggedElement]);
    queueCommittedSave(op.operationId, { type: "element:create", boardId: currentId, element: taggedElement, clientToken: op.operationId });
  }, [currentUser, recordOperation, updateCommittedElements, queueCommittedSave]);

  const updateElement = useCallback((id: string, partial: Partial<BoardElement>, recordHistory = true, description?: string) => {
    const currentId = currentBoardIdRef.current;
    if (recordHistory) {
      updateCommittedElements((prev) => {
        const before = prev.find((el) => el.id === id);
        if (before) {
          const after: BoardElement = { ...before, ...partial };
          const op: UpdateElementOp = {
            type: "update",
            operationId: createOperationId(),
            transactionId: createTransactionId(),
            boardId: currentId,
            actorId: currentUser.id,
            actorName: currentUser.name,
            timestamp: Date.now(),
            description: description || `Update ${before.type}`,
            elementId: id,
            before: JSON.parse(JSON.stringify(before)),
            after: JSON.parse(JSON.stringify(after)),
            baseRevision: before.revision,
          };
          recordOperation(op);
        }
        return prev.map((el) => (el.id === id ? { ...el, ...partial } : el));
      });
    } else {
      updateElementsLocally((prev) =>
        prev.map((el) => (el.id === id ? { ...el, ...partial } : el))
      );
    }
    // UI-STD-001 Phase 7/8: committed updates carry a unique clientToken so
    // acknowledgments, retries and durable recovery share one operation ID.
    const token = recordHistory ? createOperationId() : null;
    if (token) {
      queueCommittedSave(token, {
        type: "element:update",
        boardId: currentId,
        element: { id, ...partial },
        clientToken: token,
      });
    } else {
      sendTransientNetworkEvent({ type: "element:update", boardId: currentId, element: { id, ...partial }, transient: true });
    }
  }, [currentUser, recordOperation, updateElementsLocally, updateCommittedElements, sendTransientNetworkEvent, queueCommittedSave]);

  const batchUpdateElements = useCallback((updated: BoardElement[], recordHistory = true, description?: string) => {
    const currentId = currentBoardIdRef.current;
    const updateMap = new Map<string, BoardElement>(updated.map((e) => [e.id, e]));
    if (recordHistory) {
      updateCommittedElements((prev) => {
        const updatesList: { id: string; before: BoardElement; after: BoardElement; baseRevision?: number }[] = [];
        updated.forEach((after) => {
          const before = prev.find((el) => el.id === after.id) || after;
          updatesList.push({
            id: after.id,
            before: JSON.parse(JSON.stringify(before)),
            after: JSON.parse(JSON.stringify(after)),
            baseRevision: before.revision,
          });
        });

        if (updatesList.length > 0) {
          const op: BatchUpdateOp = {
            type: "batch_update",
            operationId: createOperationId(),
            transactionId: createTransactionId(),
            boardId: currentId,
            actorId: currentUser.id,
            actorName: currentUser.name,
            timestamp: Date.now(),
            description: description || `Update ${updated.length} elements`,
            updates: updatesList,
          };
          recordOperation(op);
        }

        return prev.map((el) => {
          const item = updateMap.get(el.id);
          return item ? { ...el, ...item } : el;
        });
      });
    } else {
      updateElementsLocally((prev) =>
        prev.map((el) => {
          const item = updateMap.get(el.id);
          return item ? { ...el, ...item } : el;
        })
      );
    }
    const token = recordHistory ? createOperationId() : null;
    if (token) {
      queueCommittedSave(token, {
        type: "elements:batch_update",
        boardId: currentId,
        elements: updated,
        clientToken: token,
      });
    } else {
      sendTransientNetworkEvent({ type: "elements:batch_update", boardId: currentId, elements: updated, transient: true });
    }
  }, [currentUser, recordOperation, updateElementsLocally, updateCommittedElements, sendTransientNetworkEvent, queueCommittedSave]);

  const deleteElement = useCallback((id: string, description?: string) => {
    const currentId = currentBoardIdRef.current;
    updateCommittedElements((prev) => {
      const before = prev.find((el) => el.id === id);
      if (before) {
        const op: DeleteElementOp = {
          type: "delete",
          operationId: createOperationId(),
          transactionId: createTransactionId(),
          boardId: currentId,
          actorId: currentUser.id,
          actorName: currentUser.name,
          timestamp: Date.now(),
          description: description || `Delete ${before.type}`,
          elementId: id,
          before: JSON.parse(JSON.stringify(before)),
          baseRevision: before.revision,
        };
        recordOperation(op);
      }
      return prev.filter((el) => el.id !== id);
    });
    const token = createOperationId();
    queueCommittedSave(token, { type: "element:delete", boardId: currentId, id, clientToken: token });
  }, [currentUser, recordOperation, updateCommittedElements, queueCommittedSave]);

  const deleteElements = useCallback((ids: string[], description?: string) => {
    const currentId = currentBoardIdRef.current;
    const idSet = new Set(ids);
    updateCommittedElements((prev) => {
      const beforeElements = prev.filter((el) => idSet.has(el.id));
      if (beforeElements.length > 0) {
        const op: BatchDeleteOp = {
          type: "batch_delete",
          operationId: createOperationId(),
          transactionId: createTransactionId(),
          boardId: currentId,
          actorId: currentUser.id,
          actorName: currentUser.name,
          timestamp: Date.now(),
          description: description || `Delete ${beforeElements.length} elements`,
          elements: JSON.parse(JSON.stringify(beforeElements)),
        };
        recordOperation(op);
      }
      return prev.filter((el) => !idSet.has(el.id));
    });
    const token = createOperationId();
    queueCommittedSave(token, { type: "elements:batch_delete", boardId: currentId, ids, clientToken: token });
  }, [currentUser, recordOperation, updateCommittedElements, queueCommittedSave]);

  const replaceBoard = useCallback((newElements: BoardElement[]) => {
    const currentId = currentBoardIdRef.current;
    updateCommittedElements(newElements);
    const token = createOperationId();
    queueCommittedSave(token, { type: "board:replace", boardId: currentId, elements: newElements, clientToken: token });
  }, [updateCommittedElements, queueCommittedSave]);

  const tagOperationWithActivePage = useCallback((op: BoardOperation): BoardOperation => {
    const pageId = activePageIdRef.current || DEFAULT_PAGE_ID;
    if (op.type === "create" && !isPageMetaElement(op.element) && !op.element.pageId) {
      return { ...op, element: { ...op.element, pageId } };
    }
    if (op.type === "batch_create") {
      return {
        ...op,
        elements: op.elements.map((el) => (isPageMetaElement(el) || el.pageId ? el : { ...el, pageId })),
      };
    }
    return op;
  }, []);

  // Persist hidden page-meta element without polluting per-page undo/redo stacks.
  const savePageMeta = useCallback((nextPages: BoardPage[]) => {
    const currentId = currentBoardIdRef.current;
    const existingMeta = committedElementsRef.current.find(isPageMetaElement);
    const metaEl = buildPageMetaElement(nextPages, existingMeta);
    updateCommittedElements((prev) => {
      const has = prev.some(isPageMetaElement);
      return has
        ? prev.map((el) => (isPageMetaElement(el) ? metaEl : el))
        : [...prev, metaEl];
    });
    const token = createOperationId();
    queueCommittedSave(token, {
      type: existingMeta ? "element:update" : "element:create",
      boardId: currentId,
      element: metaEl,
      clientToken: token,
    });
  }, [updateCommittedElements, queueCommittedSave]);

  const duplicatePageState = useCallback((clonedElements: BoardElement[], nextPages: BoardPage[]) => {
    const base = committedElementsRef.current;
    const existingMeta = base.find(isPageMetaElement);
    const metaEl = buildPageMetaElement(nextPages, existingMeta);
    const withoutMeta = base.filter((el) => !isPageMetaElement(el));
    const nextElements = [...withoutMeta, ...clonedElements, metaEl];
    replaceBoard(nextElements);
  }, [replaceBoard]);

  const deletePageState = useCallback((targetPageId: string, nextPages: BoardPage[]) => {
    const base = committedElementsRef.current;
    const existingPages = getBoardPages(base);
    const legacyPageId = existingPages[0]?.id || DEFAULT_PAGE_ID;
    const existingMeta = base.find(isPageMetaElement);
    const metaEl = buildPageMetaElement(nextPages, existingMeta);
    const nextFallbackPageId = nextPages[0]?.id || DEFAULT_PAGE_ID;

    // Keep elements from all surviving pages; if the original Page 1 is deleted,
    // stamp surviving legacy elements with their explicit page ID so they don't shift.
    const surviving = base
      .filter((el) => !isPageMetaElement(el))
      .filter((el) => getElementPageId(el, legacyPageId) !== targetPageId)
      .map((el) => {
        if (!el.pageId && targetPageId === legacyPageId) {
          return { ...el, pageId: nextFallbackPageId };
        }
        return el;
      });

    undoStacksByPageRef.current.delete(targetPageId);
    redoStacksByPageRef.current.delete(targetPageId);
    replaceBoard([...surviving, metaEl]);
    setHistoryVersion((v) => v + 1);
  }, [replaceBoard]);

  // Commit an explicit completed gesture transaction. Canvas has already
  // applied the transient visual state; send the final operation once so the
  // server persists it and returns the Phase 7/8 acknowledgment.
  const commitOperation = useCallback((rawOp: BoardOperation) => {
    const op = tagOperationWithActivePage(rawOp);
    if (op.type === "create" || op.type === "batch_create") {
      applyOperationLocally(op);
    } else {
      // The gesture is complete: promote its final visible geometry into the
      // committed snapshot once; earlier transient frames stay excluded.
      committedElementsRef.current = liveElementsRef.current;
    }
    recordOperation(op);
    queueCommittedSave(op.operationId, {
      type: "operation:apply",
      boardId: op.boardId || currentBoardIdRef.current,
      operation: op,
      description: op.description,
    }, op.boardId || currentBoardIdRef.current);
  }, [tagOperationWithActivePage, applyOperationLocally, recordOperation, queueCommittedSave]);

  // Execute, record, and broadcast a transactional BoardOperation (used by Stage 5 AI & Layouts)
  const executeOperation = useCallback((rawOp: BoardOperation) => {
    const op = tagOperationWithActivePage(rawOp);
    applyOperationLocally(op);
    recordOperation(op);
    // UI-STD-001 Phase 7/8: operation commits are tracked by their operationId.
    if (op.operationId) {
      queueCommittedSave(op.operationId, {
        type: "operation:apply",
        boardId: op.boardId || currentBoardIdRef.current,
        operation: op,
        description: op.description,
      }, op.boardId || currentBoardIdRef.current);
    } else {
      sendNetworkEvent({
        type: "operation:apply",
        boardId: op.boardId || currentBoardIdRef.current,
        operation: op,
        description: op.description,
      });
    }
  }, [tagOperationWithActivePage, applyOperationLocally, recordOperation, sendNetworkEvent, queueCommittedSave]);

  // Throttled cursor broadcasting
  const sendCursor = useCallback((point: Point | null, selectedIds: string[] = []) => {
    lastCursorSent.current = point;
    if (cursorThrottleTimer.current) return;

    cursorThrottleTimer.current = window.setTimeout(() => {
      cursorThrottleTimer.current = null;
      if (lastCursorSent.current) {
        sendNetworkEvent({
          type: "cursor:move",
          boardId: currentBoardIdRef.current,
          cursor: lastCursorSent.current,
          selectedIds,
        });
      }
    }, 40);
  }, [sendNetworkEvent]);

  // Operation-based multiplayer Undo (scoped to the active page)
  const undo = useCallback(() => {
    const pageId = activePageIdRef.current;
    const undoStack = getUndoStack(pageId);
    if (undoStack.length === 0) return;
    const op = undoStack.pop()!;
    const inverseOp = generateInverseOperation(op, currentUser.id, currentUser.name);
    getRedoStack(pageId).push(op);
    setHistoryVersion((v) => v + 1);

    // Optimistically apply inverse operation
    applyOperationLocally(inverseOp);

    // Broadcast operation:apply with isUndo: true
    queueCommittedSave(inverseOp.operationId, {
      type: "operation:apply",
      boardId: currentBoardIdRef.current,
      operation: inverseOp,
      isUndo: true,
      description: inverseOp.description,
    });
  }, [currentUser, getUndoStack, getRedoStack, applyOperationLocally, queueCommittedSave]);

  // Operation-based multiplayer Redo (scoped to the active page)
  const redo = useCallback(() => {
    const pageId = activePageIdRef.current;
    const redoStack = getRedoStack(pageId);
    if (redoStack.length === 0) return;
    const op = redoStack.pop()!;
    getUndoStack(pageId).push(op);
    setHistoryVersion((v) => v + 1);

    // Optimistically apply redo operation. A redo is a new committed operation,
    // not a retry of the already-confirmed original operation ID.
    const redoOp = { ...op, operationId: createOperationId() };
    applyOperationLocally(redoOp);

    // Broadcast operation:apply with isRedo: true
    queueCommittedSave(redoOp.operationId, {
      type: "operation:apply",
      boardId: currentBoardIdRef.current,
      operation: redoOp,
      isRedo: true,
      description: redoOp.description,
    });
  }, [getUndoStack, getRedoStack, applyOperationLocally, queueCommittedSave]);

  const setUserName = useCallback((name: string) => {
    setCurrentUser((prev: any) => {
      const updated = { ...prev, name };
      sessionStorage.setItem("miro_current_user", JSON.stringify(updated));
      return updated;
    });
  }, []);

  const sendLaserPoint = useCallback(
    (point: Point, color?: string) => {
      sendNetworkEvent({
        type: "laser:point",
        boardId: currentBoardIdRef.current,
        point,
        color: color || currentUser.color,
      });
    },
    [currentUser.color, sendNetworkEvent]
  );

  const sendReactionBurst = useCallback(
    (emoji: string, point?: Point) => {
      const rx: ReactionBurst = {
        id: "rx_" + Math.random().toString(36).substring(2, 9),
        emoji,
        x: point?.x ?? (window.innerWidth / 2 + (Math.random() * 200 - 100)),
        y: point?.y ?? (window.innerHeight - 120),
        userId: currentUser.id,
        userName: currentUser.name,
        timestamp: Date.now(),
      };
      // Local immediate addition
      setActiveReactions((prev) => [...prev.slice(-30), rx]);
      // Network event
      sendNetworkEvent({
        type: "reaction:burst",
        boardId: currentBoardIdRef.current,
        id: rx.id,
        emoji,
        point: point ?? { x: rx.x, y: rx.y },
      });
    },
    [currentUser.id, currentUser.name, sendNetworkEvent]
  );

  const sendPresentationSlide = useCallback(
    (slideIndex: number) => {
      sendNetworkEvent({
        type: "presentation:slide",
        boardId: currentBoardIdRef.current,
        slideIndex,
      });
    },
    [sendNetworkEvent]
  );

  const [recoveryDrafts, setRecoveryDrafts] = useState<any[]>([]);
  const refreshRecoveryDrafts = useCallback(async () => {
    try {
      const drafts = await saveStateManager.listRecoveryDrafts(currentBoardIdRef.current);
      setRecoveryDrafts(drafts.filter((draft) => draft.status === "pending"));
      return drafts;
    } catch {
      setRecoveryDrafts([]);
      return [];
    }
  }, []);

  useEffect(() => {
    void refreshRecoveryDrafts();
  }, [boardId, refreshRecoveryDrafts]);

  // Durable fallback for interruption: periodic drafts are primary, while
  // page-hide/visibility flushes retain unconfirmed work without relying on
  // unload events alone.
  useEffect(() => {
    const persist = () => {
      try {
        if (!saveStateManager.getAutosavePreferences().recoveryDrafts) return;
      } catch {
        return;
      }
      const boardId = currentBoardIdRef.current;
      const pending: PendingSaveOperation[] = [];
      pendingSavesRef.current.forEach((entry) => {
        if (entry.operation?.boardId === boardId) pending.push(entry.operation);
      });
      if (pending.length === 0) return;
      void saveStateManager.saveRecoveryDraft({
        boardId,
        elements: committedElementsRef.current,
        baseRevision: boardRevisionRef.current,
        revision: boardRevisionRef.current,
        pendingOperations: pending.map((operation) => ({ id: operation.id, kind: operation.kind, retryCount: operation.retryCount })),
      }).catch(() => {});
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") persist(); };
    window.addEventListener("pagehide", persist);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", persist);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Autosave manages pending retries and recovery drafts; it never delays the
  // existing immediate commit path or writes transient pointer movements.
  useEffect(() => {
    const preferences = saveStateManager.getAutosavePreferences();
    if (!preferences.autosave) return;
    const interval = window.setInterval(() => {
      const current = saveStateManager.getAutosavePreferences();
      if (!current.autosave) return;
      if (pendingSavesRef.current.size > 0) {
        retryPendingSaves();
        scheduleDraftSave();
      }
    }, Math.max(5, preferences.saveIntervalSeconds) * 1000);
    return () => window.clearInterval(interval);
  }, [boardId, retryPendingSaves, scheduleDraftSave]);

  useEffect(() => {
    const preferences = saveStateManager.getAutosavePreferences();
    if (!preferences.autosave || !preferences.automaticCheckpoints) return;
    const interval = window.setInterval(() => {
      const current = saveStateManager.getAutosavePreferences();
      if (!current.automaticCheckpoints || pendingSavesRef.current.size > 0 || !hasUncheckpointedChangesRef.current) return;
      void createCheckpoint("Automatic checkpoint", "automatic").catch((error) => {
        setLastSaveError(String(error?.message || error));
        setSaveErrors((count) => count + 1);
      });
    }, Math.max(1, preferences.checkpointIntervalMinutes) * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [boardId, createCheckpoint]);

  return {
    boardId,
    boardTitle,
    setBoardTitle,
    boardsList,
    isLoadingBoards,
    refreshBoards,
    switchBoard,
    createBoard,
    deleteBoard,
    duplicateBoard,
    elements,
    activeUsers,
    currentUser,
    connectionStatus,
    // UI-STD-001 Phase 7/8 — save status backed by actual server confirmations.
    saveStatus: connectionStatus === "connected"
      ? (saveStatus === "saved" && pendingSavesRef.current.size > 0 ? "unsaved" : saveStatus)
      : (saveStatus === "conflict" ? "conflict" : ("offline" as SaveStatus)),
    lastSavedAt,
    saveErrors,
    lastSaveError,
    pendingSaveCount: pendingSavesRef.current.size,
    boardRevision: boardRevisionRef.current,
    recoveryDrafts,
    refreshRecoveryDrafts,
    saveNow,
    createCheckpoint,
    retryPendingSaves,
    flushPendingSaves,
    createElement,
    updateElement,
    batchUpdateElements,
    deleteElement,
    deleteElements,
    replaceBoard,
    setHistoryPage,
    savePageMeta,
    duplicatePageState,
    deletePageState,
    commitOperation,
    executeOperation,
    recordCustomOperation: commitOperation,
    sendCursor,
    undo,
    redo,
    canUndo: (undoStacksByPageRef.current.get(activePageIdRef.current)?.length || 0) > 0,
    canRedo: (redoStacksByPageRef.current.get(activePageIdRef.current)?.length || 0) > 0,
    setUserName,
    activityHistory,
    conflictNotice,
    clearConflictNotice: () => setConflictNotice(null),
    peerLaserPoints,
    activeReactions,
    syncedSlideIndex,
    sendLaserPoint,
    sendReactionBurst,
    sendPresentationSlide,
  };
}
