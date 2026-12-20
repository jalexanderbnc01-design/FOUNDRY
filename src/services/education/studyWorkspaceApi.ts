// Client for the Finals Study Guide and Digital Flashcards workspaces. Every call goes to an
// existing FOUNDRY route (academic records, education generators, knowledge documents, exports).
// Nothing here calls the Intelligence Toolkit, so the workspaces run without it.

export interface SourceRef {
  id: string;
  title: string;
}

export interface PracticeQuestion {
  question: string;
  answer: string;
}

export interface StudyGuideSection {
  heading: string;
  keyConcepts?: string[];
  explanation?: string;
  practiceQuestions?: PracticeQuestion[];
  sourceRefs?: SourceRef[];
}

export interface StudyGuide {
  id: string;
  courseId: string;
  title: string;
  content: string;
  summary?: string;
  sections: StudyGuideSection[];
  keyTerms?: Array<{ term: string; definition: string }>;
  sourceDocumentIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface SourceDocument {
  id: string;
  courseId?: string;
  title?: string;
  name?: string;
  extractedText?: string;
  content?: string;
}

export interface FlashcardDeck {
  id: string;
  courseId: string;
  title: string;
  studyGuideId?: string | null;
  sourceDocumentId?: string | null;
  updatedAt?: number;
}

export interface Flashcard {
  id: string;
  deckId: string;
  front: string;
  back: string;
  hint?: string;
  sourceRef?: { guideId?: string };
  reviewCount?: number;
  easeFactor?: number;
  intervalDays?: number;
  nextReviewAt?: number;
}

export interface GuideEvaluation {
  accuracy: { score: number; issues: Array<{ statement: string; problem: string }> };
  completeness: { score: number; missingTopics: string[] };
  summary: string;
}

export interface DeckCheck {
  duplicates: Array<{ id: string; of: string }>;
  empty: string[];
  verdicts: Array<{ id: string; verdict: 'supported' | 'unsupported' | 'unclear'; quality: number; note: string }>;
  modelChecked: boolean;
}

export class ConflictError extends Error {
  readonly latest: StudyGuide | null;
  constructor(message: string, latest: StudyGuide | null) {
    super(message);
    this.name = 'ConflictError';
    this.latest = latest;
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ok === false) {
    throw new Error(body.error || `Request failed (HTTP ${res.status}).`);
  }
  return body as T;
}

const post = <T,>(url: string, body: unknown) => call<T>(url, { method: 'POST', body: JSON.stringify(body) });
const patch = <T,>(url: string, body: unknown) => call<T>(url, { method: 'PATCH', body: JSON.stringify(body) });
const del = (url: string) => call<{ ok: true }>(url, { method: 'DELETE' });

// ---- Sources and guides -----------------------------------------------------------------------

export async function listSourceDocuments(courseId: string): Promise<SourceDocument[]> {
  const r = await call<{ documents: SourceDocument[] }>(`/api/knowledge/documents?courseId=${encodeURIComponent(courseId)}`);
  return r.documents;
}

export async function listStudyGuides(courseId: string): Promise<StudyGuide[]> {
  const r = await call<{ studyGuides: StudyGuide[] }>(`/api/academic/study-guides?courseId=${encodeURIComponent(courseId)}`);
  return r.studyGuides;
}

export async function generateStudyGuide(input: {
  courseId: string;
  topic: string;
  difficulty: string;
  sourceDocumentIds: string[];
  sourceText: string;
}): Promise<StudyGuide> {
  const r = await post<{ guide: StudyGuide }>('/api/education/study-guide/generate', input);
  return r.guide;
}

/** Saves a guide. Throws ConflictError (with the latest saved version) if it changed elsewhere. */
export async function saveStudyGuide(guide: StudyGuide, expectedUpdatedAt: number): Promise<StudyGuide> {
  const res = await fetch(`/api/academic/study-guides/${encodeURIComponent(guide.id)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      title: guide.title,
      content: guide.content,
      sections: guide.sections,
      keyTerms: guide.keyTerms,
      sourceDocumentIds: guide.sourceDocumentIds,
      expectedUpdatedAt,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 409) throw new ConflictError(body.error || 'Changed elsewhere.', body.guide ?? null);
  if (!res.ok || !body.ok) throw new Error(body.error || `Save failed (HTTP ${res.status}).`);
  return body.guide as StudyGuide;
}

export async function deleteStudyGuide(id: string): Promise<void> {
  await del(`/api/academic/study-guides/${encodeURIComponent(id)}`);
}

export async function evaluateStudyGuide(guideId: string, sourceDocumentIds: string[]): Promise<{ evaluation: GuideEvaluation; sources: SourceRef[] }> {
  return post('/api/education/study-guide/evaluate', { guideId, sourceDocumentIds });
}

export async function assistStudyGuide(input: { guideId: string; action: string; instruction?: string; selection?: string }): Promise<string> {
  const r = await post<{ text: string }>('/api/education/study-guide/assist', input);
  return r.text;
}

export async function practiceQuestions(guideId: string, sectionIndex: number, count: number): Promise<PracticeQuestion[]> {
  const r = await post<{ questions: PracticeQuestion[] }>('/api/education/study-guide/practice', { guideId, sectionIndex, count });
  return r.questions;
}

/** Fetches the guide as markdown through the existing export route, then saves it to the export folder. */
export async function exportStudyGuide(guide: StudyGuide): Promise<string> {
  const r = await post<{ content: string }>('/api/education/study-guide/export', { guideId: guide.id, format: 'json' });
  const saved = await post<{ path: string }>('/api/exports/save', { filename: guide.title, format: 'md', content: r.content });
  return saved.path;
}

// ---- Decks and cards ----------------------------------------------------------------------------

export async function listDecks(courseId: string): Promise<FlashcardDeck[]> {
  const r = await call<{ decks: FlashcardDeck[] }>(`/api/academic/flashcards/decks?courseId=${encodeURIComponent(courseId)}`);
  return r.decks;
}

export async function listCards(deckId: string): Promise<Flashcard[]> {
  const r = await call<{ cards: Flashcard[] }>(`/api/academic/flashcards?deckId=${encodeURIComponent(deckId)}`);
  return r.cards;
}

export async function generateDeck(input: {
  courseId: string;
  deckTitle: string;
  count: number;
  studyGuideId?: string;
  sourceDocumentIds?: string[];
}): Promise<{ deck: FlashcardDeck; cards: Flashcard[] }> {
  const r = await post<{ deck: FlashcardDeck; cards: Flashcard[] }>('/api/education/flashcards/generate', input);
  return r;
}

export async function createDeck(input: { courseId: string; title: string; studyGuideId?: string | null }): Promise<FlashcardDeck> {
  const r = await post<{ deck: FlashcardDeck }>('/api/academic/flashcards/decks', input);
  return r.deck;
}

export async function createCard(input: { deckId: string; front: string; back: string; hint?: string; sourceRef?: { guideId?: string } }): Promise<Flashcard> {
  const r = await post<{ card: Flashcard }>('/api/academic/flashcards', input);
  return r.card;
}

export async function updateCard(id: string, changes: Partial<Pick<Flashcard, 'front' | 'back' | 'hint'>>): Promise<Flashcard> {
  const r = await patch<{ card: Flashcard }>(`/api/academic/flashcards/${encodeURIComponent(id)}`, changes);
  return r.card;
}

export async function deleteCard(id: string): Promise<void> {
  await del(`/api/academic/flashcards/${encodeURIComponent(id)}`);
}

/** Records a review with the existing SM-2 scheduler. Quality is 0-5. */
export async function reviewCard(id: string, quality: number): Promise<Flashcard> {
  const r = await post<{ card: Flashcard }>(`/api/academic/flashcards/${encodeURIComponent(id)}/review`, { quality });
  return r.card;
}

export async function checkDeck(deckId: string, guideId?: string): Promise<DeckCheck> {
  return post<DeckCheck>('/api/education/flashcards/evaluate', { deckId, guideId });
}

/** Exports a deck as Anki TSV through the existing export route, then saves it to the export folder. */
export async function exportDeckToAnki(deck: FlashcardDeck): Promise<string> {
  const res = await fetch(`/api/education/flashcards/export/anki/${encodeURIComponent(deck.id)}`);
  if (!res.ok) throw new Error(`Anki export failed (HTTP ${res.status}).`);
  const content = await res.text();
  const saved = await post<{ path: string }>('/api/exports/save', { filename: `${deck.title}-anki`, format: 'tsv', content });
  return saved.path;
}
