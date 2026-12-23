import { useState, useEffect, useRef, useCallback } from 'react';
import type { CSSProperties } from 'react';
import { AppProvider, useApp } from '@/context/AppContext';
import { cn } from '@/lib/utils';
import { ClassroomProvider, useClassroom } from '@/classroom/ClassroomContext';
import { ClassroomSidebar } from '@/classroom/ClassroomSidebar';
import { ClassroomWorkspace } from '@/classroom/ClassroomWorkspace';
import { accentOptions } from '@/classroom/data';

function AppLayout() {
  const { state } = useApp();
  const { state: classroomState, activeCourse } = useClassroom();
  const { wallpaper: globalWallpaper, sidebarOpen } = state;
  const wallpaper = classroomState.section === 'course' ? activeCourse.wallpaper : globalWallpaper;
  const accent = accentOptions.find(option => option.id === activeCourse.accent)?.value || accentOptions[0].value;
  const [shown, setShown] = useState(wallpaper);
  const [incoming, setIncoming] = useState<string | null>(null);
  const [incomingVisible, setIncomingVisible] = useState(false);
  const rafRef = useRef<number | null>(null);
  const fallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finishFade = useCallback(() => {
    if (fallbackRef.current) clearTimeout(fallbackRef.current);
    fallbackRef.current = null;
    if (incoming) setShown(incoming);
    setIncoming(null);
    setIncomingVisible(false);
  }, [incoming]);

  useEffect(() => {
    if (wallpaper === shown || wallpaper === incoming) return;
    let cancelled = false;
    const img = new Image();
    img.src = wallpaper;
    // Fade in only once the picture is decoded, or the layer fades in empty and then pops.
    img.decode().catch(() => undefined).then(() => {
      if (cancelled) return;
      if (incoming) setShown(incoming);
      setIncoming(wallpaper);
      setIncomingVisible(false);
    });
    return () => {
      cancelled = true;
    };
  }, [wallpaper, shown, incoming]);

  useEffect(() => {
    if (!incoming) return;
    // Two frames so the layer is painted at opacity 0 before the transition starts.
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = requestAnimationFrame(() => setIncomingVisible(true));
    });
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [incoming]);

  useEffect(() => {
    if (!incomingVisible) return;
    // transitionend does not fire in a hidden tab, so the swap cannot depend on it alone.
    fallbackRef.current = setTimeout(finishFade, 700);
    return () => {
      if (fallbackRef.current) clearTimeout(fallbackRef.current);
    };
  }, [incomingVisible, finishFade]);

  return (
    <div
      className="relative h-screen w-screen overflow-hidden transition-colors duration-300"
      style={{ '--course-accent': accent } as CSSProperties}
    >
      <div className="absolute inset-0 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url(${shown})` }} />
      {incoming && (
        <div
          className="absolute inset-0 bg-cover bg-center bg-no-repeat transition-opacity duration-500"
          style={{ backgroundImage: `url(${incoming})`, opacity: incomingVisible ? 1 : 0 }}
          onTransitionEnd={finishFade}
        />
      )}

      <div className="relative z-10 flex h-full overflow-y-auto">
        <ClassroomSidebar />
        <main className={cn('min-w-0 flex-1 p-4 transition-[margin] duration-300 md:p-6 lg:px-8', sidebarOpen ? 'md:ml-[272px]' : 'md:ml-0')}>
          <div className="mx-auto w-full max-w-[1240px] pb-16">
            <ClassroomWorkspace />
          </div>
        </main>
      </div>
    </div>
  );
}

const Index = () => (
  <AppProvider>
    <ClassroomProvider>
      <AppLayout />
    </ClassroomProvider>
  </AppProvider>
);

export default Index;
