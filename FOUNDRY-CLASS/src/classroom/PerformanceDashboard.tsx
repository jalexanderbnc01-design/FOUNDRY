// Engine-backed performance dashboard for FOUNDRY-CLASS.
// Reads evidence from attemptStore via performanceAdapter, runs the shared
// performanceEngine, and presents metrics with explicit evidence source
// labeling. All metrics show "Unavailable" when evidence is absent.
// No AI inference. No automatic academic records.

import { useState } from 'react';
import { AlertTriangle, Award, BookOpen, Check, Clock3, TrendingUp, X, Zap } from 'lucide-react';
import { useClassroom } from './ClassroomContext';
import { CourseCard, EmptyState } from './ClassroomShared';
import { getPerformanceForCourse, summarizeEvidence } from '@shared-engines/performanceAdapter';
import { cn } from '@/lib/utils';

const DISMISSED_KEY = 'foundry-dismissed-recommendations-v1';

function loadDismissed(): string[] {
  try { return JSON.parse(localStorage.getItem(DISMISSED_KEY) ?? '[]'); } catch { return []; }
}
function saveDismissed(ids: string[]): void {
  try { localStorage.setItem(DISMISSED_KEY, JSON.stringify(ids)); } catch {}
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function formatDate(ms: number): string {
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(ms));
}

const REC_LABELS: Record<string, string> = {
  'supporting-material': 'Supporting material',
  'guided-practice': 'Guided practice',
  'next-activity': 'Next activity',
  'knowledge-check': 'Knowledge check',
};

export function PerformanceDashboard() {
  const { activeCourse } = useClassroom();
  const [dismissed, setDismissed] = useState<string[]>(() => loadDismissed());

  const { performance, evidence } = getPerformanceForCourse(activeCourse.id);
  const summary = summarizeEvidence(evidence);
  const hasEvidence = summary.total > 0;
  const hasEvaluated = summary.evaluated > 0;

  function dismiss(id: string) {
    const next = [...dismissed, id];
    setDismissed(next);
    saveDismissed(next);
  }

  const visibleRecommendations = performance.recommendations.filter(r => !dismissed.includes(r.id));

  return (
    <div className="space-y-5">

      {/* Evidence source / observation period banner */}
      <div className="flex items-start gap-3 rounded-xl border border-border bg-card/60 px-4 py-3 text-xs text-muted-foreground">
        {hasEvidence ? (
          <>
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
            <span>
              Evidence source: <strong className="text-foreground">question-panel</strong>
              {' · '}Observation: <strong className="text-foreground">{summary.observation}</strong>
              {' · '}{summary.total} record{summary.total !== 1 ? 's' : ''}{' '}
              ({summary.evaluated} evaluated, {summary.practice} practice
              {summary.manualReview > 0 ? `, ${summary.manualReview} pending review` : ''})
              {summary.oldestAt && summary.newestAt
                ? ` · ${formatDate(summary.oldestAt)} – ${formatDate(summary.newestAt)}`
                : ''}
            </span>
          </>
        ) : (
          <>
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <span>
              No evidence on record for this course. Complete activities or questions to generate performance data.
              All data is stored locally in your browser.
            </span>
          </>
        )}
      </div>

      {/* Key metrics */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Accuracy"
          value={hasEvaluated && performance.accuracy !== null
            ? `${Math.round(performance.accuracy * 100)}%`
            : 'Unavailable'}
          icon={<Award className="h-4 w-4" />}
          unavailable={!hasEvaluated || performance.accuracy === null}
          sub={hasEvaluated ? `${performance.attempts} evaluated attempt${performance.attempts !== 1 ? 's' : ''}` : undefined}
        />
        <MetricCard
          label="Hint usage"
          value={hasEvaluated && performance.hintRate !== null
            ? `${Math.round(performance.hintRate * 100)}%`
            : 'Unavailable'}
          icon={<Zap className="h-4 w-4" />}
          unavailable={!hasEvaluated || performance.hintRate === null}
          sub={hasEvaluated ? 'of evaluated attempts' : undefined}
        />
        <MetricCard
          label="Study time"
          value={hasEvidence ? formatDuration(performance.studyDurationSeconds) : 'Unavailable'}
          icon={<Clock3 className="h-4 w-4" />}
          unavailable={!hasEvidence}
          sub={hasEvidence && summary.oldestAt ? `since ${formatDate(summary.oldestAt)}` : undefined}
        />
        <MetricCard
          label="Objectives with evidence"
          value={hasEvidence ? `${performance.objectiveCoverage.length}` : 'Unavailable'}
          icon={<BookOpen className="h-4 w-4" />}
          unavailable={!hasEvidence}
          sub={hasEvidence
            ? `${performance.objectiveCoverage.length} objective${performance.objectiveCoverage.length !== 1 ? 's' : ''} covered`
            : undefined}
        />
      </div>

      {/* Recommendations */}
      {visibleRecommendations.length > 0 && (
        <CourseCard>
          <p className="mb-3 text-xs font-semibold text-muted-foreground">
            Recommendations · performance engine
          </p>
          <div className="space-y-2">
            {visibleRecommendations.map(rec => (
              <RecommendationRow
                key={rec.id}
                rec={rec}
                onDismiss={() => dismiss(rec.id)}
              />
            ))}
          </div>
        </CourseCard>
      )}

      {/* Objective coverage */}
      {performance.objectiveCoverage.length > 0 && (
        <CourseCard>
          <p className="mb-3 text-xs font-semibold text-muted-foreground">Objective coverage</p>
          <div className="flex flex-wrap gap-2">
            {performance.objectiveCoverage.map(oid => (
              <span
                key={oid}
                className="flex items-center gap-1.5 rounded-lg border border-success/30 bg-success/10 px-2.5 py-1 text-[11px] font-medium text-success"
              >
                <Check className="h-3 w-3" /> {oid}
              </span>
            ))}
          </div>
        </CourseCard>
      )}

      {/* Empty state */}
      {!hasEvidence && (
        <EmptyState
          title="No performance data yet"
          description="Answer questions in a lesson or activity to build your performance record. All data is stored locally in your browser."
        />
      )}

    </div>
  );
}

function MetricCard({
  label, value, icon, unavailable, sub,
}: {
  label: string; value: string; icon: React.ReactNode; unavailable?: boolean; sub?: string;
}) {
  return (
    <CourseCard className="flex items-center gap-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-course-soft text-course">
        {icon}
      </span>
      <div className="min-w-0">
        <p className={cn('truncate text-xl font-bold tracking-tight', unavailable ? 'text-muted-foreground' : 'text-foreground')}>
          {value}
        </p>
        <p className="text-[11px] text-muted-foreground">{label}</p>
        {sub && <p className="text-[10px] text-muted-foreground/70">{sub}</p>}
      </div>
    </CourseCard>
  );
}

function RecommendationRow({
  rec, onDismiss,
}: {
  rec: { id: string; kind: string; reason: string; objectiveId?: string };
  onDismiss: () => void;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border/60 bg-card/50 px-3 py-2.5">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-course-soft text-course">
        <TrendingUp className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
            {REC_LABELS[rec.kind] ?? rec.kind}
          </span>
          {rec.objectiveId && (
            <span className="text-[10px] text-muted-foreground">· {rec.objectiveId}</span>
          )}
        </div>
        <p className="mt-1 text-xs text-foreground">{rec.reason}</p>
      </div>
      <button
        onClick={onDismiss}
        className="shrink-0 rounded-lg p-1 text-muted-foreground hover:bg-accent"
        title="Dismiss recommendation"
        aria-label="Dismiss recommendation"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
