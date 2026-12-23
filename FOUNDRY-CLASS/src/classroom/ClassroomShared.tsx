import type { HTMLAttributes, ReactNode } from 'react';
import { ArrowRight, Inbox } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useClassroom } from './ClassroomContext';

export function CourseCard({ className, children, ...props }: HTMLAttributes<HTMLElement>) {
  const { activeCourse } = useClassroom();
  return (
    <section className={cn('rounded-[20px] border p-5 shadow-sm', activeCourse.theme === 'frosted' ? 'border-primary-foreground/30 bg-card/80 backdrop-blur-xl' : 'border-border bg-card', className)} {...props}>
      {children}
    </section>
  );
}

export function CardHeading({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        {eyebrow && <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.15em] text-course">{eyebrow}</p>}
        <h2 className="text-base font-bold tracking-[-0.02em] text-foreground">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function TextLink({ children, onClick, label }: { children: ReactNode; onClick?: () => void; label?: string }) {
  return <button onClick={onClick} aria-label={label} className="flex items-center gap-1 text-xs font-bold text-course transition-opacity hover:opacity-70">{children}<ArrowRight className="h-3.5 w-3.5" /></button>;
}

export function StatusBadge({ status }: { status: string }) {
  const style = status === 'complete' || status === 'submitted'
    ? 'bg-success-soft text-success'
    : status === 'in-progress' || status === 'available'
      ? 'bg-course-soft text-course'
      : 'bg-accent text-muted-foreground';
  return <span className={cn('inline-flex shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold capitalize', style)}>{status.replace('-', ' ')}</span>;
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn('h-1.5 overflow-hidden rounded-full bg-muted', className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label="Course progress">
      <div className="h-full rounded-full bg-course transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <CourseCard className="flex min-h-[240px] flex-col items-center justify-center text-center">
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-course-soft text-course"><Inbox className="h-5 w-5" /></span>
      <h2 className="text-lg font-bold text-foreground">{title}</h2>
      <p className="mt-1 max-w-sm text-sm leading-6 text-muted-foreground">{description}</p>
    </CourseCard>
  );
}
