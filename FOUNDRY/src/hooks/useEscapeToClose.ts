import { useEffect, useRef } from "react";

/**
 * Esc closes the top-most open modal / drawer — and only that one, so stacked overlays
 * (e.g. Settings → Save & Recovery) unwind one layer per key press. Overlays register on open and
 * unregister on close, newest last.
 */
const stack: symbol[] = [];

export function useEscapeToClose(isOpen: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const token = Symbol("overlay");
    stack.push(token);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (stack[stack.length - 1] !== token) return;
      e.preventDefault();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const i = stack.indexOf(token);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [isOpen]);
}
