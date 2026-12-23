/**
 * Phase 8B: Practice Activity and Resource Collection drafts for the Student Hub.
 *
 * Uses the existing student artifact contract only:
 *   GET   /api/academic/student/artifacts?artifactType=...  list this student's private drafts (server-scoped)
 *   POST  /api/academic/student/artifacts                    create a private draft (visibility is forced server-side;
 *                                                            an identical draft returns the existing one, duplicate: true)
 *   GET   /api/academic/student/artifacts/:id                open a draft
 *   PATCH /api/academic/student/artifacts/:id                save changes against the draft's revision and hash
 *
 * Nothing here calls an AI provider, requests review, approves, publishes, assigns or grades.
 */
import { useEffect, useState, type FormEvent } from "react";

type DraftRecord = {
  artifact_id: string;
  artifact_type: string;
  title: string;
  revision: number;
  content_hash: string;
  publication_state: string;
  structuredContent?: unknown;
};

type Feedback = { tone: "ok" | "error"; text: string } | null;

type ApiResult = { ok: boolean; artifact?: DraftRecord; error?: string; duplicate?: boolean };

const DRAFT_NOTE = "Saved as a private draft. It is not assigned, scored or published, and it does not change any academic record.";
const DUPLICATE_NOTE = "An identical draft already exists, so it was opened instead of creating a copy.";

async function draftRequest(path: string, init?: { method?: string; body?: unknown }): Promise<ApiResult> {
  try {
    const res = await fetch(path, {
      method: init?.method ?? "GET",
      headers: { "content-type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const json = await res.json().catch(() => ({} as Record<string, unknown>));
    if (!res.ok || json.ok === false) {
      return { ok: false, error: typeof json.error === "string" ? json.error : `The request failed (${res.status}).` };
    }
    return { ok: true, artifact: json.artifact as DraftRecord, duplicate: json.duplicate === true };
  } catch {
    return { ok: false, error: "The FOUNDRY server could not be reached." };
  }
}

/** The student's drafts of one engine, loaded from the server so they survive a reload. */
function useDraftList(artifactType: string): { drafts: DraftRecord[]; remember: (draft: DraftRecord) => void; loaded: boolean; listError: string | null } {
  const [drafts, setDrafts] = useState<DraftRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/academic/student/artifacts?artifactType=${encodeURIComponent(artifactType)}`);
        const json = await res.json().catch(() => ({} as Record<string, unknown>));
        if (!active) return;
        if (!res.ok || json.ok === false) {
          setListError(typeof json.error === "string" ? json.error : `Your drafts could not be loaded (${res.status}).`);
        } else {
          setDrafts(Array.isArray(json.artifacts) ? (json.artifacts as DraftRecord[]) : []);
          setListError(null);
        }
      } catch {
        if (active) setListError("Your drafts could not be loaded: the FOUNDRY server could not be reached.");
      } finally {
        if (active) setLoaded(true);
      }
    })();
    return () => { active = false; };
  }, [artifactType]);

  const remember = (draft: DraftRecord) =>
    setDrafts((current) => [draft, ...current.filter((d) => d.artifact_id !== draft.artifact_id)]);
  return { drafts, remember, loaded, listError };
}

function DraftList({ drafts, loaded, listError, onOpen }: { drafts: DraftRecord[]; loaded: boolean; listError: string | null; onOpen: (id: string) => void }) {
  if (listError) return <p className="student-hub-note" role="alert">{listError}</p>;
  if (!loaded) return <p className="student-hub-note">Loading your drafts…</p>;
  if (drafts.length === 0) return <p className="student-hub-note">No drafts yet.</p>;
  return (
    <ul className="student-hub-list" aria-label="Your drafts">
      {drafts.map((draft) => (
        <li key={draft.artifact_id} className="student-hub-row">
          <span>{draft.title}</span>
          <span className="student-hub-note">revision {draft.revision}</span>
          <button type="button" className="student-hub-button" onClick={() => onOpen(draft.artifact_id)}>
            Open {draft.title}
          </button>
        </li>
      ))}
    </ul>
  );
}

function OpenById({ onOpened, onFeedback }: { onOpened: (draft: DraftRecord) => void; onFeedback: (f: Feedback) => void }) {
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const open = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = id.trim();
    if (!trimmed) return onFeedback({ tone: "error", text: "Enter the draft ID to open it." });
    setBusy(true);
    const result = await draftRequest(`/api/academic/student/artifacts/${encodeURIComponent(trimmed)}`);
    setBusy(false);
    if (!result.ok || !result.artifact) return onFeedback({ tone: "error", text: result.error ?? "The request failed." });
    onOpened(result.artifact);
    onFeedback({ tone: "ok", text: `Opened draft revision ${result.artifact.revision}.` });
  };
  return (
    <form className="student-hub-row" onSubmit={open}>
      <label className="student-hub-field">
        <span>Open an existing draft by ID</span>
        <input className="student-hub-input" value={id} onChange={(e) => setId(e.target.value)} />
      </label>
      <button type="submit" className="student-hub-button" disabled={busy}>Open draft</button>
    </form>
  );
}

type PracticeQuestion = { key: number; prompt: string; answer: string };

/** Practice Activity: questions authored by the student as a private draft (artifact type practice_activity). */
export function PracticeActivityDraft() {
  const { drafts, remember, loaded, listError } = useDraftList("practice_activity");
  const [editing, setEditing] = useState<DraftRecord | null>(null);
  const [title, setTitle] = useState("");
  const [nextKey, setNextKey] = useState(2);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([{ key: 1, prompt: "", answer: "" }]);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);

  const load = (draft: DraftRecord) => {
    const content = (draft.structuredContent ?? {}) as { questions?: { prompt?: string; answer?: string }[] };
    const loadedQuestions = Array.isArray(content.questions) && content.questions.length > 0 ? content.questions : [{}];
    setEditing(draft);
    setTitle(draft.title);
    setQuestions(loadedQuestions.map((q, i) => ({ key: i + 1, prompt: String(q.prompt ?? ""), answer: String(q.answer ?? "") })));
    setNextKey(loadedQuestions.length + 1);
    remember(draft);
  };

  const openFromList = async (id: string) => {
    const result = await draftRequest(`/api/academic/student/artifacts/${encodeURIComponent(id)}`);
    if (!result.ok || !result.artifact) return setFeedback({ tone: "error", text: result.error ?? "The request failed." });
    load(result.artifact);
    setFeedback({ tone: "ok", text: `Opened draft revision ${result.artifact.revision}.` });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const cleanTitle = title.trim();
    const cleaned = questions.filter((q) => q.prompt.trim()).map((q) => ({ prompt: q.prompt.trim(), answer: q.answer.trim() }));
    if (!cleanTitle) return setFeedback({ tone: "error", text: "Give the practice activity a title." });
    if (cleaned.length === 0) return setFeedback({ tone: "error", text: "Add at least one question with a prompt." });
    const content = { generatedBy: "student", officialAssessment: false, objectives: [], questions: cleaned };
    setBusy(true);
    const result = editing
      ? await draftRequest(`/api/academic/student/artifacts/${encodeURIComponent(editing.artifact_id)}`, {
          method: "PATCH",
          body: { title: cleanTitle, content, expectedRevision: editing.revision, expectedHash: editing.content_hash },
        })
      : await draftRequest("/api/academic/student/artifacts", {
          method: "POST",
          body: { artifactType: "practice_activity", title: cleanTitle, content, canonicalRecordType: "quiz_questions" },
        });
    setBusy(false);
    if (!result.ok || !result.artifact) return setFeedback({ tone: "error", text: result.error ?? "The request failed." });
    if (result.duplicate) {
      load(result.artifact);
      return setFeedback({ tone: "ok", text: `${DUPLICATE_NOTE} ${DRAFT_NOTE}` });
    }
    setEditing(result.artifact);
    remember(result.artifact);
    setFeedback({ tone: "ok", text: `${editing ? "Saved" : "Created"} revision ${result.artifact.revision}. ${DRAFT_NOTE}` });
  };

  return (
    <div className="student-hub-form-wrap">
      <OpenById onOpened={load} onFeedback={setFeedback} />
      <form className="student-hub-form" onSubmit={save} aria-label="Practice activity draft">
        <label className="student-hub-field">
          <span>Title</span>
          <input className="student-hub-input" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        {questions.map((q, index) => (
          <fieldset key={q.key} className="student-hub-field" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="student-hub-field"><span>Question {index + 1}</span></legend>
            <label className="student-hub-field">
              <span>Prompt</span>
              <textarea
                className="student-hub-textarea"
                value={q.prompt}
                onChange={(e) => setQuestions((cur) => cur.map((x) => (x.key === q.key ? { ...x, prompt: e.target.value } : x)))}
              />
            </label>
            <label className="student-hub-field">
              <span>Expected answer (optional)</span>
              <input
                className="student-hub-input"
                value={q.answer}
                onChange={(e) => setQuestions((cur) => cur.map((x) => (x.key === q.key ? { ...x, answer: e.target.value } : x)))}
              />
            </label>
            {questions.length > 1 && (
              <button
                type="button"
                className="student-hub-button"
                onClick={() => setQuestions((cur) => cur.filter((x) => x.key !== q.key))}
              >
                Remove question {index + 1}
              </button>
            )}
          </fieldset>
        ))}
        <div className="student-hub-row">
          <button
            type="button"
            className="student-hub-button"
            onClick={() => {
              setQuestions((cur) => [...cur, { key: nextKey, prompt: "", answer: "" }]);
              setNextKey((k) => k + 1);
            }}
          >
            Add question
          </button>
          <button type="submit" className="student-hub-button" disabled={busy}>
            {editing ? "Save changes" : "Create draft"}
          </button>
          {editing && (
            <button
              type="button"
              className="student-hub-button"
              onClick={() => {
                setEditing(null);
                setTitle("");
                setQuestions([{ key: 1, prompt: "", answer: "" }]);
                setNextKey(2);
                setFeedback(null);
              }}
            >
              Start a new draft
            </button>
          )}
        </div>
        {feedback && (
          <p role="status" className="student-hub-feedback" data-tone={feedback.tone}>{feedback.text}</p>
        )}
      </form>
      <h3 className="student-hub-subheading">Your drafts</h3>
      <DraftList drafts={drafts} loaded={loaded} listError={listError} onOpen={openFromList} />
    </div>
  );
}

type ResourceRef = { key: number; label: string };

/** Resource Collection: an ordered set of resource references, notes and tags (artifact type resource_collection). */
export function ResourceCollectionDraft() {
  const { drafts, remember, loaded, listError } = useDraftList("resource_collection");
  const [editing, setEditing] = useState<DraftRecord | null>(null);
  const [title, setTitle] = useState("");
  const [nextKey, setNextKey] = useState(2);
  const [refs, setRefs] = useState<ResourceRef[]>([{ key: 1, label: "" }]);
  const [notes, setNotes] = useState("");
  const [tags, setTags] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [busy, setBusy] = useState(false);

  const load = (draft: DraftRecord) => {
    const content = (draft.structuredContent ?? {}) as { documentRefs?: unknown[]; notes?: unknown[]; tags?: unknown[] };
    const loadedRefs = Array.isArray(content.documentRefs) && content.documentRefs.length > 0 ? content.documentRefs : [""];
    setEditing(draft);
    setTitle(draft.title);
    setRefs(loadedRefs.map((r, i) => ({ key: i + 1, label: String(r ?? "") })));
    setNextKey(loadedRefs.length + 1);
    setNotes(Array.isArray(content.notes) ? content.notes.map(String).join("\n") : "");
    setTags(Array.isArray(content.tags) ? content.tags.map(String).join(", ") : "");
    remember(draft);
  };

  const openFromList = async (id: string) => {
    const result = await draftRequest(`/api/academic/student/artifacts/${encodeURIComponent(id)}`);
    if (!result.ok || !result.artifact) return setFeedback({ tone: "error", text: result.error ?? "The request failed." });
    load(result.artifact);
    setFeedback({ tone: "ok", text: `Opened draft revision ${result.artifact.revision}.` });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const cleanTitle = title.trim();
    const documentRefs = refs.map((r) => r.label.trim()).filter(Boolean);
    if (!cleanTitle) return setFeedback({ tone: "error", text: "Give the collection a title." });
    if (documentRefs.length === 0) return setFeedback({ tone: "error", text: "Add at least one resource reference." });
    const content = {
      documentRefs,
      ordering: documentRefs.map((_, i) => i),
      notes: notes.trim() ? [notes.trim()] : [],
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      objectiveMapping: {},
      availability: "draft",
    };
    setBusy(true);
    const result = editing
      ? await draftRequest(`/api/academic/student/artifacts/${encodeURIComponent(editing.artifact_id)}`, {
          method: "PATCH",
          body: { title: cleanTitle, content, expectedRevision: editing.revision, expectedHash: editing.content_hash },
        })
      : await draftRequest("/api/academic/student/artifacts", {
          method: "POST",
          body: { artifactType: "resource_collection", title: cleanTitle, content, canonicalRecordType: "documents" },
        });
    setBusy(false);
    if (!result.ok || !result.artifact) return setFeedback({ tone: "error", text: result.error ?? "The request failed." });
    if (result.duplicate) {
      load(result.artifact);
      return setFeedback({ tone: "ok", text: `${DUPLICATE_NOTE} ${DRAFT_NOTE}` });
    }
    setEditing(result.artifact);
    remember(result.artifact);
    setFeedback({ tone: "ok", text: `${editing ? "Saved" : "Created"} revision ${result.artifact.revision}. ${DRAFT_NOTE}` });
  };

  return (
    <div className="student-hub-form-wrap">
      <OpenById onOpened={load} onFeedback={setFeedback} />
      <form className="student-hub-form" onSubmit={save} aria-label="Resource collection draft">
        <label className="student-hub-field">
          <span>Title</span>
          <input className="student-hub-input" value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        {refs.map((r, index) => (
          <label key={r.key} className="student-hub-field">
            <span>Resource {index + 1}</span>
            <input
              className="student-hub-input"
              value={r.label}
              onChange={(e) => setRefs((cur) => cur.map((x) => (x.key === r.key ? { ...x, label: e.target.value } : x)))}
            />
            {refs.length > 1 && (
              <button
                type="button"
                className="student-hub-button"
                onClick={() => setRefs((cur) => cur.filter((x) => x.key !== r.key))}
              >
                Remove resource {index + 1}
              </button>
            )}
          </label>
        ))}
        <div className="student-hub-row">
          <button
            type="button"
            className="student-hub-button"
            onClick={() => {
              setRefs((cur) => [...cur, { key: nextKey, label: "" }]);
              setNextKey((k) => k + 1);
            }}
          >
            Add resource
          </button>
        </div>
        <label className="student-hub-field">
          <span>Notes (optional)</span>
          <textarea className="student-hub-textarea" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <label className="student-hub-field">
          <span>Tags, separated by commas (optional)</span>
          <input className="student-hub-input" value={tags} onChange={(e) => setTags(e.target.value)} />
        </label>
        <div className="student-hub-row">
          <button type="submit" className="student-hub-button" disabled={busy}>
            {editing ? "Save changes" : "Create draft"}
          </button>
          {editing && (
            <button
              type="button"
              className="student-hub-button"
              onClick={() => {
                setEditing(null);
                setTitle("");
                setRefs([{ key: 1, label: "" }]);
                setNextKey(2);
                setNotes("");
                setTags("");
                setFeedback(null);
              }}
            >
              Start a new draft
            </button>
          )}
        </div>
        {feedback && (
          <p role="status" className="student-hub-feedback" data-tone={feedback.tone}>{feedback.text}</p>
        )}
      </form>
      <h3 className="student-hub-subheading">Your drafts</h3>
      <DraftList drafts={drafts} loaded={loaded} listError={listError} onOpen={openFromList} />
    </div>
  );
}
