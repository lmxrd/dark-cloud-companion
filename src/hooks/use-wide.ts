import { useEffect, useState, type RefObject } from "react";

/**
 * Whether an element is at least `px` wide, as it changes: for layouts that depend on the room a
 * page has (the sidebar open or not), not on the window. True until it is measured, as on the
 * server.
 */
export function useWide(ref: RefObject<HTMLElement | null>, px: number) {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= px));
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, px]);
  return wide;
}
