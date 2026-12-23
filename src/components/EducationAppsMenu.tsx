import { useEffect, useState, type CSSProperties } from "react";
import {
  ExternalLink,
  GraduationCap,
  BookOpen,
  ClipboardList,
  LayoutGrid,
  DoorOpen,
} from "lucide-react";
import { sharedContextManager } from "../services/SharedContextManager";
import { getFoundryEducationBridge } from "../lib/foundryEducationRuntime";
import { THEME } from "../theme";
import { openLessonNotebookPanel } from "./LessonNotebookPanel";

type EduBridgeLike = {
  context?: { lessonId?: string | null; assignmentId?: string | null } | null;
  updateContext?: (patch: Record<string, unknown>) => Promise<unknown>;
  openApp?: (appId: string, context?: Record<string, unknown>) => void;
  focusApp?: (appId: string, context?: Record<string, unknown>) => void;
  send?: (
    type: string,
    payload?: Record<string, unknown>,
    targetAppId?: string | null,
  ) => void;
};

function bridge(): EduBridgeLike | null {
  if (typeof window === "undefined") return null;
  return (
    (getFoundryEducationBridge() as EduBridgeLike | null) ??
    (window as unknown as { __slateEduBridge?: EduBridgeLike })
      .__slateEduBridge ??
    null
  );
}

/** CONNECT-04: send a targeted packet, retrying while the peer iframe hydrates. */
function sendWithRetry(
  b: EduBridgeLike,
  type: string,
  payload: Record<string, unknown>,
  targetAppId: string,
) {
  [0, 1500, 4000].forEach((delay) => {
    setTimeout(() => {
      try {
        b.send?.(type, payload, targetAppId);
      } catch {
        /* bridge may be gone */
      }
    }, delay);
  });
}

/**
 * CONNECT-04 cross-app navigation for FOUNDRY. Visible only when a real
 * FOUNDRY course is active in the shared workspace context.
 */
export function EducationAppsMenu() {
  const [courseId, setCourseId] = useState<string | null>(
    sharedContextManager.getContext().activeCourseId,
  );
  const [open, setOpen] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  useEffect(
    () =>
      sharedContextManager.subscribe((ctx) => setCourseId(ctx.activeCourseId)),
    [],
  );

  if (
    !courseId ||
    courseId.startsWith("local:") ||
    courseId.startsWith("class:")
  )
    return null;

  const ctx = bridge()?.context ?? null;
  const lessonId =
    typeof ctx?.lessonId === "string" && ctx.lessonId ? ctx.lessonId : null;
  const assignmentId =
    typeof ctx?.assignmentId === "string" && ctx.assignmentId
      ? ctx.assignmentId
      : null;

  const publish = async () => {
    await bridge()?.updateContext?.({
      courseId,
      classId: `class:${courseId}`,
      activeApp: "foundry-studio",
      activeAppId: "foundry-studio",
    });
  };

  const openClass = async () => {
    const b = bridge();
    if (!b) return;
    await publish();
    b.openApp?.("foundry-class", { courseId });
    b.focusApp?.("foundry-class");
    setOpen(false);
  };

  const openNotebook = (ref: Record<string, unknown>) => {
    // Preferred: floating Lesson Notebook panel over the canvas (embeds the real Notebook).
    if (openLessonNotebookPanel({ courseId, ...ref })) {
      setOpen(false);
      return;
    }
    // Fallback: ask Slate to open the Notebook in its own window.
    const b = bridge();
    if (!b) return;
    b.openApp?.("foundry-notebook", { courseId });
    if (b.send)
      sendWithRetry(
        b,
        "SLATE_EDU_OPEN_NOTEBOOK",
        { ref: { courseId, ...ref } },
        "foundry-notebook",
      );
    setOpen(false);
  };

  const shareCourseReference = async () => {
    const b = bridge();
    if (!b || !courseId) return;
    setShareStatus("Sharing course reference…");
    try {
      const payload = {
        ownerId: "foundry-studio",
        type: "material",
        title: `Course reference: ${courseId}`,
        association: { courseId, lessonId, assignmentId },
        source: { appId: "foundry-studio", ref: `course:${courseId}` },
        format: "reference",
        revision: 1,
        preview: {
          kind: "foundry-course",
          text: "Open the original course in FOUNDRY. Academic records remain authoritative in FOUNDRY.",
        },
        permissions: {
          visibility: "owner-and-associated-apps",
          allowPreview: true,
          allowSnapshot: false,
        },
      };
      const saved = await fetch("/api/education/artifacts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await saved.json();
      if (!saved.ok || !data.ok || !data.artifact)
        throw new Error(data.error || "Could not save course reference.");
      const transferResponse = await fetch(
        `/api/education/artifacts/${encodeURIComponent(data.artifact.id)}/transfer`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            sourceAppId: "foundry-studio",
            targetAppId: "foundry-notebook",
            mode: "reference",
          }),
        },
      );
      const transferData = await transferResponse.json();
      if (!transferResponse.ok || !transferData.ok)
        throw new Error(
          transferData.error || "Could not prepare course reference.",
        );
      b.openApp?.("foundry-notebook", { courseId });
      b.send?.(
        "SLATE_EDU_ARTIFACT_TRANSFER",
        { artifact: data.artifact, transfer: transferData.transfer },
        "foundry-notebook",
      );
      setShareStatus(
        data.duplicate
          ? "Course reference already shared."
          : "Course reference shared with Notebook.",
      );
    } catch (error) {
      setShareStatus(
        error instanceof Error
          ? error.message
          : "Course reference could not be shared.",
      );
    }
  };

  const items: {
    label: string;
    icon: typeof BookOpen;
    onClick: () => void;
    disabled?: boolean;
  }[] = [
    {
      label: "Open associated class",
      icon: GraduationCap,
      onClick: () => void openClass(),
    },
    {
      label: "Open lesson notebook",
      icon: BookOpen,
      onClick: () => openNotebook({ lessonId }),
      disabled: !lessonId,
    },
    {
      label: "Open assignment notebook",
      icon: ClipboardList,
      onClick: () => openNotebook({ assignmentId }),
      disabled: !assignmentId,
    },
    {
      label: "Share course reference with Notebook",
      icon: BookOpen,
      onClick: () => void shareCourseReference(),
    },
    {
      label: "Return to course",
      icon: DoorOpen,
      onClick: () => {
        bridge()?.focusApp?.("foundry-studio", { courseId });
        setOpen(false);
      },
    },
    {
      label: "Open coordinated classroom",
      icon: LayoutGrid,
      onClick: () => {
        const b = bridge();
        void publish();
        if (b?.send) {
          sendWithRetry(
            b,
            "SLATE_EDU_WORKSPACE",
            {
              preset: "classroom",
              coordinated: true,
              session: false,
              context: {
                courseId,
                classId: `class:${courseId}`,
                lessonId,
                assignmentId,
                activeApp: "foundry-studio",
                activeAppId: "foundry-studio",
              },
            },
            "slate-shell",
          );
        }
        setOpen(false);
      },
    },
  ];

  const itemStyle: CSSProperties = { color: THEME.mainText };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer"
        style={{
          color: THEME.mainText,
          backgroundColor: open ? THEME.menuHover : "transparent",
        }}
        onMouseEnter={(e) => {
          if (!open) e.currentTarget.style.backgroundColor = THEME.menuHover;
        }}
        onMouseLeave={(e) => {
          if (!open) e.currentTarget.style.backgroundColor = "transparent";
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        data-edu-apps-menu
        title="Education apps"
        aria-label="Apps"
      >
        <ExternalLink className="h-3.5 w-3.5" />
        {/* Phase 8B: text label only from xl up, as Comments and SHARE already do; icon keeps the name. */}
        <span className="hidden xl:inline">Apps</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className="absolute right-0 z-50 mt-1 w-60 overflow-hidden rounded-lg border shadow-lg"
            style={{
              backgroundColor: THEME.raisedPanels,
              borderColor: THEME.borderMain,
            }}
            role="menu"
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={item.onClick}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                style={itemStyle}
              >
                <item.icon
                  className="h-4 w-4 shrink-0"
                  style={{ color: THEME.secondaryText }}
                />
                {item.label}
              </button>
            ))}
            {shareStatus && (
              <p
                className="border-t px-3 py-2 text-xs"
                style={{
                  borderColor: THEME.borderMain,
                  color: THEME.secondaryText,
                }}
                role="status"
              >
                {shareStatus}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
