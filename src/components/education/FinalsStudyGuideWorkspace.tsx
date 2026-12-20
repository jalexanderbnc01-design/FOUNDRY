import React, { useCallback, useEffect, useMemo, useState } from 'react';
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

const box = 'rounded border border-slate-700 bg-slate-950/60 text-slate-100 text-[11px] px-2 py-1 w-full';
const btn = 'px-2 py-1 rounded border border-slate-600 bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-100 disabled:opacity-40';
const btnPrimary = 'px-2 py-1 rounded border border-cyan-500/50 bg-cyan-500/20 hover:bg-cyan-500/30 text-[11px] text-cyan-100 disabled:opacity-40';

function emptySection(): StudyGuideSection {
  return { heading: 'New section', keyConcepts: [], explanation: '', practiceQuestions: [], sourceRefs: [] };
}

export const FinalsStudyGuideWorkspace: React.FC<Props> = ({ courseId }) => {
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

  const refresh = useCallback(async () => {
    try {
      const [docs, gs] = await Promise.all([listSourceDocuments(courseId), listStudyGuides(courseId)]);
      setDocuments(docs);
      setGuides(gs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sources.');
    }
  }, [courseId]);

  useEffect(() => {
    void refresh();
    void toolkitStatus().then(setToolkit);
  }, [refresh]);

  const openGuide = (g: StudyGuide) => {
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
  };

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
    if (!window.confirm(`Delete "${guide.title}"? This cannot be undone.`)) return;
    setBusy('delete');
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

  return (
    <div className="flex flex-col h-full min-h-0 gap-1.5 text-slate-200">
      {error && <div className="rounded border border-rose-600/50 bg-rose-950/40 p-1.5 text-[10px] text-rose-200">{error}</div>}
      {notice && <div className="rounded border border-emerald-600/40 bg-emerald-950/30 p-1.5 text-[10px] text-emerald-200">{notice}</div>}
      {conflict && (
        <div className="rounded border border-amber-600/50 bg-amber-950/40 p-1.5 text-[10px] text-amber-100 flex items-center justify-between gap-2">
          <span>This study guide was changed elsewhere. Your edits were not saved.</span>
          <button className={btn} onClick={reloadLatest}>Reload latest</button>
        </div>
      )}

      <div className="grid grid-cols-[150px_minmax(0,1fr)_170px] gap-2 flex-1 min-h-0">
        {/* Sources and saved guides */}
        <div className="flex flex-col min-h-0 gap-2 overflow-auto pr-1">
          <div className="text-[10px] uppercase tracking-wide text-slate-400">Course sources</div>
          {documents.length === 0 && <div className="text-[10px] text-slate-500">No course documents yet.</div>}
          {documents.map((d) => (
            <label key={d.id} className="flex items-start gap-1.5 text-[10px] cursor-pointer">
              <input type="checkbox" checked={selectedDocs.includes(d.id)} onChange={() => toggleDoc(d.id)} />
              <span className="truncate">{d.title || d.name || d.id}</span>
            </label>
          ))}
          <div className="text-[10px] uppercase tracking-wide text-slate-400 mt-2">Toolkit research</div>
          {toolkit && !toolkit.available && <div className="text-[10px] text-slate-500">Intelligence Toolkit not reachable. Guides still work without it.</div>}
          <input className={box} placeholder="Research question" value={researchQuery} onChange={(e) => setResearchQuery(e.target.value)} />
          <button className={btn} disabled={busy !== null || !toolkit?.available || !researchQuery.trim()} onClick={() => void runResearch()}>{busy === 'research' ? 'Searching…' : 'Search Notion and memory'}</button>
          {research && (
            <div className="flex flex-col gap-1 text-[10px]">
              <div className="text-slate-500">Status {research.status} · {research.sources.length} source(s)</div>
              {research.sources.map((s) => (
                <div key={s.sourceId} className="rounded border border-slate-800 p-1">
                  <div className="text-slate-200 truncate">{s.title}</div>
                  <div className="text-slate-500">{s.origin}</div>
                  <div className="text-slate-400 line-clamp-3">{s.snippet}</div>
                </div>
              ))}
            </div>
          )}
          <div className="text-[10px] uppercase tracking-wide text-slate-400 mt-2">Study guides</div>
          {guides.map((g) => (
            <button key={g.id} onClick={() => openGuide(g)} className={`text-left text-[10px] truncate rounded px-1 py-0.5 ${guide?.id === g.id ? 'bg-cyan-500/20 text-cyan-100' : 'hover:bg-slate-800'}`}>
              {g.title}
            </button>
          ))}
        </div>

        {/* Editor */}
        <div className="flex flex-col min-h-0 min-w-0 gap-1.5">
          {!guide ? (
            <div className="flex flex-col gap-1.5">
              <input className={box} placeholder="Topic (optional)" value={topic} onChange={(e) => setTopic(e.target.value)} />
              <div className="flex gap-1.5">
                <select className={box} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
                  {DIFFICULTY.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
                <select className={box} value={depth} onChange={(e) => setDepth(e.target.value)}>
                  {DEPTH.map((d) => <option key={d.value} value={d.value}>{d.label} — {d.hint}</option>)}
                </select>
              </div>
              <select className={box} value={engine} onChange={(e) => setEngine(e.target.value as 'native' | 'toolkit')} aria-label="Generator">
                <option value="native">FOUNDRY native generation</option>
                <option value="toolkit" disabled={!toolkit?.available}>{toolkit?.available ? 'Intelligence Toolkit explanation' : 'Intelligence Toolkit (unavailable)'}</option>
              </select>
              <button className={btnPrimary} disabled={busy !== null} onClick={() => void runGenerate()}>
                {busy === 'generate' ? 'Generating…' : 'Generate study guide'}
              </button>
              <div className="text-[10px] text-slate-500">Choose sources on the left. Only the selected documents are sent to the model.</div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1.5">
                <input className={box} value={guide.title} onChange={(e) => updateGuide({ title: e.target.value })} />
                <span className="text-[10px] text-slate-400 whitespace-nowrap">{dirty ? 'Unsaved' : 'Saved'}</span>
              </div>
              <textarea className={`${box} h-12`} placeholder="Overview" value={guide.content || ''} onChange={(e) => updateGuide({ content: e.target.value })} />
              <div className="flex gap-1 flex-wrap">
                {guide.sections.map((s, i) => (
                  <button key={i} onClick={() => setSectionIndex(i)} className={`text-[10px] px-1.5 py-0.5 rounded border ${i === sectionIndex ? 'border-cyan-500/60 bg-cyan-500/15' : 'border-slate-700 hover:bg-slate-800'}`}>
                    {i + 1}. {s.heading || 'Untitled'}
                  </button>
                ))}
                <button className={btn} onClick={() => { updateGuide({ sections: [...guide.sections, emptySection()] }); setSectionIndex(guide.sections.length); }}>+ Section</button>
              </div>
              {section && (
                <div className="flex flex-col gap-1.5 min-h-0 overflow-auto pr-1">
                  <input className={box} value={section.heading} onChange={(e) => updateSection(sectionIndex, { heading: e.target.value })} />
                  <input className={box} placeholder="Key concepts (separate with ;)" value={(section.keyConcepts || []).join('; ')} onChange={(e) => updateSection(sectionIndex, { keyConcepts: e.target.value.split(';').map((x) => x.trim()).filter(Boolean) })} />
                  <textarea className={`${box} h-28`} placeholder="Detailed explanation" value={section.explanation || ''} onChange={(e) => updateSection(sectionIndex, { explanation: e.target.value })} />
                  <div className="text-[10px] text-slate-400">
                    Sources: {(section.sourceRefs || []).length ? (section.sourceRefs || []).map((r) => r.title).join(', ') : 'none recorded'}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-wide text-slate-400">Practice questions</span>
                    <button className={btn} disabled={busy !== null} onClick={() => void runPractice()}>{busy === 'practice' ? 'Writing…' : 'Generate 3'}</button>
                  </div>
                  {(section.practiceQuestions || []).map((q, qi) => (
                    <div key={qi} className="rounded border border-slate-800 p-1.5 flex flex-col gap-1">
                      <input className={box} value={q.question} onChange={(e) => updateSection(sectionIndex, { practiceQuestions: (section.practiceQuestions || []).map((x, j) => (j === qi ? { ...x, question: e.target.value } : x)) })} />
                      <input className={box} value={q.answer} onChange={(e) => updateSection(sectionIndex, { practiceQuestions: (section.practiceQuestions || []).map((x, j) => (j === qi ? { ...x, answer: e.target.value } : x)) })} />
                      <button className="text-[10px] text-rose-300 self-end" onClick={() => updateSection(sectionIndex, { practiceQuestions: (section.practiceQuestions || []).filter((_, j) => j !== qi) })}>Remove</button>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex gap-1.5 flex-wrap pt-1 border-t border-slate-800">
                <button className={btnPrimary} disabled={busy !== null || !dirty} onClick={() => void save()}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
                <button className={btn} disabled={busy !== null} onClick={() => void runEvaluate()}>{busy === 'evaluate' ? 'Checking…' : 'Review'}</button>
                <button className={btn} disabled={busy !== null || !toolkit?.available} title={toolkit?.available ? 'Runs key-term checks through the Intelligence Toolkit Evaluation Workbench' : (toolkit?.reason || 'Intelligence Toolkit is not reachable')} onClick={() => void runToolkitGuideCheck()}>{busy === 'toolkit' ? 'Running Toolkit check…' : 'Toolkit check'}</button>
                <button className={btn} disabled={busy !== null} onClick={() => void runExport()}>Export</button>
                <button className={btn} disabled={busy !== null} onClick={() => void makeDeck()}>Make flashcards</button>
                <button className="text-[10px] text-rose-300 ml-auto" disabled={busy !== null} onClick={() => void removeGuide()}>Delete guide</button>
              </div>
              {evaluation && (
                <div className="rounded border border-slate-700 p-1.5 text-[10px] flex flex-col gap-1">
                  <div className="text-slate-400 uppercase tracking-wide">Verified</div>
                  <div>
                    {evaluation.verified.keyTermsInSource} of {evaluation.verified.keyTermsTotal} key terms appear verbatim in the selected sources
                    <span className="text-slate-500"> (exact text match, {evaluation.verified.sourceCharsSearched.toLocaleString()} characters searched)</span>
                  </div>
                  {evaluation.verified.unmatchedKeyTerms.map((t, n) => <div key={n} className="text-amber-200">Not found verbatim: {t}</div>)}
                  <div className="text-slate-400 uppercase tracking-wide mt-1">AI estimate, not verified</div>
                  <div>Accuracy {evaluation.evaluation.accuracy.score}/100 · Completeness {evaluation.evaluation.completeness.score}/100</div>
                  <div className="text-slate-400">{evaluation.evaluation.summary}</div>
                  {evaluation.evaluation.accuracy.issues.map((i, n) => <div key={n} className="text-amber-200">⚠ {i.statement} ({i.problem})</div>)}
                  {evaluation.evaluation.completeness.missingTopics.map((t, n) => <div key={n} className="text-slate-300">Missing: {t}</div>)}
                </div>
              )}
              {toolkitGuide && (
                <div className="rounded border border-slate-700 p-1.5 text-[10px] flex flex-col gap-1">
                  <div>{toolkitGuide.engine}: {toolkitGuide.coverage.passed} passed · {toolkitGuide.coverage.failed} failed · {toolkitGuide.coverage.blocked} blocked · {toolkitGuide.coverage.notCheckable} not checkable, of {toolkitGuide.coverage.total} key terms</div>
                  <div className="text-slate-500">A pass means the model&apos;s answer, given only this guide, uses the key word from the saved definition.</div>
                  {toolkitGuide.items.filter((i) => i.status !== 'passed').map((i, n) => <div key={n} className="text-amber-200">{i.status}: {i.term}{i.error ? ` (${i.error})` : ''}</div>)}
                </div>
              )}
            </>
          )}
        </div>

        {/* AI assistant */}
        <div className="flex flex-col min-h-0 gap-1.5 overflow-auto">
          <div className="text-[10px] uppercase tracking-wide text-slate-400">AI assistant</div>
          {!guide && <div className="text-[10px] text-slate-500">Open or generate a guide to use the assistant.</div>}
          {guide && (
            <>
              {ASSIST_ACTIONS.map((a) => (
                <button key={a.value} className={btn} disabled={busy !== null} onClick={() => void runAssist(a.value)}>{a.label} the guide</button>
              ))}
              <input className={box} placeholder="Ask about this guide" value={question} onChange={(e) => setQuestion(e.target.value)} />
              <button className={btn} disabled={busy !== null || !question.trim()} onClick={() => void runAssist('question', question)}>Ask</button>
              {busy === 'assist' && <div className="text-[10px] text-slate-400">Working…</div>}
              {assistOutput && <div className="rounded border border-slate-700 p-1.5 text-[10px] whitespace-pre-wrap max-h-48 overflow-auto">{assistOutput}</div>}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default FinalsStudyGuideWorkspace;
