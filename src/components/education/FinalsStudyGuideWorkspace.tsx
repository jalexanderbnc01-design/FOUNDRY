import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  assistStudyGuide,
  ConflictError,
  deleteStudyGuide,
  evaluateStudyGuide,
  exportStudyGuide,
  generateDeck,
  generateStudyGuide,
  GuideEvaluationResult,
  listSourceDocuments,
  listStudyGuides,
  practiceQuestions,
  ResearchResult,
  saveStudyGuide,
  SourceDocument,
  SourceRef,
  StudyGuide,
  StudyGuideSection,
  ToolkitGuideCheck,
  ToolkitStatusResult,
  toolkitGuideCheck,
  toolkitResearch,
  toolkitStatus,
} from '../../services/education/studyWorkspaceApi';

interface Props {
  courseId: string;
  artifactId?: string;
}

const DIFFICULTY: Array<{ value: string; label: string }> = [
  { value: 'introductory', label: 'Introductory' },
  { value: 'undergraduate', label: 'Undergraduate' },
  { value: 'advanced', label: 'Advanced' },
];

const DEPTH: Array<{ value: string; label: string; hint: string }> = [
  { value: 'overview', label: 'Overview', hint: 'Short sections' },
  { value: 'standard', label: 'Standard', hint: '4–6 sections' },
  { value: 'detailed', label: 'Detailed', hint: 'Full explanations' },
];

const ASSIST_ACTIONS = [
  { value: 'explain', label: 'Explain' },
  { value: 'summarize', label: 'Summarize' },
  { value: 'research', label: 'Research' },
  { value: 'evaluate', label: 'Evaluate' },
  { value: 'revise', label: 'Revise' },
];

const box = 'foundry-glass-input rounded-lg text-[11px] px-2.5 py-1.5 w-full';
const btn = 'su-btn !min-h-[28px] px-2.5 py-1 text-[11px] cursor-pointer';
const btnPrimary = 'su-btn su-btn--primary !min-h-[28px] px-2.5 py-1 text-[11px] cursor-pointer';

function emptySection(): StudyGuideSection {
  return { heading: 'New section', keyConcepts: [], explanation: '', practiceQuestions: [], sourceRefs: [] };
}

export const FinalsStudyGuideWorkspace: React.FC<Props> = ({ courseId, artifactId }) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [compact, setCompact] = useState(false);
  const [compactTab, setCompactTab] = useState<'editor' | 'sources' | 'assistant'>('editor');

  const [documents, setDocuments] = useState<SourceDocument[]>([]);
  const [selectedDocs, setSelectedDocs] = useState<string[]>([]);
  const [guides, setGuides] = useState<StudyGuide[]>([]);
  const [guide, setGuide] = useState<StudyGuide | null>(null);
  const [baseUpdatedAt, setBaseUpdatedAt] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState<StudyGuide | null>(null);

  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState('undergraduate');
  const [depth, setDepth] = useState('standard');
  const [engine, setEngine] = useState<'native' | 'toolkit'>('native');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sectionIndex, setSectionIndex] = useState(0);
  const [evaluation, setEvaluation] = useState<GuideEvaluationResult | null>(null);
  const [assistOutput, setAssistOutput] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [toolkit, setToolkit] = useState<ToolkitStatusResult | null>(null);
  const [toolkitGuide, setToolkitGuide] = useState<ToolkitGuideCheck | null>(null);
  const [researchQuery, setResearchQuery] = useState('');
  const [research, setResearch] = useState<ResearchResult | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width || 700;
      setCompact(w < 600);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const openGuide = useCallback((g: StudyGuide) => {
    setGuide(structuredClone(g));
    setBaseUpdatedAt(g.updatedAt);
    setSelectedDocs(g.sourceDocumentIds || []);
    setDirty(false);
    setConflict(null);
    setEvaluation(null);
    setToolkitGuide(null);
    setAssistOutput(null);
    setSectionIndex(0);
    setError(null);
    setConfirmDelete(false);
    setCompactTab('editor');
  }, []);

  const refresh = useCallback(async () => {
    try {
      const [docs, gs] = await Promise.all([listSourceDocuments(courseId), listStudyGuides(courseId)]);
      setDocuments(docs);
      setGuides(gs);
      if (artifactId) {
        const match = gs.find((item) => item.id === artifactId);
        if (match && guide?.id !== match.id) {
          openGuide(match);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sources.');
    }
  }, [courseId, artifactId, guide?.id, openGuide]);

  useEffect(() => {
    void refresh();
    void toolkitStatus().then(setToolkit);
  }, [refresh]);

  const toggleDoc = (id: string) =>
    setSelectedDocs((prev) => (prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]));

  const selectedRefs: SourceRef[] = useMemo(
    () => documents.filter((d) => selectedDocs.includes(d.id)).map((d) => ({ id: d.id, title: d.title || d.name || d.id })),
    [documents, selectedDocs],
  );

  const runGenerate = async () => {
    const chosen = documents.filter((d) => selectedDocs.includes(d.id));
    const sourceText = chosen.map((d) => d.extractedText || d.content || '').join('\n\n').slice(0, 12000);
    if (!sourceText.trim()) {
      setError('Select at least one course document with text before generating.');
      return;
    }
    setBusy('generate');
    setError(null);
    try {
      const created = await generateStudyGuide({
        courseId,
        topic: `${topic || 'Selected course material'} (${depth} depth)`,
        difficulty,
        sourceDocumentIds: selectedDocs,
        sourceText,
        engine,
        depth,
      });
      const withRefs: StudyGuide = {
        ...created,
        sourceDocumentIds: selectedDocs,
        sections: (created.sections || []).map((s) => ({ ...s, sourceRefs: selectedRefs })),
      };
      openGuide(withRefs);
      setDirty(true);
      setNotice(
        created.generation
          ? `Generated by the Intelligence Toolkit (${created.generation.model || 'model not reported'}). AI-generated; checked for structure only, not validated for educational correctness. Review the content, then Save.`
          : 'Generated with FOUNDRY native generation. Review the content, then Save.',
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setBusy(null);
    }
  };

  const updateGuide = (changes: Partial<StudyGuide>) => {
    setGuide((g) => (g ? { ...g, ...changes } : g));
    setDirty(true);
  };

  const updateSection = (index: number, changes: Partial<StudyGuideSection>) => {
    setGuide((g) => {
      if (!g) return g;
      const sections = g.sections.map((s, i) => (i === index ? { ...s, ...changes } : s));
      return { ...g, sections };
    });
    setDirty(true);
  };

  const save = async () => {
    if (!guide) return;
    setBusy('save');
    setError(null);
    try {
      const saved = await saveStudyGuide({ ...guide, sourceDocumentIds: selectedDocs }, baseUpdatedAt);
      openGuide(saved);
      setNotice('Saved.');
      await refresh();
    } catch (err) {
      if (err instanceof ConflictError) {
        setConflict(err.latest);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Save failed.');
      }
    } finally {
      setBusy(null);
    }
  };

  const reloadLatest = () => {
    if (conflict) openGuide(conflict);
    setNotice('Loaded the latest saved version.');
  };

  const removeGuide = async () => {
    if (!guide) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy('delete');
    setConfirmDelete(false);
    try {
      const result = await deleteStudyGuide(guide.id);
      setGuide(null);
      await refresh();
      setNotice(
        result.unlinkedDecks > 0
          ? `Study guide deleted. ${result.unlinkedDecks} linked flashcard deck${result.unlinkedDecks === 1 ? ' was' : 's were'} kept and unlinked from it; their cards and review history are unchanged.`
          : 'Study guide deleted.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusy(null);
    }
  };

  const runEvaluate = async () => {
    if (!guide) return;
    if (selectedDocs.length === 0) {
      setError('Select the source documents to check accuracy against.');
      return;
    }
    setBusy('evaluate');
    setError(null);
    try {
      const r = await evaluateStudyGuide(guide.id, selectedDocs);
      setEvaluation(r);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setBusy(null);
    }
  };

  const runToolkitGuideCheck = async () => {
    if (!guide) return;
    setBusy('toolkit');
    setError(null);
    try {
      setToolkitGuide(await toolkitGuideCheck(guide.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Toolkit check failed.');
    } finally {
      setBusy(null);
    }
  };

  const runResearch = async () => {
    setBusy('research');
    setError(null);
    try {
      setResearch(await toolkitResearch(researchQuery.trim()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Research search failed.');
    } finally {
      setBusy(null);
    }
  };

  const runPractice = async () => {
    if (!guide) return;
    setBusy('practice');
    setError(null);
    try {
      const questions = await practiceQuestions(guide.id, sectionIndex, 3);
      const current = guide.sections[sectionIndex];
      updateSection(sectionIndex, { practiceQuestions: [...(current?.practiceQuestions || []), ...questions] });
      setNotice(`Added ${questions.length} practice question(s). Save to keep them.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Practice generation failed.');
    } finally {
      setBusy(null);
    }
  };

  const runAssist = async (action: string, instruction?: string) => {
    if (!guide) return;
    setBusy('assist');
    setError(null);
    try {
      const text = await assistStudyGuide({ guideId: guide.id, action, instruction });
      setAssistOutput(text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI assistant failed.');
    } finally {
      setBusy(null);
    }
  };

  const runExport = async () => {
    if (!guide) return;
    if (dirty) {
      setError('Save before exporting so the file matches the saved guide.');
      return;
    }
    setBusy('export');
    setError(null);
    try {
      const path = await exportStudyGuide(guide);
      setNotice(`Exported to ${path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(null);
    }
  };

  const makeDeck = async () => {
    if (!guide) return;
    if (dirty) {
      setError('Save the guide before creating flashcards from it.');
      return;
    }
    setBusy('deck');
    setError(null);
    try {
      const r = await generateDeck({ courseId, deckTitle: `${guide.title} — Flashcards`, count: 20, studyGuideId: guide.id, sourceDocumentIds: selectedDocs });
      setNotice(`Created deck "${r.deck.title}" with ${r.cards.length} cards. Open Digital Flashcards to study it.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Flashcard generation failed.');
    } finally {
      setBusy(null);
    }
  };

  const section = guide?.sections[sectionIndex];

  const sourcesPane = (
    <div className="foundry-scroll-area flex flex-col min-h-0 min-w-0 gap-2 overflow-y-auto overflow-x-hidden pr-1">
      <div className="text-[10px] uppercase tracking-wider text-[var(--su-text-muted)]">Course sources</div>
      {documents.length === 0 && <div className="text-[10px] text-[var(--su-text-muted)]">No course documents yet.</div>}
      {documents.map((d) => (
        <label key={d.id} className="flex items-start gap-1.5 min-w-0 text-[10px] text-[var(--su-text-secondary)] cursor-pointer">
          <input type="checkbox" className="shrink-0 mt-0.5" checked={selectedDocs.includes(d.id)} onChange={() => toggleDoc(d.id)} />
          <span className="truncate min-w-0 flex-1">{d.title || d.name || d.id}</span>
        </label>
      ))}

      <div className="text-[10px] uppercase tracking-wider text-[var(--su-text-muted)] mt-2">Toolkit research</div>
      {toolkit && !toolkit.available && (
        <div className="text-[10px] text-[var(--su-text-muted)]">
          Intelligence Toolkit not reachable. Guides still work without it.
        </div>
      )}
      <input className={box} placeholder="Research question" value={researchQuery} onChange={(e) => setResearchQuery(e.target.value)} />
      <button className={`${btn} whitespace-normal text-center leading-tight`} disabled={busy !== null || !toolkit?.available || !researchQuery.trim()} onClick={() => void runResearch()}>
        {busy === 'research' ? 'Searching…' : 'Search Notion & Memory'}
      </button>
      {research && (
        <div className="flex flex-col gap-1 text-[10px]">
          <div className="text-[var(--su-text-muted)]">Status {research.status} · {research.sources.length} source(s)</div>
          {research.sources.map((s) => (
            <div key={s.sourceId} className="rounded-[8px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] p-1.5">
              <div className="text-[var(--su-text-primary)] truncate font-medium">{s.title}</div>
              <div className="text-[var(--su-text-muted)]">{s.origin}</div>
              <div className="text-[var(--su-text-secondary)] line-clamp-3">{s.snippet}</div>
            </div>
          ))}
        </div>
      )}

      <div className="text-[10px] uppercase tracking-wider text-[var(--su-text-muted)] mt-2">Study guides</div>
      {guides.map((g) => (
        <button
          key={g.id}
          onClick={() => openGuide(g)}
          className={`text-left text-[11px] truncate rounded-[8px] px-2 py-1 cursor-pointer transition-colors ${
            guide?.id === g.id
              ? 'bg-[var(--su-accent-soft)] text-[var(--su-accent)] font-medium'
              : 'text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)] hover:text-[var(--su-text-primary)]'
          }`}
        >
          {g.title}
        </button>
      ))}
    </div>
  );

  const editorPane = (
    <div className="flex flex-col min-h-0 min-w-0 gap-2">
      {!guide ? (
        <div className="flex flex-col gap-2">
          <input className={box} placeholder="Topic (optional)" value={topic} onChange={(e) => setTopic(e.target.value)} />
          <div className="flex flex-wrap gap-1.5">
            <select className={`${box} flex-1 min-w-[120px]`} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              {DIFFICULTY.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
            <select className={`${box} flex-1 min-w-[140px]`} value={depth} onChange={(e) => setDepth(e.target.value)}>
              {DEPTH.map((d) => <option key={d.value} value={d.value}>{d.label} — {d.hint}</option>)}
            </select>
          </div>
          <select className={box} value={engine} onChange={(e) => setEngine(e.target.value as 'native' | 'toolkit')} aria-label="Generator">
            <option value="native">FOUNDRY native generation</option>
            <option value="toolkit" disabled={!toolkit?.available}>
              {toolkit?.available ? 'Intelligence Toolkit explanation' : 'Intelligence Toolkit (unavailable)'}
            </option>
          </select>
          <button className={btnPrimary} disabled={busy !== null} onClick={() => void runGenerate()}>
            {busy === 'generate' ? 'Generating…' : 'Generate study guide'}
          </button>
          <div className="text-[10px] text-[var(--su-text-muted)]">
            Choose sources {compact ? 'in the Sources tab' : 'on the left'}. Only the selected documents are sent to the model.
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1.5">
            <input className={box} value={guide.title} onChange={(e) => updateGuide({ title: e.target.value })} />
            <span className="text-[10px] text-[var(--su-text-muted)] whitespace-nowrap">
              {dirty ? 'Unsaved' : 'Saved'}
            </span>
          </div>
          <textarea className={`${box} h-14 shrink-0`} placeholder="Overview" value={guide.content || ''} onChange={(e) => updateGuide({ content: e.target.value })} />
          <div className="flex gap-1 flex-wrap shrink-0">
            {guide.sections.map((s, i) => (
              <button
                key={i}
                onClick={() => setSectionIndex(i)}
                className={`text-[10px] px-2 py-1 rounded-[7px] border cursor-pointer transition-colors ${
                  i === sectionIndex
                    ? 'border-[var(--su-accent)] bg-[var(--su-accent-soft)] text-[var(--su-accent)] font-medium'
                    : 'border-[var(--su-border)] text-[var(--su-text-secondary)] hover:bg-[var(--su-glass-bg-control-hover)]'
                }`}
              >
                {i + 1}. {s.heading || 'Untitled'}
              </button>
            ))}
            <button className={btn} onClick={() => { updateGuide({ sections: [...guide.sections, emptySection()] }); setSectionIndex(guide.sections.length); }}>
              + Section
            </button>
          </div>
          {section && (
            <div className="foundry-scroll-area flex flex-col gap-1.5 min-h-0 flex-1 overflow-y-auto pr-1">
              <input className={box} value={section.heading} onChange={(e) => updateSection(sectionIndex, { heading: e.target.value })} />
              <input className={box} placeholder="Key concepts (separate with ;)" value={(section.keyConcepts || []).join('; ')} onChange={(e) => updateSection(sectionIndex, { keyConcepts: e.target.value.split(';').map((x) => x.trim()).filter(Boolean) })} />
              <textarea className={`${box} h-28`} placeholder="Detailed explanation" value={section.explanation || ''} onChange={(e) => updateSection(sectionIndex, { explanation: e.target.value })} />
              <div className="text-[10px] text-[var(--su-text-muted)]">
                Sources: {(section.sourceRefs || []).length ? (section.sourceRefs || []).map((r) => r.title).join(', ') : 'none recorded'}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wider text-[var(--su-text-muted)]">Practice questions</span>
                <button className={btn} disabled={busy !== null} onClick={() => void runPractice()}>
                  {busy === 'practice' ? 'Writing…' : 'Generate 3'}
                </button>
              </div>
              {(section.practiceQuestions || []).map((q, qi) => (
                <div key={qi} className="rounded-[8px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] p-2 flex flex-col gap-1">
                  <input className={box} value={q.question} onChange={(e) => updateSection(sectionIndex, { practiceQuestions: (section.practiceQuestions || []).map((x, j) => (j === qi ? { ...x, question: e.target.value } : x)) })} />
                  <input className={box} value={q.answer} onChange={(e) => updateSection(sectionIndex, { practiceQuestions: (section.practiceQuestions || []).map((x, j) => (j === qi ? { ...x, answer: e.target.value } : x)) })} />
                  <button className="text-[10px] text-[var(--su-error)] self-end cursor-pointer" onClick={() => updateSection(sectionIndex, { practiceQuestions: (section.practiceQuestions || []).filter((_, j) => j !== qi) })}>
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="flex gap-1.5 flex-wrap pt-1.5 border-t border-[var(--su-border)] shrink-0">
            <button className={btnPrimary} disabled={busy !== null || !dirty} onClick={() => void save()}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
            <button className={btn} disabled={busy !== null} onClick={() => void runEvaluate()}>{busy === 'evaluate' ? 'Checking…' : 'Review'}</button>
            <button className={btn} disabled={busy !== null || !toolkit?.available} title={toolkit?.available ? 'Runs key-term checks through the Intelligence Toolkit Evaluation Workbench' : (toolkit?.reason || 'Intelligence Toolkit is not reachable')} onClick={() => void runToolkitGuideCheck()}>
              {busy === 'toolkit' ? 'Running Toolkit check…' : 'Toolkit check'}
            </button>
            <button className={btn} disabled={busy !== null} onClick={() => void runExport()}>Export</button>
            <button className={btn} disabled={busy !== null} onClick={() => void makeDeck()}>Make flashcards</button>
            <button
              className={`su-btn !min-h-[28px] px-2 text-[10px] ml-auto ${confirmDelete ? 'su-btn--danger' : 'text-[var(--su-error)]'}`}
              disabled={busy !== null}
              onClick={() => void removeGuide()}
            >
              {confirmDelete ? 'Confirm delete' : 'Delete guide'}
            </button>
            {confirmDelete && (
              <button className={btn} onClick={() => setConfirmDelete(false)}>Keep</button>
            )}
          </div>

          {evaluation && (
            <div className="rounded-[10px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] p-2 text-[10px] flex flex-col gap-1 shrink-0">
              <div className="text-[var(--su-text-muted)] uppercase tracking-wider">Verified</div>
              <div className="tabular-nums">
                {evaluation.verified.keyTermsInSource} of {evaluation.verified.keyTermsTotal} key terms appear verbatim in the selected sources
                <span className="text-[var(--su-text-muted)]"> (exact text match, {evaluation.verified.sourceCharsSearched.toLocaleString()} characters searched)</span>
              </div>
              {evaluation.verified.unmatchedKeyTerms.map((t, n) => <div key={n} className="text-[var(--su-warning)]">Not found verbatim: {t}</div>)}
              <div className="text-[var(--su-text-muted)] uppercase tracking-wider mt-1">AI estimate, not verified</div>
              <div className="tabular-nums">Accuracy {evaluation.evaluation.accuracy.score}/100 · Completeness {evaluation.evaluation.completeness.score}/100</div>
              <div className="text-[var(--su-text-secondary)]">{evaluation.evaluation.summary}</div>
              {evaluation.evaluation.accuracy.issues.map((i, n) => <div key={n} className="text-[var(--su-warning)]">⚠ {i.statement} ({i.problem})</div>)}
              {evaluation.evaluation.completeness.missingTopics.map((t, n) => <div key={n} className="text-[var(--su-text-secondary)]">Missing: {t}</div>)}
            </div>
          )}

          {toolkitGuide && (
            <div className="rounded-[10px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] p-2 text-[10px] flex flex-col gap-1 shrink-0">
              <div className="tabular-nums">
                {toolkitGuide.engine}: {toolkitGuide.coverage.passed} passed · {toolkitGuide.coverage.failed} failed · {toolkitGuide.coverage.blocked} blocked · {toolkitGuide.coverage.notCheckable} not checkable, of {toolkitGuide.coverage.total} key terms
              </div>
              <div className="text-[var(--su-text-muted)]">
                A pass means the model&apos;s answer, given only this guide, uses the key word from the saved definition.
              </div>
              {toolkitGuide.items.filter((i) => i.status !== 'passed').map((i, n) => (
                <div key={n} className="text-[var(--su-warning)]">{i.status}: {i.term}{i.error ? ` (${i.error})` : ''}</div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );

  const assistantPane = (
    <div className="foundry-scroll-area flex flex-col min-h-0 min-w-0 gap-1.5 overflow-y-auto overflow-x-hidden">
      <div className="text-[10px] uppercase tracking-wider text-[var(--su-text-muted)]">AI assistant</div>
      {!guide && <div className="text-[10px] text-[var(--su-text-muted)]">Open or generate a guide to use the assistant.</div>}
      {guide && (
        <>
          {ASSIST_ACTIONS.map((a) => (
            <button key={a.value} className={btn} disabled={busy !== null} onClick={() => void runAssist(a.value)}>
              {a.label} the guide
            </button>
          ))}
          <input className={box} placeholder="Ask about this guide" value={question} onChange={(e) => setQuestion(e.target.value)} />
          <button className={btn} disabled={busy !== null || !question.trim()} onClick={() => void runAssist('question', question)}>
            Ask
          </button>
          {busy === 'assist' && <div className="text-[10px] text-[var(--su-text-muted)]">Working…</div>}
          {assistOutput && (
            <div className="foundry-scroll-area rounded-[8px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] p-2 text-[10px] whitespace-pre-wrap max-h-56 overflow-y-auto">
              {assistOutput}
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <div
      ref={rootRef}
      className="flex flex-col h-full min-h-0 min-w-0 overflow-x-hidden gap-2 p-2.5 text-[var(--su-text-primary)]"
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
      {conflict && (
        <div className="rounded-[8px] border border-[var(--su-warning)]/40 bg-[var(--su-warning-soft)] p-2 text-[10px] text-[var(--su-warning)] flex items-center justify-between gap-2 shrink-0">
          <span>This study guide was changed elsewhere. Your edits were not saved.</span>
          <button className={btn} onClick={reloadLatest}>Reload latest</button>
        </div>
      )}

      {compact ? (
        <>
          <div className="flex gap-1 p-0.5 rounded-[10px] bg-[var(--su-bg-surface)] border border-[var(--su-border)] shrink-0">
            {([
              { id: 'editor' as const, label: 'Guide Editor' },
              { id: 'sources' as const, label: `Sources (${guides.length})` },
              { id: 'assistant' as const, label: 'AI Assistant' },
            ]).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCompactTab(t.id)}
                className={`flex-1 py-1 px-2 rounded-[7px] text-[10px] font-medium cursor-pointer whitespace-nowrap ${
                  compactTab === t.id
                    ? 'bg-[var(--su-accent-soft)] text-[var(--su-accent)]'
                    : 'text-[var(--su-text-secondary)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex-1 min-h-0 flex flex-col">
            {compactTab === 'editor' ? editorPane : compactTab === 'sources' ? sourcesPane : assistantPane}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-[178px_minmax(0,1fr)_172px] gap-2.5 flex-1 min-h-0">
          {sourcesPane}
          {editorPane}
          {assistantPane}
        </div>
      )}
    </div>
  );
};

export default FinalsStudyGuideWorkspace;
