import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  checkDeck,
  createCard,
  createDeck,
  deleteCard,
  DeckCheck,
  Flashcard,
  FlashcardDeck,
  exportDeckToAnki,
  generateDeck,
  listCards,
  listDecks,
  listSourceDocuments,
  listStudyGuides,
  reviewCard,
  SourceDocument,
  StudyGuide,
  ToolkitDeckCheck,
  ToolkitStatusResult,
  toolkitDeckCheck,
  toolkitStatus,
  updateCard,
} from '../../services/education/studyWorkspaceApi';

interface Props {
  courseId: string;
  artifactId?: string;
}

const box = 'foundry-glass-input rounded-lg text-[11px] px-2.5 py-1.5 w-full';
const btn = 'su-btn !min-h-[28px] px-2.5 py-1 text-[11px] cursor-pointer';
const btnPrimary = 'su-btn su-btn--primary !min-h-[28px] px-2.5 py-1 text-[11px] cursor-pointer';

// Quality grades map to the existing SM-2 scheduler on the server (0-5).
const GRADES: Array<{ quality: number; label: string }> = [
  { quality: 1, label: 'Again' },
  { quality: 3, label: 'Hard' },
  { quality: 4, label: 'Good' },
  { quality: 5, label: 'Easy' },
];

export const DigitalFlashcardsWorkspace: React.FC<Props> = ({ courseId, artifactId }) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [compact, setCompact] = useState(false);
  const [compactTab, setCompactTab] = useState<'study' | 'decks'>('study');

  const [decks, setDecks] = useState<FlashcardDeck[]>([]);
  const [guides, setGuides] = useState<StudyGuide[]>([]);
  const [documents, setDocuments] = useState<SourceDocument[]>([]);
  const [deck, setDeck] = useState<FlashcardDeck | null>(null);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftFront, setDraftFront] = useState('');
  const [draftBack, setDraftBack] = useState('');
  const [draftHint, setDraftHint] = useState('');
  const [newFront, setNewFront] = useState('');
  const [newBack, setNewBack] = useState('');
  const [sourceGuide, setSourceGuide] = useState('');
  const [selectedDocs, setSelectedDocs] = useState<string[]>([]);
  const [count, setCount] = useState(20);
  const [engine, setEngine] = useState<'native' | 'toolkit'>('native');
  const [check, setCheck] = useState<DeckCheck | null>(null);
  const [toolkit, setToolkit] = useState<ToolkitStatusResult | null>(null);
  const [toolkitCheck, setToolkitCheck] = useState<ToolkitDeckCheck | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Inline creation & delete confirmation (avoids blocked window.prompt / window.confirm)
  const [creatingDeck, setCreatingDeck] = useState(false);
  const [newDeckTitle, setNewDeckTitle] = useState('New deck');
  const [confirmDeleteCardId, setConfirmDeleteCardId] = useState<string | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width || 600;
      setCompact(w < 460);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const openDeck = useCallback(async (d: FlashcardDeck) => {
    setDeck(d);
    setIndex(0);
    setRevealed(false);
    setEditing(false);
    setCheck(null);
    setError(null);
    setConfirmDeleteCardId(null);
    setCompactTab('study');
    try {
      setCards(await listCards(d.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load cards.');
    }
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [d, g, docs] = await Promise.all([listDecks(courseId), listStudyGuides(courseId), listSourceDocuments(courseId)]);
      setDecks(d);
      setGuides(g);
      setDocuments(docs);
      if (artifactId) {
        const match = d.find((item) => item.id === artifactId);
        if (match && deck?.id !== match.id) {
          void openDeck(match);
        }
      } else if (!deck && d.length > 0) {
        void openDeck(d[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load decks.');
    }
  }, [courseId, artifactId, deck, openDeck]);

  useEffect(() => {
    void refresh();
    void toolkitStatus().then(setToolkit);
  }, [refresh]);

  const current = cards[index] ?? null;
  const dueCount = useMemo(() => cards.filter((c) => !c.nextReviewAt || c.nextReviewAt <= Date.now()).length, [cards]);
  const reviewedCount = useMemo(() => cards.filter((c) => (c.reviewCount || 0) > 0).length, [cards]);
  const linkedGuide = deck?.studyGuideId ? guides.find((g) => g.id === deck.studyGuideId) : undefined;

  const runGenerate = async () => {
    setBusy('generate');
    setError(null);
    try {
      const r = await generateDeck({
        courseId,
        deckTitle: sourceGuide ? `${guides.find((g) => g.id === sourceGuide)?.title || 'Study guide'} — Cards` : 'Course Flashcards',
        count,
        studyGuideId: sourceGuide || undefined,
        sourceDocumentIds: sourceGuide ? undefined : selectedDocs,
        engine,
      });
      await refresh();
      await openDeck(r.deck);
      const engineNote = r.generation
        ? ` Generated by the Intelligence Toolkit (${r.generation.model || 'model not reported'}); AI-generated, structure-checked only.`
        : '';
      setNotice(
        engineNote + (r.shortfall > 0
          ? `Generated ${r.cards.length} of ${r.requested} requested cards in "${r.deck.title}". The model did not produce ${r.shortfall} more after retrying.`
          : `Generated ${r.cards.length} of ${r.requested} requested cards in "${r.deck.title}".`),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setBusy(null);
    }
  };

  const submitCreateDeck = async () => {
    const title = newDeckTitle.trim();
    if (!title) return;
    setBusy('deck');
    setError(null);
    try {
      const d = await createDeck({ courseId, title });
      setCreatingDeck(false);
      setNewDeckTitle('New deck');
      await refresh();
      await openDeck(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create deck.');
    } finally {
      setBusy(null);
    }
  };

  const addCard = async () => {
    if (!deck) return;
    if (!newFront.trim() || !newBack.trim()) {
      setError('A card needs both a question and an answer.');
      return;
    }
    setBusy('add');
    setError(null);
    try {
      const c = await createCard({ deckId: deck.id, front: newFront.trim(), back: newBack.trim(), sourceRef: deck.studyGuideId ? { guideId: deck.studyGuideId } : undefined });
      setCards((prev) => [...prev, c]);
      setCheck(null);
      setIndex(cards.length);
      setNewFront('');
      setNewBack('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add card.');
    } finally {
      setBusy(null);
    }
  };

  const saveEdit = async () => {
    if (!current) return;
    if (!draftFront.trim() || !draftBack.trim()) {
      setError('A card needs both a question and an answer.');
      return;
    }
    setBusy('edit');
    setError(null);
    try {
      const updated = await updateCard(current.id, { front: draftFront.trim(), back: draftBack.trim(), hint: draftHint.trim() || undefined });
      setCards((prev) => prev.map((c) => (c.id === current.id ? updated : c)));
      setCheck(null);
      setEditing(false);
      setNotice('Card saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save card.');
    } finally {
      setBusy(null);
    }
  };

  const removeCard = async () => {
    if (!current) return;
    if (confirmDeleteCardId !== current.id) {
      setConfirmDeleteCardId(current.id);
      return;
    }
    setBusy('delete');
    setConfirmDeleteCardId(null);
    try {
      await deleteCard(current.id);
      setCards((prev) => prev.filter((c) => c.id !== current.id));
      setCheck(null);
      setIndex((i) => Math.max(0, i - 1));
      setRevealed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete card.');
    } finally {
      setBusy(null);
    }
  };

  const grade = async (quality: number) => {
    if (!current) return;
    setBusy('review');
    setError(null);
    try {
      const updated = await reviewCard(current.id, quality);
      setCards((prev) => prev.map((c) => (c.id === current.id ? updated : c)));
      setRevealed(false);
      setIndex((i) => (cards.length > 1 ? (i + 1) % cards.length : 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record review.');
    } finally {
      setBusy(null);
    }
  };

  const runCheck = async () => {
    if (!deck) return;
    setBusy('check');
    setError(null);
    try {
      setCheck(await checkDeck(deck.id, deck.studyGuideId || undefined));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check failed.');
    } finally {
      setBusy(null);
    }
  };

  const runToolkitCheck = async () => {
    if (!deck) return;
    setBusy('toolkit');
    setError(null);
    try {
      setToolkitCheck(await toolkitDeckCheck(deck.id, deck.studyGuideId || undefined));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Toolkit check failed.');
    } finally {
      setBusy(null);
    }
  };

  const runAnki = async () => {
    if (!deck) return;
    setBusy('anki');
    setError(null);
    try {
      const path = await exportDeckToAnki(deck);
      setNotice(`Anki file saved to ${path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Anki export failed.');
    } finally {
      setBusy(null);
    }
  };

  const flagged = (id: string) => {
    if (!check) return null;
    if (check.empty.includes(id)) return 'Empty field';
    const dup = check.duplicates.find((d) => d.id === id);
    if (dup) return 'Duplicate question';
    const v = check.verdicts.find((x) => x.id === id);
    if (v && v.verdict !== 'supported') return `${v.verdict}: ${v.note}`;
    if (check.coverage.notReturned.includes(id)) return 'Not evaluated: the model returned no result for this card';
    return null;
  };

  const decksSidebar = (
    <div className="foundry-scroll-area flex flex-col min-h-0 gap-2 overflow-y-auto pr-1">
      {!creatingDeck ? (
        <button className={btn} disabled={busy !== null} onClick={() => setCreatingDeck(true)}>
          + New deck
        </button>
      ) : (
        <div className="p-2 rounded-[10px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] space-y-1.5">
          <input
            className={box}
            value={newDeckTitle}
            onChange={(e) => setNewDeckTitle(e.target.value)}
            placeholder="Deck name"
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submitCreateDeck();
              if (e.key === 'Escape') setCreatingDeck(false);
            }}
          />
          <div className="flex gap-1">
            <button className={btnPrimary} disabled={busy !== null || !newDeckTitle.trim()} onClick={() => void submitCreateDeck()}>
              Create
            </button>
            <button className={btn} onClick={() => setCreatingDeck(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="text-[10px] uppercase tracking-wider text-[var(--su-text-muted)]">Decks</div>
      {decks.length === 0 ? (
        <div className="text-[10px] text-[var(--su-text-muted)]">No decks yet.</div>
      ) : (
        decks.map((d) => (
          <button
            key={d.id}
            onClick={() => void openDeck(d)}
            className={`text-left text-[11px] truncate rounded-[8px] px-2 py-1 cursor-pointer transition-colors ${
              deck?.id === d.id
                ? 'bg-[var(--su-accent-soft)] text-[var(--su-accent)] font-medium'
                : 'text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]'
            }`}
          >
            {d.title}
          </button>
        ))
      )}

      <div className="text-[10px] uppercase tracking-wider text-[var(--su-text-muted)] mt-2">Generate from</div>
      <select className={box} value={sourceGuide} onChange={(e) => setSourceGuide(e.target.value)}>
        <option value="">Course documents</option>
        {guides.map((g) => <option key={g.id} value={g.id}>Guide: {g.title}</option>)}
      </select>
      {!sourceGuide && documents.map((d) => (
        <label key={d.id} className="flex items-start gap-1.5 text-[10px] text-[var(--su-text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={selectedDocs.includes(d.id)}
            onChange={() => setSelectedDocs((p) => (p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id]))}
          />
          <span className="truncate">{d.title || d.name || d.id}</span>
        </label>
      ))}
      <input
        className={`${box} tabular-nums`}
        type="number"
        min={5}
        max={50}
        value={count}
        onChange={(e) => setCount(Number(e.target.value) || 20)}
        aria-label="Card count"
      />
      <select className={box} value={engine} onChange={(e) => setEngine(e.target.value as 'native' | 'toolkit')} aria-label="Generator">
        <option value="native">FOUNDRY native generation</option>
        <option value="toolkit" disabled={!toolkit?.available}>
          {toolkit?.available ? 'Intelligence Toolkit explanation' : 'Intelligence Toolkit (unavailable)'}
        </option>
      </select>
      <button
        className={btnPrimary}
        disabled={busy !== null || (!sourceGuide && selectedDocs.length === 0)}
        onClick={() => void runGenerate()}
      >
        {busy === 'generate' ? 'Generating…' : 'Generate cards'}
      </button>
      <div className="text-[10px] text-[var(--su-text-muted)]">
        Cards are created only from the guide or documents you choose here.
      </div>
    </div>
  );

  const studyWorkspace = (
    <div className="foundry-scroll-area flex flex-col min-h-0 min-w-0 gap-2 overflow-y-auto">
      {!deck && (
        <div className="text-[11px] text-[var(--su-text-muted)] py-4">
          Choose or create a deck, or generate cards from a study guide.
        </div>
      )}
      {deck && (
        <>
          <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--su-text-muted)]">
            <span className="truncate text-[var(--su-text-primary)] font-medium">
              {deck.title}{linkedGuide ? ` · from "${linkedGuide.title}"` : ''}
            </span>
            <span className="whitespace-nowrap tabular-nums">
              {cards.length} cards · {dueCount} due · {reviewedCount} reviewed
            </span>
          </div>

          {current ? (
            <div className="rounded-[10px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] p-3 min-h-[120px] flex flex-col gap-2">
              {editing ? (
                <>
                  <input className={box} value={draftFront} onChange={(e) => setDraftFront(e.target.value)} placeholder="Question" />
                  <textarea className={`${box} h-16`} value={draftBack} onChange={(e) => setDraftBack(e.target.value)} placeholder="Answer" />
                  <input className={box} value={draftHint} onChange={(e) => setDraftHint(e.target.value)} placeholder="Hint (optional)" />
                  <div className="flex gap-1.5">
                    <button className={btnPrimary} disabled={busy !== null} onClick={() => void saveEdit()}>Save card</button>
                    <button className={btn} onClick={() => setEditing(false)}>Cancel</button>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[12px] font-medium text-[var(--su-text-primary)]">{current.front}</div>
                  {revealed ? (
                    <div className="text-[11px] text-[var(--su-success)] whitespace-pre-wrap">{current.back}</div>
                  ) : (
                    <button className={btn} onClick={() => setRevealed(true)}>Reveal answer</button>
                  )}
                  {current.hint && <div className="text-[10px] text-[var(--su-text-muted)]">Hint: {current.hint}</div>}
                  {flagged(current.id) && <div className="text-[10px] text-[var(--su-warning)]">⚠ {flagged(current.id)}</div>}
                  {current.sourceRef?.guideId && <div className="text-[10px] text-[var(--su-text-muted)]">Source: study guide</div>}
                </>
              )}
            </div>
          ) : (
            <div className="text-[11px] text-[var(--su-text-muted)]">This deck has no cards yet. Add one below.</div>
          )}

          {current && !editing && (
            <>
              <div className="flex gap-1.5 flex-wrap items-center">
                <button
                  className={btn}
                  disabled={cards.length < 2}
                  onClick={() => {
                    setIndex((i) => (i - 1 + cards.length) % cards.length);
                    setRevealed(false);
                    setConfirmDeleteCardId(null);
                  }}
                >
                  Previous
                </button>
                <button
                  className={btn}
                  disabled={cards.length < 2}
                  onClick={() => {
                    setIndex((i) => (i + 1) % cards.length);
                    setRevealed(false);
                    setConfirmDeleteCardId(null);
                  }}
                >
                  Next
                </button>
                <button
                  className={btn}
                  onClick={() => {
                    setEditing(true);
                    setDraftFront(current.front);
                    setDraftBack(current.back);
                    setDraftHint(current.hint || '');
                  }}
                >
                  Edit
                </button>
                <button
                  className={`su-btn !min-h-[28px] px-2 text-[10px] ${
                    confirmDeleteCardId === current.id ? 'su-btn--danger' : 'text-[var(--su-error)]'
                  }`}
                  disabled={busy !== null}
                  onClick={() => void removeCard()}
                >
                  {confirmDeleteCardId === current.id ? 'Confirm delete' : 'Delete'}
                </button>
                {confirmDeleteCardId === current.id && (
                  <button className={btn} onClick={() => setConfirmDeleteCardId(null)}>
                    Keep
                  </button>
                )}
                <span className="text-[10px] text-[var(--su-text-muted)] ml-auto tabular-nums">
                  {index + 1} / {cards.length}
                </span>
              </div>
              {revealed && (
                <div className="flex flex-wrap gap-1.5">
                  {GRADES.map((g) => (
                    <button key={g.quality} className={btn} disabled={busy !== null} onClick={() => void grade(g.quality)}>
                      {g.label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}

          <div className="rounded-[10px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] p-2.5 flex flex-col gap-1.5">
            <div className="text-[10px] uppercase tracking-wider text-[var(--su-text-muted)]">Add card</div>
            <input className={box} value={newFront} onChange={(e) => setNewFront(e.target.value)} placeholder="Question" />
            <input className={box} value={newBack} onChange={(e) => setNewBack(e.target.value)} placeholder="Answer" />
            <button className={btn} disabled={busy !== null} onClick={() => void addCard()}>Add card</button>
          </div>

          <div className="flex gap-1.5 flex-wrap pt-1.5 border-t border-[var(--su-border)]">
            <button className={btn} disabled={busy !== null || cards.length === 0} onClick={() => void runCheck()}>
              {busy === 'check' ? 'Checking…' : 'Check deck'}
            </button>
            <button
              className={btn}
              disabled={busy !== null || cards.length === 0 || !toolkit?.available}
              onClick={() => void runToolkitCheck()}
              title={toolkit?.available ? 'Answers each card through the Intelligence Toolkit Evaluation Workbench' : (toolkit?.reason || 'Intelligence Toolkit is not reachable')}
            >
              {busy === 'toolkit' ? 'Running Toolkit check…' : 'Toolkit quality check'}
            </button>
            <button className={btn} disabled={busy !== null || cards.length === 0} onClick={() => void runAnki()}>
              Export to Anki
            </button>
          </div>

          {toolkit && !toolkit.available && (
            <div className="text-[10px] text-[var(--su-text-muted)]">
              Intelligence Toolkit not reachable ({toolkit.reason}). The native checks above still work.
            </div>
          )}
          {toolkitCheck && (
            <div className="rounded-[10px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] p-2 text-[10px] flex flex-col gap-0.5">
              <div className="tabular-nums">
                {toolkitCheck.engine}: {toolkitCheck.coverage.passed} passed · {toolkitCheck.coverage.failed} failed · {toolkitCheck.coverage.blocked} blocked · {toolkitCheck.coverage.notCheckable} not checkable · {toolkitCheck.coverage.notEvaluated} not evaluated, of {toolkitCheck.coverage.total} cards
              </div>
              <div className="text-[var(--su-text-muted)]">
                A pass means the model&apos;s answer contains the key word from the saved answer. This is a string check, not a judgment of correctness.
              </div>
              {toolkitCheck.items.filter((i) => i.status !== 'passed').map((i) => (
                <div key={i.cardId} className="text-[var(--su-warning)]">{i.status}: {i.front}{i.error ? ` (${i.error})` : ''}</div>
              ))}
            </div>
          )}
          {check && (
            <div className="rounded-[10px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] p-2 text-[10px] flex flex-col gap-0.5">
              <div className="tabular-nums">
                {check.duplicates.length} duplicate(s) · {check.empty.length} empty · {check.modelChecked ? `Evaluated ${check.coverage.judged} of ${check.coverage.total} cards: ${check.verdicts.filter((v) => v.verdict === 'supported').length} supported · ${check.verdicts.filter((v) => v.verdict !== 'supported').length} flagged · ${check.coverage.notReturned.length} not evaluated` : 'No guide linked, so support was not checked.'}
              </div>
              {check.verdicts.filter((v) => v.verdict !== 'supported').map((v) => (
                <div key={v.id} className="text-[var(--su-warning)]">
                  {v.verdict}: {cards.find((c) => c.id === v.id)?.front || v.id} — {v.note}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <div
      ref={rootRef}
      className="flex flex-col h-full min-h-0 gap-2 p-2.5 text-[var(--su-text-primary)]"
      onMouseDown={(e) => e.stopPropagation()}
    >
      {error && (
        <div className="rounded-[8px] border border-[var(--su-error)]/40 bg-[var(--su-error-soft)] p-2 text-[10px] text-[var(--su-error)] shrink-0">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[8px] border border-[var(--su-success)]/40 bg-[var(--su-success-soft)] p-2 text-[10px] text-[var(--su-success)] shrink-0">
          {notice}
        </div>
      )}

      {compact ? (
        <>
          <div className="flex gap-1 p-0.5 rounded-[10px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] shrink-0">
            <button
              type="button"
              onClick={() => setCompactTab('study')}
              className={`flex-1 py-1 px-2 rounded-[7px] text-[10px] font-medium cursor-pointer ${
                compactTab === 'study'
                  ? 'bg-[var(--su-accent-soft)] text-[var(--su-accent)]'
                  : 'text-[var(--su-text-secondary)]'
              }`}
            >
              Study Cards
            </button>
            <button
              type="button"
              onClick={() => setCompactTab('decks')}
              className={`flex-1 py-1 px-2 rounded-[7px] text-[10px] font-medium cursor-pointer ${
                compactTab === 'decks'
                  ? 'bg-[var(--su-accent-soft)] text-[var(--su-accent)]'
                  : 'text-[var(--su-text-secondary)]'
              }`}
            >
              Decks &amp; Generate ({decks.length})
            </button>
          </div>
          <div className="flex-1 min-h-0 flex flex-col">
            {compactTab === 'study' ? studyWorkspace : decksSidebar}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-[172px_minmax(0,1fr)] gap-2.5 flex-1 min-h-0">
          {decksSidebar}
          {studyWorkspace}
        </div>
      )}
    </div>
  );
};

export default DigitalFlashcardsWorkspace;
