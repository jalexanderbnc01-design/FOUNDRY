import { useEffect, useState } from 'react';
import { ExternalLink, GraduationCap, BookOpen, ClipboardList, Presentation } from 'lucide-react';
import { useClassroom } from './ClassroomContext';

type EduBridgeLike = {
  context?: { courseId?: string | null; lessonId?: string | null; assignmentId?: string | null; classId?: string | null } | null;
  updateContext?: (patch: Record<string, unknown>) => Promise<unknown>;
  openApp?: (appId: string, context?: Record<string, unknown>) => void;
  focusApp?: (appId: string, context?: Record<string, unknown>) => void;
  send?: (type: string, payload?: Record<string, unknown>, targetAppId?: string | null) => void;
};

function bridge(): EduBridgeLike | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { __slateEduBridge?: EduBridgeLike }).__slateEduBridge ?? null;
}

/** CONNECT-04: send a targeted packet, retrying while the peer iframe hydrates. */
function sendWithRetry(b: EduBridgeLike, type: string, payload: Record<string, unknown>, targetAppId: string) {
  const attempts = [0, 1500, 4000];
  attempts.forEach((delay) => {
    setTimeout(() => {
      try { b.send?.(type, payload, targetAppId); } catch { /* bridge may be gone */ }
    }, delay);
  });
}

/**
 * Cross-app education actions for synced (FOUNDRY-origin) courses.
 * Hidden for local courses — they have no FOUNDRY academic counterpart.
 */
export function EducationAppsMenu() {
  const { activeCourse } = useClassroom();
  const [open, setOpen] = useState(false);
  const [artifactRefs, setArtifactRefs] = useState<Array<{ id: string; title: string; preview?: { text?: string }; association?: { courseId?: string | null } }>>([]);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    const storageKey = 'foundry-class:artifact-references';
    const load = () => {
      try {
        const raw = localStorage.getItem(storageKey);
        const list = raw ? JSON.parse(raw) : [];
        setArtifactRefs(Array.isArray(list) ? list : []);
      } catch { setArtifactRefs([]); }
    };
    const receive = (event: Event) => {
      const packet = (event as CustomEvent<{ type?: string; payload?: { artifact?: { id?: string } } }>).detail;
      if (packet?.type !== 'SLATE_EDU_ARTIFACT_TRANSFER' || !packet.payload?.artifact?.id) return;
      try {
        const raw = localStorage.getItem(storageKey);
        const list = raw ? JSON.parse(raw) : [];
        const current = Array.isArray(list) ? list : [];
        if (!current.some((entry) => entry?.id === packet.payload?.artifact?.id)) {
          localStorage.setItem(storageKey, JSON.stringify([...current, { ...packet.payload.artifact, receivedAt: new Date().toISOString() }]));
        }
      } catch { /* reference persistence is best-effort */ }
      load();
    };
    load();
    window.addEventListener('slate-edu:packet', receive);
    return () => window.removeEventListener('slate-edu:packet', receive);
  }, []);

  if (!activeCourse || activeCourse.origin !== 'foundry') return null;
  const courseId = String(activeCourse.id);
  const associatedArtifacts = artifactRefs.filter((artifact) => !artifact.association?.courseId || artifact.association.courseId === courseId);

  const ctx = bridge()?.context ?? null;
  const lessonId = typeof ctx?.lessonId === 'string' && ctx.lessonId ? ctx.lessonId : null;
  const assignmentId = typeof ctx?.assignmentId === 'string' && ctx.assignmentId ? ctx.assignmentId : null;

  const publishCourse = async () => {
    const b = bridge();
    if (!b?.updateContext) return;
    await b.updateContext({
      courseId,
      classId: `class:${courseId}`,
      activeApp: 'foundry-class',
      activeAppId: 'foundry-class',
    });
  };

  const openInFoundry = async () => {
    const b = bridge();
    if (!b) return;
    await publishCourse();
    b.openApp?.('foundry-studio', { courseId });
    b.focusApp?.('foundry-studio');
    setOpen(false);
  };

  const openNotebook = (kind: 'course' | 'lesson' | 'assignment') => {
    const b = bridge();
    if (!b) return;
    const ref: Record<string, unknown> = { courseId };
    if (kind === 'lesson' && lessonId) ref['lessonId'] = lessonId;
    if (kind === 'assignment' && assignmentId) ref['assignmentId'] = assignmentId;
    b.openApp?.('foundry-notebook', { courseId });
    if (b.send) sendWithRetry(b, 'SLATE_EDU_OPEN_NOTEBOOK', { ref }, 'foundry-notebook');
    setOpen(false);
  };

  const items: { label: string; icon: typeof BookOpen; onClick: () => void; disabled?: boolean }[] = [
    { label: 'Open in FOUNDRY', icon: GraduationCap, onClick: () => void openInFoundry() },
    { label: 'Open course notebook', icon: BookOpen, onClick: () => openNotebook('course') },
    { label: 'Open lesson notebook', icon: BookOpen, onClick: () => openNotebook('lesson'), disabled: !lessonId },
    { label: 'Open assignment notebook', icon: ClipboardList, onClick: () => openNotebook('assignment'), disabled: !assignmentId },
    ...associatedArtifacts.map((artifact) => ({ label: `Preview: ${artifact.title}`, icon: BookOpen, onClick: () => { setPreview(artifact.preview?.text || 'No safe preview is available. Open the original artifact in its owner application.'); setOpen(false); } })),
    { label: 'Coordinated classroom', icon: Presentation, onClick: () => {
      const b = bridge();
      if (b?.send) {
        sendWithRetry(b, 'SLATE_EDU_WORKSPACE', { preset: 'classroom', session: true }, 'slate-shell');
      }
      setOpen(false);
    } },
  ];

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 items-center gap-2 rounded-full border border-tint-12 bg-card/85 px-4 text-sm font-semibold text-foreground shadow-sm backdrop-blur-xl transition-colors hover:bg-card"
        aria-haspopup="menu"
        aria-expanded={open}
        data-edu-apps-menu
      >
        <ExternalLink className="h-4 w-4" /> Apps
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-tint-12 bg-card/95 shadow-xl backdrop-blur-xl" role="menu">
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={item.onClick}
                className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
              >
                <item.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                {item.label}
              </button>
            ))}
          </div>
        </>
      )}
      {preview && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-label="Artifact preview" onClick={() => setPreview(null)}>
          <div className="w-full max-w-md rounded-2xl border border-tint-12 bg-card p-5 shadow-xl" onClick={(event) => event.stopPropagation()}>
            <h2 className="text-base font-semibold">Artifact preview</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{preview}</p>
            <button type="button" className="mt-4 rounded-lg bg-accent px-3 py-1.5 text-sm" onClick={() => setPreview(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
