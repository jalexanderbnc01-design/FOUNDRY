import { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, Palette, Settings2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useClassroom } from './ClassroomContext';
import { moduleCatalog } from './data';
import { ActivityBuilderPanel } from './ActivityBuilderPanel';
import { cn } from '@/lib/utils';
import type { Activity } from '@shared-engines/activityEngine';
import type { ModuleId, ModuleSize } from './types';

export function ComponentBay({ open, onOpenChange, onAppearance, onPreviewActivity }: { open: boolean; onOpenChange: (open: boolean) => void; onAppearance: () => void; onPreviewActivity?: (activity: Activity) => void }) {
  const { activeCourse, dispatch } = useClassroom();
  const [configuring, setConfiguring] = useState<ModuleId | null>(null);
  const enabledCount = activeCourse.modules.filter(module => module.enabled).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] max-w-3xl flex-col overflow-hidden rounded-[24px] bg-card/95 p-0">
        <DialogHeader className="border-b border-border px-6 pb-5 pt-6 pr-14">
          <DialogTitle className="text-2xl">Classroom Component Bay</DialogTitle>
          <DialogDescription>Choose, order, and configure the building blocks for {activeCourse.title}. {enabledCount} of {activeCourse.modules.length} components are visible.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
          <div className="space-y-2">
            {activeCourse.modules.map((module, index) => {
              const catalog = moduleCatalog.find(item => item.id === module.id);
              const isConfiguring = configuring === module.id;
              return (
                <div key={module.id} className={cn('rounded-2xl border p-3 transition-colors', module.enabled ? 'border-border bg-background/50' : 'border-border/60 bg-accent/30 opacity-70')}>
                  <div className="flex items-center gap-3">
                    <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{module.title}</p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{catalog?.description}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button onClick={() => dispatch({ type: 'MOVE_MODULE', courseId: activeCourse.id, moduleId: module.id, direction: -1 })} disabled={index === 0} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-25" aria-label={`Move ${module.title} up`}><ArrowUp className="h-4 w-4" /></button>
                      <button onClick={() => dispatch({ type: 'MOVE_MODULE', courseId: activeCourse.id, moduleId: module.id, direction: 1 })} disabled={index === activeCourse.modules.length - 1} className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-25" aria-label={`Move ${module.title} down`}><ArrowDown className="h-4 w-4" /></button>
                      <button onClick={() => setConfiguring(isConfiguring ? null : module.id)} className={cn('flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground', isConfiguring && 'bg-course-soft text-course')} aria-label={`Configure ${module.title}`} aria-expanded={isConfiguring}><Settings2 className="h-4 w-4" /></button>
                      <button
                        onClick={() => dispatch({ type: 'TOGGLE_MODULE', courseId: activeCourse.id, moduleId: module.id })}
                        className={cn('relative ml-1 h-6 w-11 rounded-full transition-colors', module.enabled ? 'bg-course' : 'bg-muted-foreground/30')}
                        role="switch"
                        aria-checked={module.enabled}
                        aria-label={`${module.enabled ? 'Disable' : 'Enable'} ${module.title}`}
                      >
                        <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-card shadow-sm transition-transform', module.enabled ? 'translate-x-[22px]' : 'translate-x-0.5')} />
                      </button>
                    </div>
                  </div>
                  {isConfiguring && (
                    <div className="ml-7 mt-3 border-t border-border pt-3">
                      <div className="grid gap-3 sm:grid-cols-[1fr_150px]">
                        <label className="text-xs font-medium text-muted-foreground">Display title
                          <input value={module.title} onChange={event => dispatch({ type: 'CONFIGURE_MODULE', courseId: activeCourse.id, moduleId: module.id, updates: { title: event.target.value } })} className="mt-1.5 h-10 w-full rounded-xl border border-border bg-card px-3 text-sm font-normal text-foreground outline-none focus:ring-2 focus:ring-course" />
                        </label>
                        <label className="text-xs font-medium text-muted-foreground">Section width
                          <Select value={module.size} onValueChange={value => dispatch({ type: 'CONFIGURE_MODULE', courseId: activeCourse.id, moduleId: module.id, updates: { size: value as ModuleSize } })}>
                            <SelectTrigger className="mt-1.5 h-10 rounded-xl bg-card"><SelectValue /></SelectTrigger>
                            <SelectContent><SelectItem value="half">Half width</SelectItem><SelectItem value="full">Full width</SelectItem></SelectContent>
                          </Select>
                        </label>
                      </div>
                      {module.id === 'interactive-activity' && (
                        <ActivityBuilderPanel
                          courseId={activeCourse.id}
                          onPreview={onPreviewActivity}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-accent/40 px-6 py-4">
          <p className="text-xs text-muted-foreground">Changes save automatically for this course.</p>
          <button onClick={onAppearance} className="flex h-10 items-center gap-2 rounded-xl bg-course px-4 text-xs font-bold text-primary-foreground hover:opacity-90"><Palette className="h-4 w-4" /> Course appearance</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
