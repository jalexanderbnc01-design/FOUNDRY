import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
}

const box = 'rounded border border-slate-700 bg-slate-950/60 text-slate-100 text-[11px] px-2 py-1 w-full';
const btn = 'px-2 py-1 rounded border border-slate-600 bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-100 disabled:opacity-40';
const btnPrimary = 'px-2 py-1 rounded border border-cyan-500/50 bg-cyan-500/20 hover:bg-cyan-500/30 text-[11px] text-cyan-100 disabled:opacity-40';

// Quality grades map to the existing SM-2 scheduler on the server (0-5).
const GRADES: Array<{ quality: number; label: string }> = [
  { quality: 1, label: 'Again' },
  { quality: 3, label: 'Hard' },
  { quality: 4, label: 'Good' },
  { quality: 5, label: 'Easy' },
];

export const DigitalFlashcardsWorkspace: React.FC<Props> = ({ courseId }) => {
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
  const [check, setCheck] = useState<DeckCheck | null>(null);
  const [toolkit, setToolkit] = useState<ToolkitStatusResult | null>(null);
  const [toolkitCheck, setToolkitCheck] = useState<ToolkitDeckCheck | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [d, g, docs] = await Promise.all([listDecks(courseId), listStudyGuides(courseId), listSourceDocuments(courseId)]);
      setDecks(d);
      setGuides(g);
      setDocuments(docs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load decks.');
    }
  }, [courseId]);

  useEffect(() => {
    void refresh();
    void toolkitStatus().then(setToolkit);
  }, [refresh]);

  const openDeck = useCallback(async (d: FlashcardDeck) => {
    setDeck(d);
    setIndex(0);
    setRevealed(false);
    setEditing(false);
    setCheck(null);
    setError(null);
    try {
      setCards(await listCards(d.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load cards.');
    }
  }, []);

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
      });
      await refresh();
      await openDeck(r.deck);
      setNotice(
        r.shortfall > 0
          ? `Generated ${r.cards.length} of ${r.requested} requested cards in "${r.deck.title}". The model did not produce ${r.shortfall} more after retrying.`
          : `Generated ${r.cards.length} of ${r.requested} requested cards in "${r.deck.title}".`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setBusy(null);
    }
  };

  const runCreateDeck = async () => {
    const title = window.prompt('Deck name', 'New deck');
    if (!title || !title.trim()) return;
    setBusy('deck');
    try {
      const d = await createDeck({ courseId, title: title.trim() });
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
    if (!window.confirm('Delete this card? This cannot be undone.')) return;
    setBusy('delete');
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

  return (
    <div className="flex flex-col h-full min-h-0 gap-1.5 text-slate-200">
      {error && <div className="rounded border border-rose-600/50 bg-rose-950/40 p-1.5 text-[10px] text-rose-200">{error}</div>}
      {notice && <div className="rounded border border-emerald-600/40 bg-emerald-950/30 p-1.5 text-[10px] text-emerald-200">{notice}</div>}

      <div className="grid grid-cols-[160px_minmax(0,1fr)] gap-2 flex-1 min-h-0">
        {/* Decks and sources */}
        <div className="flex flex-col min-h-0 gap-2 overflow-auto pr-1">
          <button className={btn} disabled={busy !== null} onClick={() => void runCreateDeck()}>+ New deck</button>
          <div className="text-[10px] uppercase tracking-wide text-slate-400">Decks</div>
          {decks.map((d) => (
            <button key={d.id} onClick={() => void openDeck(d)} className={`text-left text-[10px] truncate rounded px-1 py-0.5 ${deck?.id === d.id ? 'bg-cyan-500/20 text-cyan-100' : 'hover:bg-slate-800'}`}>
              {d.title}
            </button>
          ))}
          <div className="text-[10px] uppercase tracking-wide text-slate-400 mt-2">Generate from</div>
          <select className={box} value={sourceGuide} onChange={(e) => setSourceGuide(e.target.value)}>
            <option value="">Course documents</option>
            {guides.map((g) => <option key={g.id} value={g.id}>Guide: {g.title}</option>)}
          </select>
          {!sourceGuide && documents.map((d) => (
            <label key={d.id} className="flex items-start gap-1.5 text-[10px] cursor-pointer">
              <input type="checkbox" checked={selectedDocs.includes(d.id)} onChange={() => setSelectedDocs((p) => (p.includes(d.id) ? p.filter((x) => x !== d.id) : [...p, d.id]))} />
              <span className="truncate">{d.title || d.name || d.id}</span>
            </label>
          ))}
          <input className={box} type="number" min={5} max={50} value={count} onChange={(e) => setCount(Number(e.target.value) || 20)} />
          <button className={btnPrimary} disabled={busy !== null || (!sourceGuide && selectedDocs.length === 0)} onClick={() => void runGenerate()}>
            {busy === 'generate' ? 'Generating…' : 'Generate cards'}
          </button>
          <div className="text-[10px] text-slate-500">Cards are created only from the guide or documents you choose here.</div>
        </div>

        {/* Workspace */}
        <div className="flex flex-col min-h-0 min-w-0 gap-1.5 overflow-auto">
          {!deck && <div className="text-[11px] text-slate-400">Choose or create a deck, or generate cards from a study guide.</div>}
          {deck && (
            <>
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span className="truncate">{deck.title}{linkedGuide ? ` · from guide "${linkedGuide.title}"` : ''}</span>
                <span className="whitespace-nowrap">{cards.length} cards · {dueCount} due · {reviewedCount} reviewed</span>
              </div>

              {current ? (
                <div className="rounded border border-slate-700 p-3 min-h-[120px] flex flex-col gap-2">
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
                      <div className="text-[12px] font-medium">{current.front}</div>
                      {revealed ? (
                        <div className="text-[11px] text-emerald-100 whitespace-pre-wrap">{current.back}</div>
                      ) : (
                        <button className={btn} onClick={() => setRevealed(true)}>Reveal answer</button>
                      )}
                      {current.hint && <div className="text-[10px] text-slate-500">Hint: {current.hint}</div>}
                      {flagged(current.id) && <div className="text-[10px] text-amber-200">⚠ {flagged(current.id)}</div>}
                      {current.sourceRef?.guideId && <div className="text-[10px] text-slate-500">Source: study guide</div>}
                    </>
                  )}
                </div>
              ) : (
                <div className="text-[11px] text-slate-400">This deck has no cards yet. Add one below.</div>
              )}

              {current && !editing && (
                <>
                  <div className="flex gap-1.5 flex-wrap items-center">
                    <button className={btn} disabled={cards.length < 2} onClick={() => { setIndex((i) => (i - 1 + cards.length) % cards.length); setRevealed(false); }}>Previous</button>
                    <button className={btn} disabled={cards.length < 2} onClick={() => { setIndex((i) => (i + 1) % cards.length); setRevealed(false); }}>Next</button>
                    <button className={btn} onClick={() => { setEditing(true); setDraftFront(current.front); setDraftBack(current.back); setDraftHint(current.hint || ''); }}>Edit</button>
                    <button className="text-[10px] text-rose-300" disabled={busy !== null} onClick={() => void removeCard()}>Delete</button>
                    <span className="text-[10px] text-slate-500 ml-auto">{index + 1} / {cards.length}</span>
                  </div>
                  {revealed && (
                    <div className="flex gap-1.5">
                      {GRADES.map((g) => <button key={g.quality} className={btn} disabled={busy !== null} onClick={() => void grade(g.quality)}>{g.label}</button>)}
                    </div>
                  )}
                </>
              )}

              <div className="rounded border border-slate-800 p-2 flex flex-col gap-1">
                <div className="text-[10px] uppercase tracking-wide text-slate-400">Add card</div>
                <input className={box} value={newFront} onChange={(e) => setNewFront(e.target.value)} placeholder="Question" />
                <input className={box} value={newBack} onChange={(e) => setNewBack(e.target.value)} placeholder="Answer" />
                <button className={btn} disabled={busy !== null} onClick={() => void addCard()}>Add card</button>
              </div>

              <div className="flex gap-1.5 flex-wrap pt-1 border-t border-slate-800">
                <button className={btn} disabled={busy !== null || cards.length === 0} onClick={() => void runCheck()}>{busy === 'check' ? 'Checking…' : 'Check deck'}</button>
                <button
                  className={btn}
                  disabled={busy !== null || cards.length === 0 || !toolkit?.available}
                  onClick={() => void runToolkitCheck()}
                  title={toolkit?.available ? 'Answers each card through the Intelligence Toolkit Evaluation Workbench' : (toolkit?.reason || 'Intelligence Toolkit is not reachable')}
                >
                  {busy === 'toolkit' ? 'Running Toolkit check…' : 'Toolkit quality check'}
                </button>
                <button className={btn} disabled={busy !== null || cards.length === 0} onClick={() => void runAnki()}>Export to Anki</button>
              </div>
              {toolkit && !toolkit.available && (
                <div className="text-[10px] text-slate-500">Intelligence Toolkit not reachable ({toolkit.reason}). The native checks above still work.</div>
              )}
              {toolkitCheck && (
                <div className="rounded border border-slate-700 p-1.5 text-[10px] flex flex-col gap-0.5">
                  <div>{toolkitCheck.engine}: {toolkitCheck.coverage.passed} passed · {toolkitCheck.coverage.failed} failed · {toolkitCheck.coverage.blocked} blocked · {toolkitCheck.coverage.notCheckable} not checkable · {toolkitCheck.coverage.notEvaluated} not evaluated, of {toolkitCheck.coverage.total} cards</div>
                  <div className="text-slate-500">A pass means the model&apos;s answer contains the key word from the saved answer. This is a string check, not a judgment of correctness.</div>
                  {toolkitCheck.items.filter((i) => i.status !== 'passed').map((i) => (
                    <div key={i.cardId} className="text-amber-200">{i.status}: {i.front}{i.error ? ` (${i.error})` : ''}</div>
                  ))}
                </div>
              )}
              {check && (
                <div className="rounded border border-slate-700 p-1.5 text-[10px] flex flex-col gap-0.5">
                  <div>{check.duplicates.length} duplicate(s) · {check.empty.length} empty · {check.modelChecked ? `Evaluated ${check.coverage.judged} of ${check.coverage.total} cards: ${check.verdicts.filter((v) => v.verdict === 'supported').length} supported · ${check.verdicts.filter((v) => v.verdict !== 'supported').length} flagged · ${check.coverage.notReturned.length} not evaluated` : 'No guide linked, so support was not checked.'}</div>
                  {check.verdicts.filter((v) => v.verdict !== 'supported').map((v) => <div key={v.id} className="text-amber-200">{v.verdict}: {cards.find((c) => c.id === v.id)?.front || v.id} — {v.note}</div>)}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default DigitalFlashcardsWorkspace;
