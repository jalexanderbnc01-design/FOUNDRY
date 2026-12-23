import { useEffect, useState } from 'react';
import { Check, Grid2X2, List, Plus } from 'lucide-react';
import { generateId } from '@/context/AppContext';
import { wallpapers, wallpaperThumb } from '@/data/wallpapers';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useClassroom } from './ClassroomContext';
import { accentOptions } from './data';
import type { Course } from './types';

const icons = ['🌿', '🎨', '📊', '🧪', '📚', '🌍', '💡', '🧮'];

export function AddCourseDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { dispatch } = useClassroom();
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState(icons[4]);
  const [accent, setAccent] = useState(accentOptions[0].id);

  const submit = () => {
    if (!title.trim()) return;
    dispatch({ type: 'ADD_COURSE', id: generateId(), input: { title, code, description, icon, accent } });
    setTitle('');
    setCode('');
    setDescription('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg rounded-[24px] bg-card/95 p-6">
        <DialogHeader>
          <DialogTitle className="text-2xl">Create a new course</DialogTitle>
          <DialogDescription>Start with an identity. You can shape the curriculum and modules next.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <label className="block text-sm font-medium text-foreground">
            Course name
            <input autoFocus value={title} onChange={event => setTitle(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') submit(); }} placeholder="e.g. Environmental Science" className="mt-2 h-11 w-full rounded-xl border border-border bg-background/60 px-3 text-sm outline-none focus:ring-2 focus:ring-course" />
          </label>
          <label className="block text-sm font-medium text-foreground">
            Course code <span className="font-normal text-muted-foreground">(optional)</span>
            <input value={code} onChange={event => setCode(event.target.value)} placeholder="e.g. ENV 201" className="mt-2 h-11 w-full rounded-xl border border-border bg-background/60 px-3 text-sm outline-none focus:ring-2 focus:ring-course" />
          </label>
          <label className="block text-sm font-medium text-foreground">
            Short description <span className="font-normal text-muted-foreground">(optional)</span>
            <textarea value={description} onChange={event => setDescription(event.target.value)} placeholder="What will learners explore?" rows={2} className="mt-2 w-full resize-none rounded-xl border border-border bg-background/60 p-3 text-sm outline-none focus:ring-2 focus:ring-course" />
          </label>
          <div>
            <p className="mb-2 text-sm font-medium text-foreground">Course icon</p>
            <div className="flex flex-wrap gap-2">
              {icons.map(option => <button key={option} onClick={() => setIcon(option)} className={cn('flex h-10 w-10 items-center justify-center rounded-xl border text-lg', icon === option ? 'border-course bg-course-soft' : 'border-border hover:bg-accent')} aria-label={`Use ${option} icon`} aria-pressed={icon === option}>{option}</button>)}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-foreground">Accent color</p>
            <div className="flex gap-2">
              {accentOptions.map(option => <button key={option.id} onClick={() => setAccent(option.id)} className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-card" style={{ backgroundColor: `hsl(${option.value})` }} aria-label={option.name} aria-pressed={accent === option.id}>{accent === option.id && <Check className="h-4 w-4 text-primary-foreground" />}</button>)}
            </div>
          </div>
          <button onClick={submit} disabled={!title.trim()} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-course text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40">
            <Plus className="h-4 w-4" /> Create course
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function CourseCustomizationDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { activeCourse, dispatch } = useClassroom();
  const [icon, setIcon] = useState(activeCourse.icon);
  const [title, setTitle] = useState(activeCourse.title);

  useEffect(() => {
    if (open) {
      setIcon(activeCourse.icon);
      setTitle(activeCourse.title);
    }
  }, [open, activeCourse.icon, activeCourse.title]);

  const update = (updates: Partial<Course>) => {
    dispatch({ type: 'UPDATE_COURSE', courseId: activeCourse.id, updates });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-2xl overflow-y-auto rounded-[24px] bg-card/95 p-6">
        <DialogHeader>
          <DialogTitle className="text-2xl">Make this course yours</DialogTitle>
          <DialogDescription>Appearance and layout changes apply only to {activeCourse.title}.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 pt-2 md:grid-cols-2">
          <div className="space-y-5">
            <label className="block text-sm font-medium text-foreground">
              Course name
              <input value={title} onChange={event => setTitle(event.target.value)} onBlur={() => update({ title: title.trim() || activeCourse.title })} className="mt-2 h-11 w-full rounded-xl border border-border bg-background/60 px-3 text-sm outline-none focus:ring-2 focus:ring-course" />
            </label>
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">Icon</p>
              <div className="flex flex-wrap gap-2">
                {icons.map(option => <button key={option} onClick={() => { setIcon(option); update({ icon: option }); }} className={cn('flex h-10 w-10 items-center justify-center rounded-xl border text-lg', icon === option ? 'border-course bg-course-soft' : 'border-border hover:bg-accent')} aria-label={`Use ${option} icon`} aria-pressed={icon === option}>{option}</button>)}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">Accent color</p>
              <div className="flex gap-3">
                {accentOptions.map(option => <button key={option.id} onClick={() => update({ accent: option.id })} className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-card" style={{ backgroundColor: `hsl(${option.value})` }} aria-label={option.name} aria-pressed={activeCourse.accent === option.id}>{activeCourse.accent === option.id && <Check className="h-4 w-4 text-primary-foreground" />}</button>)}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">Surface theme</p>
              <div className="grid grid-cols-2 gap-2">
                {(['frosted', 'solid'] as const).map(theme => <button key={theme} onClick={() => update({ theme })} className={cn('rounded-xl border px-3 py-3 text-left text-sm font-medium capitalize', activeCourse.theme === theme ? 'border-course bg-course-soft text-course' : 'border-border hover:bg-accent')} aria-pressed={activeCourse.theme === theme}>{theme}</button>)}
              </div>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-foreground">Module layout</p>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => update({ layout: 'grid' })} className={cn('flex items-center gap-2 rounded-xl border px-3 py-3 text-sm font-medium', activeCourse.layout === 'grid' ? 'border-course bg-course-soft text-course' : 'border-border hover:bg-accent')} aria-pressed={activeCourse.layout === 'grid'}><Grid2X2 className="h-4 w-4" /> Grid</button>
                <button onClick={() => update({ layout: 'list' })} className={cn('flex items-center gap-2 rounded-xl border px-3 py-3 text-sm font-medium', activeCourse.layout === 'list' ? 'border-course bg-course-soft text-course' : 'border-border hover:bg-accent')} aria-pressed={activeCourse.layout === 'list'}><List className="h-4 w-4" /> Stacked</button>
              </div>
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-foreground">Course background</p>
            <div className="grid max-h-[390px] grid-cols-3 gap-2 overflow-y-auto pr-1">
              {wallpapers.map(wallpaper => <button key={wallpaper} onClick={() => update({ wallpaper })} className={cn('relative aspect-[4/3] overflow-hidden rounded-xl border-2 transition-transform hover:scale-[1.03]', activeCourse.wallpaper === wallpaper ? 'border-course' : 'border-transparent')} aria-label="Choose course background" aria-pressed={activeCourse.wallpaper === wallpaper}><img src={wallpaperThumb(wallpaper)} alt="" className="h-full w-full object-cover" />{activeCourse.wallpaper === wallpaper && <span className="absolute inset-0 flex items-center justify-center bg-foreground/20"><Check className="h-5 w-5 text-primary-foreground" /></span>}</button>)}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
