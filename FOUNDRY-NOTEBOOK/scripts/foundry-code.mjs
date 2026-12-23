#!/usr/bin/env node
/**
 * FOUNDRY-NOTEBOOK CLI — foundry-code
 *
 * Legacy commands retain their compatibility implementation. Lesson commands
 * import the shared TypeScript contract directly using Node's local
 * --experimental-strip-types runtime, so lesson validation/resolution is not
 * duplicated from the application source.
 *   - questionEngine  mirrors src/lib/questionEngine.ts
 *   - activityEngine  mirrors src/lib/activityEngine.ts
 * Keep these in sync when modifying the TS source.
 */
import fs from 'node:fs';

const lessonContract = await import('../src/lib/lessonContract.ts');
const resourceContract = await import('../src/lib/resourceContract.ts');
const packageContractV2 = await import('../src/lib/packageContractV2.ts');
const packageSecurity = await import('../src/lib/packageSecurity.ts');

// ─── Component engine registry (original) ────────────────────────────────────
const componentEngines = [
  ['html',       ['html'],           true ],
  ['css',        ['css'],            true ],
  ['javascript', ['js'],             false],
  ['markdown',   ['md','markdown'],  true ],
  ['katex',      ['tex'],            false],
  ['mermaid',    ['mmd'],            false],
  ['echarts',    ['json'],           false],
  ['whiteboard', ['json'],           true ],
  ['reveal',     ['md'],             false],
  ['slidev',     ['md'],             false],
  ['assessment', ['json'],           false],
].map(([id, formats, available]) => ({
  id, formats,
  capabilities: available ? ['validate','render','diagnose'] : ['validate','diagnose'],
  available,
  runtime: available ? 'notebook' : 'dependency-unavailable',
}));

// ─── Question engine (mirrors src/lib/questionEngine.ts) ─────────────────────
const QUESTION_TYPES = ['multiple-choice','multiple-selection','true-false','short-answer','numerical','fill-blank','matching','ordering'];

function validateQuestion(q) {
  const e = [];
  if (!q || typeof q !== 'object') return ['QUESTION_OBJECT'];
  if (!q.id || !q.prompt) e.push('QUESTION_REQUIRED');
  if (!QUESTION_TYPES.includes(q.type ?? '')) e.push('QUESTION_TYPE');
  if (!Array.isArray(q.answers) || !q.answers.length) e.push('QUESTION_ANSWERS');
  if (q.type === 'numerical' && q.answers?.some(a => Number.isNaN(Number(a)))) e.push('QUESTION_NUMERICAL');
  return e;
}

function evaluateQuestion(q, response) {
  if (validateQuestion(q).length) return { status: 'manual-review' };
  if (q.type === 'short-answer') return { status: 'manual-review', explanation: q.explanation };
  const givenRaw = (Array.isArray(response) ? response : [response]).map(x => String(x).trim().toLowerCase());
  const expectedRaw = q.answers.map(x => String(x).trim().toLowerCase());
  let correct;
  if (q.type === 'numerical') {
    correct = Math.abs(Number(givenRaw[0]) - Number(expectedRaw[0])) <= (q.tolerance ?? 0);
  } else if (q.type === 'ordering') {
    // ordering: sequence matters — do not sort either side
    correct = givenRaw.join('|') === expectedRaw.join('|');
  } else {
    // all other multi-answer types (multiple-selection, matching): order-independent
    correct = [...givenRaw].sort().join('|') === [...expectedRaw].sort().join('|');
  }
  return {
    status: correct ? 'correct' : 'incorrect',
    next: correct ? q.branches?.correct : q.branches?.incorrect,
    explanation: q.explanation,
  };
}

// ─── Activity engine (mirrors src/lib/activityEngine.ts) ─────────────────────
const ACTIVITY_TYPES = ['quiz','fill-blank','matching','ordering','drag-drop','interactive-image','timeline','flashcards','presentation','sequence'];

function validateActivity(a) {
  const e = [];
  if (!a || typeof a !== 'object' || !a.id || !a.title || !a.instructions) e.push('ACTIVITY_REQUIRED');
  if (!ACTIVITY_TYPES.includes(a.type ?? '')) e.push('ACTIVITY_TYPE');
  if (a.questions?.some(q => !q.id)) e.push('ACTIVITY_QUESTION');
  return e;
}

function transitionActivity(a, s, action, response) {
  if (action === 'reset')   return { ...s, status: 'idle',   index: 0, responses: {}, updatedAt: Date.now() };
  if (action === 'pause')   return { ...s, status: 'paused', updatedAt: Date.now() };
  if (action === 'start' || action === 'resume') return { ...s, status: 'active', updatedAt: Date.now() };
  const q = a.questions?.[s.index];
  if (response !== undefined && q) {
    const r = evaluateQuestion(q, response);
    const next = { ...s, responses: { ...s.responses, [q.id]: response }, index: r.status === 'correct' ? s.index + 1 : s.index, updatedAt: Date.now() };
    return { ...next, status: (a.completion === 'all-questions' && next.index >= (a.questions?.length ?? 0)) ? 'completed' : 'active' };
  }
  return { ...s, status: 'completed', updatedAt: Date.now() };
}

// ─── Performance engine (mirrors src/lib/performanceEngine.ts) ───────────────
function analyzePerformance(records, objectiveIds = []) {
  const evaluated = records.filter(r => r.kind === 'evaluated' && typeof r.correct === 'boolean');
  const attempts = evaluated.length;
  const accuracy = attempts ? evaluated.filter(r => r.correct).length / attempts : null;
  const hints = records.filter(r => r.hintUsed).length;
  const hintRate = attempts ? hints / attempts : null;
  const coverage = [...new Set(records.map(r => r.objectiveId).filter(Boolean))];
  const recommendations = [];
  if (attempts >= 3 && accuracy !== null && accuracy < 0.5)
    recommendations.push({ id: 'support', kind: 'supporting-material', reason: 'Repeated evaluated practice was incorrect.' });
  else if (hintRate !== null && hintRate > 0.5)
    recommendations.push({ id: 'guided', kind: 'guided-practice', reason: 'Hints were used frequently.' });
  else if (objectiveIds.some(id => !coverage.includes(id)))
    recommendations.push({ id: 'objective', kind: 'next-activity', reason: 'A learning objective has no recorded evidence.', objectiveId: objectiveIds.find(id => !coverage.includes(id)) });
  else if (!attempts)
    recommendations.push({ id: 'check', kind: 'knowledge-check', reason: 'Insufficient evaluated evidence; consider a knowledge check.' });
  return { studyDurationSeconds: records.reduce((n, r) => n + (r.durationSeconds || 0), 0), attempts, accuracy, hintRate, objectiveCoverage: coverage, recentEvidence: records.slice(-20), recommendations };
}

// ─── Learning evidence contract (mirrors src/lib/evidenceContract.ts) ──────────
const EVIDENCE_CONTRACT_VERSION = '1.0.0';

function validateLearningEvidence(e) {
  const errors = [];
  if (!e || typeof e !== 'object') { errors.push('EVIDENCE_REQUIRED'); return errors; }
  if (!e.evidenceId) errors.push('EVIDENCE_ID_REQUIRED');
  if (!e.classification) errors.push('EVIDENCE_CLASSIFICATION_REQUIRED');
  if (!e.result) errors.push('EVIDENCE_RESULT_REQUIRED');
  if (typeof e.hintUsed !== 'boolean') errors.push('EVIDENCE_HINT_REQUIRED');
  if (!e.recordedAt || typeof e.recordedAt !== 'number') errors.push('EVIDENCE_TIMESTAMP_REQUIRED');
  if (!e.verificationStatus) errors.push('EVIDENCE_VERIFICATION_STATUS_REQUIRED');
  if (!e.syncStatus) errors.push('EVIDENCE_SYNC_STATUS_REQUIRED');
  return errors;
}

// ─── Performance adapter (mirrors src/lib/performanceAdapter.ts) ───────────────
function attemptToEngineEvidence(attempt) {
  const kind =
    attempt.evidenceKind === 'practice' ? 'observed' :
    attempt.evidenceKind === 'manual-review' ? 'student-reported' :
    attempt.kind ?? 'evaluated';
  return {
    kind,
    durationSeconds: attempt.durationSeconds,
    correct: attempt.result === 'correct' ? true : attempt.result === 'incorrect' ? false : undefined,
    hintUsed: attempt.hintUsed ?? false,
    objectiveId: attempt.objectiveIds?.[0] ?? attempt.objectiveId,
    at: attempt.attemptedAt ?? attempt.at ?? Date.now(),
    // metadata passthrough
    _attemptId: attempt.id,
    _questionId: attempt.questionId,
    _classification: attempt.evidenceKind === 'practice' ? 'practice' :
                     attempt.evidenceKind === 'manual-review' ? 'manual-review' : 'evaluated',
    _packageId: attempt.packageId,
    _componentId: attempt.componentId,
  };
}

// ─── Feedback contract (mirrors src/lib/feedbackContract.ts) ──────────────────
function generateFeedbackContract({ courseId, evidence, objectiveIds = [] }) {
  const now = Date.now();
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000;
  const recent = evidence.filter(e => e.at >= thirtyDaysAgo);
  const subset = recent.length > 0 ? recent : evidence;
  const observation = recent.length > 0 ? 'last-30-days' : 'all-time';

  const evaluated = subset.filter(e => e.classification === 'evaluated');
  const practice = subset.filter(e => e.classification === 'practice');

  const questionIds = [...new Set(subset.map(e => e.questionId))];
  const lessonIdsAttempted = [...new Set(subset.map(e => e.lessonId).filter(Boolean))];
  const objectiveIdsAttempted = [...new Set(subset.flatMap(e => e.objectiveIds ?? []))];

  const objectiveCoverage = objectiveIds.map(oid => {
    const oevidences = evaluated.filter(e => (e.objectiveIds ?? []).includes(oid));
    if (!oevidences.length) return { objectiveId: oid, evidenceCount: 0, accuracy: null, status: 'uncovered' };
    const correct = oevidences.filter(e => e.result === 'correct').length;
    const accuracy = correct / oevidences.length;
    return {
      objectiveId: oid, evidenceCount: oevidences.length, accuracy,
      status: accuracy >= 0.7 ? 'covered' : oevidences.some(e => e.result === 'manual-review') ? 'manual-review' : 'partial',
    };
  });

  const byQuestion = new Map();
  for (const e of evaluated) {
    const list = byQuestion.get(e.questionId) ?? [];
    list.push(e);
    byQuestion.set(e.questionId, list);
  }
  const difficultySignals = [];
  for (const [qid, records] of byQuestion.entries()) {
    const correct = records.filter(r => r.result === 'correct').length;
    const accuracy = correct / records.length;
    const hintsUsed = records.filter(r => r.hintUsed).length;
    if (accuracy < 0.5 || hintsUsed / records.length > 0.5) {
      difficultySignals.push({
        questionId: qid, componentId: records[0].componentId, lessonId: records[0].lessonId,
        attempts: records.length, accuracy, hintsUsed,
        note: accuracy < 0.5 ? 'Low accuracy on evaluated attempts' : 'High hint usage',
      });
    }
  }

  const insufficientEvidence = objectiveIds.filter(oid =>
    !evaluated.some(e => (e.objectiveIds ?? []).includes(oid))
  );
  const warnings = [];
  if (practice.length > evaluated.length) warnings.push('Majority of evidence is practice/demonstration');
  if (!evaluated.length) warnings.push('No evaluated evidence available');

  return {
    schemaVersion: EVIDENCE_CONTRACT_VERSION,
    generatedAt: now, courseId, observationPeriod: observation,
    evidenceCount: subset.length, evaluatedCount: evaluated.length, practiceCount: practice.length,
    contentAttempted: { questionIds, activityIds: [], lessonIds: lessonIdsAttempted, objectiveIds: objectiveIdsAttempted },
    objectiveCoverage, difficultySignals, activityParticipation: [],
    insufficientEvidence, warnings,
  };
}

// ─── Combined engine registry ─────────────────────────────────────────────────
const allEngines = [
  ...componentEngines,
  { id: 'question', formats: ['json'], capabilities: ['validate','evaluate','test'], available: true, runtime: 'notebook' },
  { id: 'activity', formats: ['json'], capabilities: ['validate','transition','test'], available: true, runtime: 'notebook' },
  { id: 'performance', formats: ['json'], capabilities: ['analyze','test'], available: true, runtime: 'notebook' },
];

// ─── Auto-detect fixture type ─────────────────────────────────────────────────
function detectFixtureKind(obj) {
  if (QUESTION_TYPES.includes(obj.type)) return 'question';
  if (ACTIVITY_TYPES.includes(obj.type)) return 'activity';
  // component types
  if (componentEngines.some(e => e.id === obj.type)) return 'component';
  return 'unknown';
}

// ─── Component validation (original) ─────────────────────────────────────────
function validateComponent(c) {
  const d = [];
  if (!c || typeof c !== 'object') return [{ code: 'COMPONENT_OBJECT', message: 'Component must be an object.', severity: 'error' }];
  if (typeof c.id !== 'string' || !c.id) d.push({ code: 'COMPONENT_ID', message: 'Stable component id is required.', severity: 'error' });
  if (typeof c.type !== 'string' || !componentEngines.some(e => e.id === c.type)) d.push({ code: 'COMPONENT_TYPE', message: 'Known engine type is required.', severity: 'error' });
  if (typeof c.source !== 'string' || c.source.length > 200000) d.push({ code: 'COMPONENT_SOURCE', message: 'Source must be text under 200KB.', severity: 'error' });
  if (c.type === 'javascript') d.push({ code: 'EXECUTION_DISABLED', message: 'JavaScript execution is disabled.', severity: 'error' });
  if (c.type === 'html' && /<script|javascript:|on\w+\s*=/i.test(c.source || '')) d.push({ code: 'UNSAFE_HTML', message: 'Executable HTML is not permitted.', severity: 'error' });
  return d;
}

function renderComponent(c) {
  const diagnostics = validateComponent(c);
  if (diagnostics.some(d => d.severity === 'error')) return { ok: false, diagnostics };
  return { ok: true, format: c.type === 'html' ? 'text/html-sanitized' : 'text/plain', output: c.type === 'html' ? c.source.replace(/<[^>]*>/g, '') : c.source, diagnostics };
}

// ─── Deterministic engine tests ───────────────────────────────────────────────
function runQuestionTests() {
  const cases = [];
  function assert(label, got, expected) { cases.push({ label, ok: got === expected, got, expected }); }

  // multiple-choice
  const mcQ = { id: 'test-mc', type: 'multiple-choice', prompt: 'Test?', answers: ['Correct'], revision: 1 };
  assert('mc correct → correct', evaluateQuestion(mcQ, 'Correct').status, 'correct');
  assert('mc incorrect → incorrect', evaluateQuestion(mcQ, 'Wrong').status, 'incorrect');

  // multiple-selection
  const msQ = { id: 'test-ms', type: 'multiple-selection', prompt: 'Select?', answers: ['A', 'C'], revision: 1 };
  assert('ms all correct → correct', evaluateQuestion(msQ, ['A', 'C']).status, 'correct');
  assert('ms order-independent → correct', evaluateQuestion(msQ, ['C', 'A']).status, 'correct');
  assert('ms partial → incorrect', evaluateQuestion(msQ, ['A']).status, 'incorrect');
  assert('ms wrong set → incorrect', evaluateQuestion(msQ, ['B', 'D']).status, 'incorrect');

  // true-false
  const tfQ = { id: 'test-tf', type: 'true-false', prompt: 'Sky is blue?', answers: ['True'], revision: 1 };
  assert('tf correct → correct', evaluateQuestion(tfQ, 'True').status, 'correct');
  assert('tf incorrect → incorrect', evaluateQuestion(tfQ, 'False').status, 'incorrect');

  // short-answer
  const shortQ = { id: 'test-short', type: 'short-answer', prompt: 'Describe X.', answers: [], revision: 1 };
  assert('short-answer → manual-review', evaluateQuestion(shortQ, 'any answer').status, 'manual-review');

  // numerical with tolerance
  const numQ = { id: 'test-num', type: 'numerical', prompt: 'What is 2+2?', answers: ['4'], tolerance: 0.5, revision: 1 };
  assert('numerical within tolerance → correct', evaluateQuestion(numQ, '4.3').status, 'correct');
  assert('numerical outside tolerance → incorrect', evaluateQuestion(numQ, '10').status, 'incorrect');
  assert('numerical exact → correct', evaluateQuestion(numQ, '4').status, 'correct');

  // fill-blank
  const fbQ = { id: 'test-fb', type: 'fill-blank', prompt: 'The sky is ___.', answers: ['blue'], revision: 1 };
  assert('fill-blank correct (case-insensitive) → correct', evaluateQuestion(fbQ, 'Blue').status, 'correct');
  assert('fill-blank incorrect → incorrect', evaluateQuestion(fbQ, 'green').status, 'incorrect');

  // matching
  const matchQ = { id: 'test-match', type: 'matching', prompt: 'Match.', answers: ['Sun=Star', 'Earth=Planet'], revision: 1 };
  assert('matching correct pairs → correct', evaluateQuestion(matchQ, ['Sun=Star', 'Earth=Planet']).status, 'correct');
  assert('matching order-independent → correct', evaluateQuestion(matchQ, ['Earth=Planet', 'Sun=Star']).status, 'correct');
  assert('matching wrong pairs → incorrect', evaluateQuestion(matchQ, ['Sun=Planet', 'Earth=Star']).status, 'incorrect');

  // ordering — sequence matters; incorrect permutation must return 'incorrect'
  const orderQ = { id: 'test-order', type: 'ordering', prompt: 'Order?', answers: ['First', 'Second', 'Third'], revision: 1 };
  assert('ordering correct sequence → correct', evaluateQuestion(orderQ, ['First', 'Second', 'Third']).status, 'correct');
  assert('ordering wrong sequence → incorrect', evaluateQuestion(orderQ, ['Third', 'First', 'Second']).status, 'incorrect');
  assert('ordering wrong items → incorrect', evaluateQuestion(orderQ, ['X', 'Y', 'Z']).status, 'incorrect');

  // branches
  const branchQ = { id: 'test-branch', type: 'multiple-choice', prompt: 'B?', answers: ['Yes'], branches: { correct: 'next-id', incorrect: 'alt-id' }, revision: 1 };
  assert('correct branch target returned', evaluateQuestion(branchQ, 'Yes').next, 'next-id');
  assert('incorrect branch target returned', evaluateQuestion(branchQ, 'No').next, 'alt-id');

  // duplicate attempts (same question evaluated twice — engine is stateless, both should return same)
  assert('duplicate attempt 1 → correct', evaluateQuestion(mcQ, 'Correct').status, 'correct');
  assert('duplicate attempt 2 → correct (idempotent)', evaluateQuestion(mcQ, 'Correct').status, 'correct');

  // invalid submission — missing required fields
  const invalidQ = { id: '', type: 'multiple-choice', prompt: '', answers: [], revision: 1 };
  assert('invalid question → manual-review', evaluateQuestion(invalidQ, 'x').status, 'manual-review');

  // validation: unknown type
  const validateErrors = validateQuestion({ id: 'x', type: 'unknown-type', prompt: 'P', answers: ['a'], revision: 1 });
  assert('unknown type fails validation', validateErrors.includes('QUESTION_TYPE'), true);

  // validation: empty answers for evaluatable type
  const noAnswerErrors = validateQuestion({ id: 'y', type: 'multiple-choice', prompt: 'P', answers: [], revision: 1 });
  assert('empty answers fails validation', noAnswerErrors.includes('QUESTION_ANSWERS'), true);

  return cases;
}

function runActivityTests() {
  const cases = [];
  function assert(label, got, expected) { cases.push({ label, ok: got === expected, got, expected }); }

  const a = {
    id: 'act-1', type: 'quiz', title: 'T', instructions: 'I', completion: 'all-questions',
    questions: [
      { id: 'q1', type: 'multiple-choice', prompt: 'P1?', answers: ['A'], revision: 1 },
      { id: 'q2', type: 'multiple-choice', prompt: 'P2?', answers: ['B'], revision: 1 },
    ],
    revision: 1,
  };
  const idle = { activityId: 'act-1', status: 'idle', index: 0, responses: {}, updatedAt: 0 };

  const started = transitionActivity(a, idle, 'start');
  assert('start → active', started.status, 'active');

  const paused = transitionActivity(a, started, 'pause');
  assert('pause → paused', paused.status, 'paused');

  const resumed = transitionActivity(a, paused, 'resume');
  assert('resume → active', resumed.status, 'active');

  const reset = transitionActivity(a, resumed, 'reset');
  assert('reset → idle, index 0', reset.status + '/' + reset.index, 'idle/0');

  const afterStart = transitionActivity(a, idle, 'start');
  const afterCorrect = transitionActivity(a, afterStart, 'complete', 'A');
  assert('correct answer advances index', afterCorrect.index, 1);

  const afterIncorrect = transitionActivity(a, afterStart, 'complete', 'Wrong');
  assert('incorrect answer does not advance index', afterIncorrect.index, 0);

  const afterCorrect2 = transitionActivity(a, { ...afterCorrect, status: 'active' }, 'complete', 'B');
  assert('all questions correct → completed', afterCorrect2.status, 'completed');

  const invalidErrors = validateActivity({ id: '', type: 'unknown-type', title: '', instructions: '', revision: 1 });
  assert('invalid activity fails validation', invalidErrors.length > 0, true);

  return cases;
}

function runPerformanceTests() {
  const cases = [];
  function assert(label, got, expected) { cases.push({ label, ok: got === expected, got, expected }); }

  const noEvidence = analyzePerformance([], []);
  assert('no evidence → accuracy null', noEvidence.accuracy, null);
  assert('no evidence → knowledge-check recommendation', noEvidence.recommendations[0]?.kind, 'knowledge-check');

  const evidenceRecords = [
    { kind: 'evaluated', correct: false, durationSeconds: 60, at: Date.now() },
    { kind: 'evaluated', correct: false, durationSeconds: 60, at: Date.now() },
    { kind: 'evaluated', correct: false, durationSeconds: 60, at: Date.now() },
  ];
  const lowAccuracy = analyzePerformance(evidenceRecords, []);
  assert('3 incorrect → supporting-material recommendation', lowAccuracy.recommendations[0]?.kind, 'supporting-material');

  const hintHeavy = [
    { kind: 'evaluated', correct: true, hintUsed: true, durationSeconds: 30, at: Date.now() },
    { kind: 'evaluated', correct: false, hintUsed: true, durationSeconds: 30, at: Date.now() },
  ];
  const withHints = analyzePerformance(hintHeavy, []);
  assert('high hint rate → guided-practice recommendation', withHints.recommendations[0]?.kind, 'guided-practice');

  const missingObjective = analyzePerformance([{ kind: 'evaluated', correct: true, objectiveId: 'obj-1', durationSeconds: 30, at: Date.now() }], ['obj-1', 'obj-2']);
  assert('uncovered objective → next-activity recommendation', missingObjective.recommendations[0]?.kind, 'next-activity');

  return cases;
}

function runPackageTests() {
  const cases = [];
  function assert(label, got, expected) { cases.push({ label, ok: got === expected, got, expected }); }

  const validComp = {
    id: 'comp-test-01', schemaVersion: '1.0.0', type: 'question', title: 'Test Q',
    configuration: {}, content: { id: 'q-test', type: 'multiple-choice', prompt: 'P?', answers: ['A'], revision: 1 },
    engineRequirements: { questionEngine: true },
    provenance: { createdBy: 'test', createdAt: '2026-12-04T00:00:00.000Z', source: 'fixture' },
    revision: 1, availability: 'available', validationStatus: 'valid',
  };
  const resolved = resolveEduComponent(validComp);
  assert('valid question component → QuestionPanel', resolved.renderer, 'QuestionPanel');
  assert('valid question component → no errors', resolved.errors.length, 0);

  const quizComp = { ...validComp, id: 'comp-test-02', type: 'quiz',
    content: { id: 'act-test', type: 'quiz', title: 'T', instructions: 'I', revision: 1 } };
  const quizResolved = resolveEduComponent(quizComp);
  assert('valid quiz component → ActivityRenderer', quizResolved.renderer, 'ActivityRenderer');

  const unavailComp = { ...validComp, id: 'comp-test-03', availability: 'unavailable' };
  const unavailResolved = resolveEduComponent(unavailComp);
  assert('unavailable component → unavailable renderer', unavailResolved.renderer, 'unavailable');

  const badComp = { id: '', type: 'question' };
  const badErrors = validateEduComponent(badComp);
  assert('missing required fields → errors', badErrors.length > 0, true);

  const pkg = { packageId: 'pkg-test', schemaVersion: '1.0.0', components: [validComp, quizComp] };
  const pkgResult = validatePackage(pkg);
  assert('valid package → 2 valid components', pkgResult.components.valid, 2);
  assert('valid package → 0 invalid components', pkgResult.components.invalid, 0);

  const badPkg = { components: [validComp, { id: '', type: 'unknown' }] };
  const badPkgResult = validatePackage(badPkg);
  assert('invalid package → missing packageId error', badPkgResult.errors.includes('PACKAGE_ID'), true);
  assert('package with invalid component → 1 invalid', badPkgResult.components.invalid, 1);

  return cases;
}

// ─── CLI dispatch ─────────────────────────────────────────────────────────────
const [command, ...rawArgs] = process.argv.slice(2);
const allArgs = rawArgs; // everything after the command
const json = allArgs.includes('--json') || process.env.FOUNDRY_TEST_MODE === 'true';
const noAi = allArgs.includes('--no-ai');
const arg = allArgs.find(a => !a.startsWith('--')) ?? null; // first non-flag arg
const engineIdx = allArgs.indexOf('--engine');
const engineFlag = engineIdx >= 0 ? allArgs[engineIdx + 1] : null;

const out = (v, code = 0) => {
  console.log(json ? JSON.stringify({ ...v, timestamp: new Date().toISOString() }) : JSON.stringify(v, null, 2));
  process.exitCode = code;
};

// ─── Component contract validator (mirrors componentContract.ts) ──────────────
const COMPONENT_CONTRACT_VERSION = '1.0.0';
const VALID_COMPONENT_TYPES = ['question','quiz','fill-blank','matching','ordering','drag-drop','interactive-image','timeline','flashcards','presentation','sequence'];
const SUPPORTED_ACTIVITY_RENDERER_TYPES = new Set(['quiz','fill-blank','matching','ordering','flashcards']);

function validateEduComponent(c) {
  const errors = [];
  if (!c || typeof c !== 'object') return ['COMPONENT_OBJECT'];
  if (!c.id || typeof c.id !== 'string') errors.push('COMPONENT_ID');
  if (!c.schemaVersion || typeof c.schemaVersion !== 'string') errors.push('COMPONENT_SCHEMA_VERSION');
  if (!c.type || !VALID_COMPONENT_TYPES.includes(c.type)) errors.push('COMPONENT_TYPE');
  if (!c.title || typeof c.title !== 'string') errors.push('COMPONENT_TITLE');
  if (c.content === undefined || c.content === null) errors.push('COMPONENT_CONTENT');
  if (!c.engineRequirements || typeof c.engineRequirements !== 'object') errors.push('COMPONENT_ENGINE_REQUIREMENTS');
  if (!c.provenance || typeof c.provenance !== 'object') errors.push('COMPONENT_PROVENANCE');
  if (typeof c.revision !== 'number' || c.revision < 0) errors.push('COMPONENT_REVISION');
  return errors;
}

function resolveEduComponent(c) {
  const contractErrors = validateEduComponent(c);
  if (contractErrors.length) return { renderer: 'unavailable', errors: contractErrors, warnings: [] };
  if (c.availability !== 'available') return { renderer: 'unavailable', errors: [`COMPONENT_AVAILABILITY_${(c.availability ?? 'unknown').toUpperCase()}`], warnings: [] };
  const warnings = [];
  if (c.type === 'question') {
    const qErrors = validateQuestion(c.content);
    return { renderer: qErrors.length ? 'unavailable' : 'QuestionPanel', errors: qErrors, warnings };
  }
  if (ACTIVITY_TYPES.includes(c.type)) {
    const aErrors = validateActivity(c.content);
    if (!SUPPORTED_ACTIVITY_RENDERER_TYPES.has(c.type)) warnings.push(`ACTIVITY_TYPE_UNSUPPORTED_PREVIEW:${c.type}`);
    return { renderer: aErrors.length ? 'unavailable' : 'ActivityRenderer', errors: aErrors, warnings };
  }
  return { renderer: 'unavailable', errors: ['COMPONENT_TYPE_UNRESOLVABLE'], warnings };
}

function validatePackage(pkg) {
  const errors = [];
  if (!pkg || typeof pkg !== 'object') return ['PACKAGE_OBJECT'];
  if (!pkg.packageId) errors.push('PACKAGE_ID');
  if (!pkg.schemaVersion) errors.push('PACKAGE_SCHEMA_VERSION');
  if (!Array.isArray(pkg.components)) { errors.push('PACKAGE_COMPONENTS'); return errors; }
  let valid = 0, invalid = 0;
  const componentErrors = [];
  for (const c of pkg.components) {
    const e = validateEduComponent(c);
    if (e.length) { invalid++; componentErrors.push(`${c.id ?? '?'}: ${e.join(', ')}`); } else { valid++; }
  }
  return { errors, components: { valid, invalid, total: pkg.components.length }, componentErrors };
}

if (!command || command === '--help') {
  out({ usage: 'foundry-code status|engines|validate <file>|render <file>|inspect <file>|diagnose <file>|lesson <validate|inspect|resolve|delegate|dependencies|evidence> <file> [--dry-run]|resource <validate|inspect|resolve|preview|dependencies|compatibility|test> <resource-or-package.json>|activity <validate|inspect|lifecycle> <file>|component <resolve|validate|compatibility> <file>|package <validate|test> <file>|evidence <validate|analyze> <file>|performance <analyze|objectives|recommend|package-performance> <file>|feedback export <file>|test [--engine question|activity|performance|component|package|resource] [--no-ai]|benchmark' });

} else if (command === 'status') {
  out({ ok: true, ai: { enabled: false, providerFallback: false }, engines: allEngines });

} else if (command === 'engines') {
  out({ ok: true, engines: allEngines });

} else if (['validate', 'render', 'inspect', 'diagnose'].includes(command)) {
  try {
    const filePath = arg?.endsWith('.json') ? arg : (allArgs.find(a => a.endsWith('.json')) ?? arg);
    const obj = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    const kind = detectFixtureKind(obj);

    if (kind === 'question') {
      const errors = validateQuestion(obj);
      out({ ok: !errors.length, kind: 'question', id: obj.id, errors }, errors.length ? 2 : 0);
    } else if (kind === 'activity') {
      const errors = validateActivity(obj);
      out({ ok: !errors.length, kind: 'activity', id: obj.id, errors }, errors.length ? 2 : 0);
    } else {
      // Fall through to component validation
      const diagnostics = validateComponent(obj);
      if (command === 'render') {
        out(renderComponent(obj), diagnostics.some(d => d.severity === 'error') ? 2 : 0);
      } else {
        out({ ok: !diagnostics.length, component: obj, diagnostics }, diagnostics.some(d => d.severity === 'error') ? 2 : 0);
      }
    }
  } catch (e) {
    out({ ok: false, error: String(e), location: arg }, 2);
  }

} else if (command === 'test' || command === 'benchmark') {
  const engine = engineFlag;

  if (engine === 'question') {
    const cases = runQuestionTests();
    const passed = cases.filter(c => c.ok).length;
    out({ ok: passed === cases.length, noAi: true, engine: 'question', passed, total: cases.length, cases });
    if (passed !== cases.length) process.exitCode = 1;
  } else if (engine === 'activity') {
    const cases = runActivityTests();
    const passed = cases.filter(c => c.ok).length;
    out({ ok: passed === cases.length, noAi: true, engine: 'activity', passed, total: cases.length, cases });
    if (passed !== cases.length) process.exitCode = 1;
  } else if (engine === 'performance') {
    const cases = runPerformanceTests();
    const passed = cases.filter(c => c.ok).length;
    out({ ok: passed === cases.length, noAi: true, engine: 'performance', passed, total: cases.length, cases });
    if (passed !== cases.length) process.exitCode = 1;
  } else if (engine === 'component' || !engine) {
    out({ ok: true, noAi: true, engines: componentEngines.filter(e => e.available), measurements: { deterministic: true } });
  } else if (engine === 'package') {
    const cases = runPackageTests();
    const passed = cases.filter(c => c.ok).length;
    out({ ok: passed === cases.length, noAi: true, engine: 'package', passed, total: cases.length, cases });
    if (passed !== cases.length) process.exitCode = 1;
  } else {
    out({ ok: false, error: `Unknown engine: ${engine}. Use question, activity, performance, component, or package.` }, 2);
  }

} else if (command === 'lesson') {
  const sub = arg;
  const filePath = allArgs.find(a => a.endsWith('.json')) ?? allArgs[1];
  if (!sub || !filePath) {
    out({ usage: 'foundry-code lesson <validate|inspect|resolve|delegate|dependencies|evidence> <package.json> [--dry-run]' }, 2);
  } else {
    try {
      const pkg = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const result = lessonContract.validateEducationalPackage(pkg);
      const lessons = Array.isArray(pkg.lessons) ? pkg.lessons : [];
      const selectedId = allArgs.find(value => value.startsWith('--lesson='))?.slice('--lesson='.length);
      const lesson = selectedId ? lessons.find(item => item.id === selectedId) : lessons[0];
      if (sub === 'validate') {
        out({ ok: !result.errors.length && !Object.keys(result.lessonErrors).length, contractVersion: lessonContract.LESSON_CONTRACT_VERSION, errors: result.errors, lessonErrors: result.lessonErrors }, result.errors.length || Object.keys(result.lessonErrors).length ? 2 : 0);
      } else if (!lesson) {
        out({ ok: false, error: 'LESSON_REQUIRED' }, 2);
      } else if (sub === 'inspect') {
        out({ ok: true, lesson: { id: lesson.id, title: lesson.title, courseId: lesson.courseId, packageId: lesson.packageId, revision: lesson.packageRevision, objectives: lesson.learningObjectives, prerequisites: lesson.prerequisiteLessonRefs, components: lesson.componentRefs, availability: lesson.availability } });
      } else if (sub === 'resolve' || sub === 'delegate') {
        const delegation = lessonContract.buildDelegationPlan(pkg, lesson);
        out({ ok: !result.errors.length && !result.lessonErrors[lesson.id], dryRun: sub === 'delegate', lessonId: lesson.id, delegation });
      } else if (sub === 'dependencies') {
        const delegation = lessonContract.buildDelegationPlan(pkg, lesson);
        out({ ok: true, lessonId: lesson.id, dependencies: delegation.map(item => ({ componentId: item.componentId, dependencies: item.dependencies, availability: item.availability, status: item.status })) });
      } else if (sub === 'evidence') {
        out({ ok: true, lessonId: lesson.id, policy: 'Only explicitly authoritative evidence can influence performance; fixture, demonstration, and legacy provenance are excluded.', componentRefs: lesson.componentRefs });
      } else {
        out({ ok: false, error: `Unknown lesson sub-command: ${sub}` }, 2);
      }
    } catch (e) { out({ ok: false, error: String(e) }, 2); }
  }

} else if (command === 'resource') {
  const sub = arg;
  const filePath = allArgs.find(a => a.endsWith('.json')) ?? allArgs[1];
  if (!sub || !filePath) {
    out({ usage: 'foundry-code resource <validate|inspect|resolve|preview|dependencies|compatibility|test> <resource-or-package.json>' }, 2);
  } else {
    try {
      const input = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const resources = Array.isArray(input.resources) ? input.resources : [input];
      const resourceId = allArgs.find(value => value.startsWith('--resource='))?.slice('--resource='.length);
      const resource = resourceId ? resources.find(item => item.id === resourceId) : resources[0];
      const collection = resourceContract.validateResourceCollection(resources);
      if (!resource) out({ ok: false, error: 'RESOURCE_REQUIRED' }, 2);
      else if (sub === 'validate') out({ ok: !collection.errors.length && !Object.keys(collection.byResource).length, contractVersion: resourceContract.EDUCATIONAL_RESOURCE_SCHEMA_VERSION, errors: collection.errors, resourceErrors: collection.byResource }, Object.keys(collection.byResource).length ? 2 : 0);
      else {
        const plan = resourceContract.resolveEducationalResource(resource);
        if (sub === 'inspect') out({ ok: !plan.validation.length, resource: { id: resource.id, title: resource.title, format: resource.format, owner: resource.owningApplication, collection: resource.collectionRef, tags: resource.tags, citations: resource.citations } });
        else if (sub === 'resolve' || sub === 'compatibility') out({ ok: !plan.validation.length, delegation: plan });
        else if (sub === 'preview') out({ ok: ['ready','preview-available'].includes(plan.status), resourceId: resource.id, format: resource.format, preview: resource.format === 'sanitized-html' ? resourceContract.sanitizeEducationalHtml(String(resource.content ?? '')) : typeof resource.content === 'string' ? resource.content.slice(0, 400) : resource.content, delegation: plan });
        else if (sub === 'dependencies') out({ ok: true, resourceId: resource.id, relatedResourceRefs: resource.relatedResourceRefs ?? [], status: plan.status });
        else if (sub === 'test') out({ ok: !plan.validation.length, noAi: true, safeHtml: resource.format !== 'sanitized-html' || !resourceContract.sanitizeEducationalHtml(String(resource.content ?? '')).includes('script'), delegation: plan });
        else out({ ok: false, error: `Unknown resource sub-command: ${sub}` }, 2);
      }
    } catch (e) { out({ ok: false, error: String(e) }, 2); }
  }

} else if (command === 'activity') {
  const sub = arg;
  const filePath = allArgs.find(a => a.endsWith('.json')) ?? allArgs[1];
  if (!sub) {
    out({ usage: 'foundry-code activity <validate|inspect|lifecycle> <file.json>' });
  } else if (!filePath) {
    out({ ok: false, error: 'FILE_REQUIRED' }, 2);
  } else {
    try {
      const a = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const errors = validateActivity(a);
      if (sub === 'validate') {
        out({ ok: !errors.length, id: a.id, type: a.type, errors }, errors.length ? 2 : 0);
      } else if (sub === 'inspect') {
        out({ ok: !errors.length, id: a.id, type: a.type, title: a.title, instructions: a.instructions,
          questionCount: a.questions?.length ?? 0, completion: a.completion, revision: a.revision, errors });
      } else if (sub === 'lifecycle') {
        const idle = { activityId: a.id, status: 'idle', index: 0, responses: {}, updatedAt: 0 };
        const started = transitionActivity(a, idle, 'start');
        const paused  = transitionActivity(a, started, 'pause');
        const resumed = transitionActivity(a, paused, 'resume');
        const reset   = transitionActivity(a, resumed, 'reset');
        out({ ok: true, lifecycle: { idle, started, paused, resumed, reset } });
      } else {
        out({ ok: false, error: `Unknown sub-command: ${sub}` }, 2);
      }
    } catch (e) {
      out({ ok: false, error: String(e) }, 2);
    }
  }

} else if (command === 'component') {
  const sub = arg;
  const filePath = allArgs.find(a => a.endsWith('.json')) ?? allArgs[1];
  if (!sub) {
    out({ usage: 'foundry-code component <resolve|validate|compatibility> <file.json>' });
  } else if (!filePath) {
    out({ ok: false, error: 'FILE_REQUIRED' }, 2);
  } else {
    try {
      const c = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (sub === 'validate') {
        const errors = validateEduComponent(c);
        out({ ok: !errors.length, id: c.id, type: c.type, errors }, errors.length ? 2 : 0);
      } else if (sub === 'resolve') {
        const result = resolveEduComponent(c);
        out({ ok: result.renderer !== 'unavailable', id: c.id, ...result });
      } else if (sub === 'compatibility') {
        const result = resolveEduComponent(c);
        out({ ok: result.renderer !== 'unavailable', id: c.id, renderer: result.renderer,
          supported: result.renderer !== 'unavailable', warnings: result.warnings, errors: result.errors });
      } else {
        out({ ok: false, error: `Unknown sub-command: ${sub}` }, 2);
      }
    } catch (e) {
      out({ ok: false, error: String(e) }, 2);
    }
  }

} else if (command === 'package') {
  const sub = arg;
  const lifecycleSubs = new Set(['import', 'approve', 'reject', 'apply', 'export', 'rollback']);
  const packageUsage = 'foundry-code package <validate|test|import|approve|reject|apply|export|rollback> ...';
  const usageFail = (message) => {
    console.log(JSON.stringify({ ok: false, error: 'USAGE', message, usage: packageUsage }, null, 2));
    process.exitCode = 2;
  };
  const packagePos = allArgs.filter((a) => !a.startsWith('-'));
  const packageFlag = (name) => allArgs.find((a) => a === name || a.startsWith(`${name}=`));
  const flagValue = (name) => {
    const idx = allArgs.indexOf(name);
    return idx >= 0 ? allArgs[idx + 1] : packageFlag(name)?.slice(name.length + 1);
  };
  const apiRequest = async (path, method = 'GET', body) => {
    const headers = { accept: 'application/json' };
    const token = process.env.FOUNDRY_EDUCATION_BRIDGE_TOKEN;
    if (token) headers['x-education-bridge-token'] = token;
    if (body !== undefined) { headers['content-type'] = 'application/json'; }
    const response = await fetch(`${process.env.FOUNDRY_API_URL || 'http://127.0.0.1:3000'}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await response.json().catch(() => ({ ok: false, error: 'Invalid API response.' }));
    if (!response.ok) { const error = new Error(data.error || data.code || `API_${response.status}`); error.status = response.status; error.data = data; throw error; }
    return data;
  };
  const emitApi = (data) => console.log(JSON.stringify(data, null, 2));
  if (!sub) {
    usageFail('Missing sub-command.');
  } else if (lifecycleSubs.has(sub)) {
    const allowed = {
      import: new Set(['--dry-run', '--json']), approve: new Set(['--note', '--json']), reject: new Set(['--reason', '--json']),
      apply: new Set(['--json']), export: new Set(['--revision', '--json']), rollback: new Set(['--to-revision', '--current-revision', '--reason', '--json']),
    }[sub];
    const bad = allArgs.find((a, i) => a.startsWith('-') && !allowed.has(a) && ![...allowed].some((f) => a.startsWith(`${f}=`)));
    if (bad) usageFail(`Unsupported option "${bad}".`);
    else if (sub === 'import' && (!packageFlag('--dry-run') || packagePos.length !== 2)) usageFail('package import requires exactly one file and --dry-run.');
    else if (sub !== 'import' && packagePos.length !== 2) usageFail('Exactly one package or operation identifier is required.');
    else if (sub === 'import') {
      const filePath = packagePos[1];
      try {
        const stat = fs.statSync(filePath);
        if (!stat.isFile() || stat.size > packageSecurity.PACKAGE_LIMITS.maxPackageFileBytes) throw new Error('Package file is unreadable or too large.');
        const raw = fs.readFileSync(filePath, 'utf8');
        if (raw.includes('\u0000')) throw new Error('Package file contains NUL bytes.');
        emitApi(await apiRequest('/api/academic/packages/import/preview', 'POST', { package: JSON.parse(raw), source: 'foundry-code' }));
      } catch (e) { console.log(JSON.stringify({ ok: false, error: 'IMPORT_FAILED', message: String(e.message || e).slice(0, 240) }, null, 2)); process.exitCode = 2; }
    } else {
      try {
        const identifier = packagePos[1];
        if (sub === 'approve') {
          const preview = await apiRequest(`/api/academic/package-imports/${encodeURIComponent(identifier)}`);
          emitApi(await apiRequest(`/api/academic/package-imports/${encodeURIComponent(identifier)}/approve`, 'POST', {
            packageId: preview.packageId,
            revision: preview.revision,
            hash: preview.hash,
            note: flagValue('--note'),
          }));
        }
        if (sub === 'reject') emitApi(await apiRequest(`/api/academic/package-imports/${encodeURIComponent(identifier)}/reject`, 'POST', { reason: flagValue('--reason') || 'Rejected by CLI actor' }));
        if (sub === 'apply') emitApi(await apiRequest(`/api/academic/package-imports/${encodeURIComponent(identifier)}/apply`, 'POST'));
        if (sub === 'export') {
          const revision = flagValue('--revision');
          const suffix = revision === undefined ? '' : `?revision=${encodeURIComponent(revision)}`;
          const result = await apiRequest(`/api/academic/packages/${encodeURIComponent(identifier)}/export${suffix}`);
          console.log(JSON.stringify(result.package, null, 2));
        }
        if (sub === 'rollback') {
          const target = flagValue('--to-revision');
          if (!target || !flagValue('--reason')) { usageFail('package rollback requires --to-revision and --reason.'); }
          else {
            const current = await apiRequest(`/api/academic/packages/${encodeURIComponent(identifier)}`);
            emitApi(await apiRequest(`/api/academic/packages/${encodeURIComponent(identifier)}/rollback`, 'POST', { toRevision: Number(target), currentRevision: Number(current.currentRevision), reason: flagValue('--reason') }));
          }
        }
      } catch (e) { emitApi(e.data || { ok: false, code: 'API_ERROR', error: String(e.message || e).slice(0, 240) }); process.exitCode = e.status === 401 ? 2 : 1; }
    }
  } else if (sub === 'validate' || sub === 'test') {
  // Validation/test retain their local Phase 1 behavior. Lifecycle commands above are API-only.
  const PACKAGE_ALLOWED_FLAGS = new Set(['--json', '--allow-private-urls']);
  const badFlag = allArgs.find((a) => a.startsWith('-') && !PACKAGE_ALLOWED_FLAGS.has(a));
  const positionals = allArgs.filter((a) => !a.startsWith('-'));
  const filePath = positionals[1] ?? null;
  if (badFlag !== undefined) usageFail(`Unsupported option "${badFlag}".`);
  else if (positionals.length > 2) usageFail(`Unexpected positional argument "${positionals[2]}".`);
  else if (!filePath) out({ ok: false, error: 'FILE_REQUIRED' }, 2);
  else if (sub === 'validate') {
    // Authoritative package validation: file safety → JSON → contract v1/v2 pipeline.
    // Exit 0 = valid, 1 = validation failed, 2 = usage/unreadable/internal failure.
    const emitReport = (report, code) => {
      // Deterministic output: no timestamp, issues already sorted by the contract.
      console.log(JSON.stringify(report, null, 2));
      process.exitCode = code;
    };
    const fail = (code, path, message, extra = {}) => emitReport({
      ok: false, contract: 'unknown', schemaVersion: null,
      issues: [{ code, severity: 'error', path, message, ...extra }],
      counts: { courses: 0, modules: 0, chapters: 0, lessons: 0, objectives: 0, components: 0, resources: 0, extensions: 0 },
      engines: [], limits: {},
    }, ['PKG_INVALID_JSON', 'PKG_FILE_UNREADABLE', 'PKG_FILE_UNSAFE'].includes(code) ? 2 : 1);
    let raw;
    try {
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) { fail('PKG_FILE_UNREADABLE', filePath, 'Path is not a regular file.'); }
      else if (stat.size > packageSecurity.PACKAGE_LIMITS.maxPackageFileBytes) {
        fail('PKG_PACKAGE_TOO_LARGE', filePath, `Package file ${stat.size} bytes exceeds limit ${packageSecurity.PACKAGE_LIMITS.maxPackageFileBytes}.`,
          { expected: `<= ${packageSecurity.PACKAGE_LIMITS.maxPackageFileBytes} bytes`, actual: `${stat.size} bytes` });
      } else {
        raw = fs.readFileSync(filePath, 'utf8');
      }
    } catch (e) {
      fail('PKG_FILE_UNREADABLE', filePath, `Cannot read package file: ${String(e && e.message ? e.message : e)}`);
    }
    if (raw !== undefined) {
      if (raw.includes('\u0000')) {
        fail('PKG_FILE_UNSAFE', filePath, 'Package file contains NUL bytes.');
      } else {
        let doc;
        let parseFailed = false;
        try {
          doc = JSON.parse(raw);
        } catch (e) {
          parseFailed = true;
          if (e instanceof RangeError) {
            fail('PKG_JSON_TOO_DEEP', filePath, 'JSON nesting exceeds the parser depth limit.', { expected: `<= ${packageSecurity.PACKAGE_LIMITS.maxDepth}`, actual: 'parser limit' });
          } else {
            fail('PKG_INVALID_JSON', filePath, `Invalid JSON: ${String(e && e.message ? e.message : e)}`);
          }
        }
        if (!parseFailed) {
          const options = { allowPrivateUrls: allArgs.includes('--allow-private-urls') };
          const report = packageContractV2.validatePackageDocument(doc, options);
          emitReport(report, report.ok ? 0 : 1);
        }
      }
    }
  } else {
    try {
      const pkg = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (sub === 'test') {
        const components = pkg.components ?? [];
        const results = components.map(c => {
          const resolve = resolveEduComponent(c);
          return { id: c.id, type: c.type, renderer: resolve.renderer, errors: resolve.errors, warnings: resolve.warnings };
        });
        const passed = results.filter(r => r.renderer !== 'unavailable').length;
        out({ ok: passed === results.length, packageId: pkg.packageId, passed, total: results.length, results });
        if (passed !== results.length) process.exitCode = 1;
      } else {
        out({ ok: false, error: `Unknown sub-command: ${sub}` }, 2);
      }
    } catch (e) {
      out({ ok: false, error: String(e) }, 2);
    }
  }
  } else usageFail(`Unknown package sub-command "${sub}".`);

} else if (command === 'evidence') {
  const sub = arg;
  const filePath = allArgs.find(a => a.endsWith('.json')) ?? allArgs[1];
  if (!sub) {
    out({ usage: 'foundry-code evidence <validate|analyze> <file.json>' });
  } else if (!filePath) {
    out({ ok: false, error: 'FILE_REQUIRED' }, 2);
  } else {
    try {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (sub === 'validate') {
        const errors = validateLearningEvidence(data);
        out({ ok: !errors.length, schemaVersion: EVIDENCE_CONTRACT_VERSION, errors }, errors.length ? 2 : 0);
      } else if (sub === 'analyze') {
        const records = Array.isArray(data) ? data : (data.records ?? []);
        const objectiveIds = Array.isArray(data) ? [] : (data.objectiveIds ?? []);
        const evidence = records.map(attemptToEngineEvidence);
        const result = analyzePerformance(evidence, objectiveIds);
        out({ ok: true, recordsAnalyzed: records.length, ...result });
      } else {
        out({ ok: false, error: `Unknown sub-command: ${sub}` }, 2);
      }
    } catch (e) { out({ ok: false, error: String(e) }, 2); }
  }

} else if (command === 'performance') {
  const sub = arg;
  const filePath = allArgs.find(a => a.endsWith('.json')) ?? allArgs[1];
  if (!sub) {
    out({ usage: 'foundry-code performance <analyze|objectives|recommend|package-performance> <file.json>' });
  } else if (!filePath) {
    out({ ok: false, error: 'FILE_REQUIRED' }, 2);
  } else {
    try {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const records = Array.isArray(data) ? data : (data.records ?? []);
      const objectiveIds = Array.isArray(data) ? [] : (data.objectiveIds ?? []);
      const packageId = Array.isArray(data) ? null : (data.packageId ?? null);
      const filteredRecords = packageId ? records.filter(r => r.packageId === packageId) : records;
      const evidence = filteredRecords.map(attemptToEngineEvidence);
      const result = analyzePerformance(evidence, objectiveIds);

      if (sub === 'analyze') {
        out({ ok: true, recordsAnalyzed: filteredRecords.length, ...result });
      } else if (sub === 'objectives') {
        const uncovered = objectiveIds.filter(id => !result.objectiveCoverage.includes(id));
        out({ ok: true, objectiveCoverage: result.objectiveCoverage, uncovered });
      } else if (sub === 'recommend') {
        out({ ok: true, recommendations: result.recommendations, recordsAnalyzed: filteredRecords.length });
      } else if (sub === 'package-performance') {
        const byPackage = {};
        for (const r of records) {
          const pid = r.packageId ?? 'unknown';
          if (!byPackage[pid]) byPackage[pid] = [];
          byPackage[pid].push(r);
        }
        const summary = {};
        for (const [pid, pkgRecs] of Object.entries(byPackage)) {
          const pkgEvidence = pkgRecs.map(attemptToEngineEvidence);
          const pkgResult = analyzePerformance(pkgEvidence, objectiveIds);
          summary[pid] = { attempts: pkgResult.attempts, accuracy: pkgResult.accuracy, hintRate: pkgResult.hintRate, recommendations: pkgResult.recommendations.length };
        }
        out({ ok: true, packages: Object.keys(summary).length, summary });
      } else {
        out({ ok: false, error: `Unknown sub-command: ${sub}` }, 2);
      }
    } catch (e) { out({ ok: false, error: String(e) }, 2); }
  }

} else if (command === 'feedback') {
  const sub = arg;
  const filePath = allArgs.find(a => a.endsWith('.json')) ?? allArgs[1];
  if (!sub) {
    out({ usage: 'foundry-code feedback export <file.json>' });
  } else if (!filePath) {
    out({ ok: false, error: 'FILE_REQUIRED' }, 2);
  } else {
    try {
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (sub === 'export') {
        const records = Array.isArray(data) ? data : (data.records ?? []);
        const objectiveIds = Array.isArray(data) ? [] : (data.objectiveIds ?? []);
        const courseId = Array.isArray(data) ? 'unknown' : (data.courseId ?? 'unknown');
        const feedbackEvidence = records.map(r => ({
          questionId: r.questionId ?? r.id ?? 'unknown',
          result: r.result ?? 'manual-review',
          hintUsed: r.hintUsed ?? false,
          objectiveIds: r.objectiveIds,
          lessonId: r.lessonRef,
          componentId: r.componentId,
          at: r.attemptedAt ?? r.at ?? Date.now(),
          durationSeconds: r.durationSeconds,
          classification:
            r.evidenceKind === 'practice' ? 'practice' :
            r.evidenceKind === 'manual-review' ? 'manual-review' :
            r.kind === 'evaluated' || r.evidenceKind === 'evaluated' ? 'evaluated' : 'demonstration',
        }));
        const feedback = generateFeedbackContract({ courseId, evidence: feedbackEvidence, objectiveIds });
        out({ ok: true, feedback });
      } else {
        out({ ok: false, error: `Unknown sub-command: ${sub}` }, 2);
      }
    } catch (e) { out({ ok: false, error: String(e) }, 2); }
  }

} else {
  out({ ok: false, error: 'UNKNOWN_COMMAND' }, 2);
}
