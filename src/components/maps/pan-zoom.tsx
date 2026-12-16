// Moving and zooming a map drawn as an SVG: the part of it shown is its view box, dragged with one
// finger or the mouse, zoomed with two fingers, a trackpad's pinch or Ctrl and the wheel, or the
// buttons at its bottom right. The map may be moved a little past its edges, so that what lies under
// the cards over it can be seen; a drag never counts as a click on what it started on.
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { useTranslations } from "@/i18n";

export type ViewBox = { x: number; y: number; w: number; h: number };

/** How far in the map zooms, and how far past its edges it may be moved, as a share of its size. */
const MAX_ZOOM = 6;
const MARGIN = 0.2;
/** How far a pointer moves before it drags rather than clicks, in screen pixels. */
const DRAG = 5;
const STEP = 1.5;

export type PanZoom = {
  view: ViewBox;
  /** How far in it is zoomed: 1 for the whole map. */
  zoom: number;
  ref: RefObject<SVGSVGElement | null>;
  /** For the SVG: the pointer and click handlers and its style. */
  handlers: {
    onPointerDown: (e: PointerEvent<SVGSVGElement>) => void;
    onPointerMove: (e: PointerEvent<SVGSVGElement>) => void;
    onPointerUp: (e: PointerEvent<SVGSVGElement>) => void;
    onPointerCancel: (e: PointerEvent<SVGSVGElement>) => void;
    onClickCapture: (e: React.MouseEvent) => void;
  };
  zoomBy: (factor: number) => void;
  reset: () => void;
};

/** `enabled`: whether the map may be moved at all (not before it is in the browser). */
export function usePanZoom(width: number, height: number, enabled = true): PanZoom {
  const full: ViewBox = { x: 0, y: 0, w: width, h: height };
  const [view, setView] = useState(full);
  const ref = useRef<SVGSVGElement | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const start = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);

  const clamp = (v: ViewBox): ViewBox => {
    const w = Math.min(width, Math.max(width / MAX_ZOOM, v.w));
    const h = (w * height) / width;
    const [mx, my] = [width * MARGIN, height * MARGIN];
    return {
      w,
      h,
      x: Math.min(width - w + mx, Math.max(-mx, v.x)),
      y: Math.min(height - h + my, Math.max(-my, v.y)),
    };
  };
  /** The map's point under a point of the screen. */
  const toMap = (cx: number, cy: number): [number, number] => {
    const r = ref.current!.getBoundingClientRect();
    const v = viewRef.current;
    return [v.x + ((cx - r.left) / r.width) * v.w, v.y + ((cy - r.top) / r.height) * v.h];
  };
  /** Zoomed by a factor, the map's point at (mx, my) staying where it is. */
  const zoomAround = (factor: number, mx: number, my: number) =>
    setView((v) => {
      const w = Math.min(width, Math.max(width / MAX_ZOOM, v.w / factor));
      const k = w / v.w;
      return clamp({ x: mx - (mx - v.x) * k, y: my - (my - v.y) * k, w, h: v.h * k });
    });
  const zoomBy = (factor: number) => {
    const v = viewRef.current;
    zoomAround(factor, v.x + v.w / 2, v.y + v.h / 2);
  };

  // The wheel zooms only with Ctrl (a trackpad's pinch), so that it still scrolls the page.
  useEffect(() => {
    const svg = ref.current;
    if (!svg || !enabled) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const [mx, my] = toMap(e.clientX, e.clientY);
      zoomAround(Math.exp(-e.deltaY * 0.01), mx, my);
    };
    svg.addEventListener("wheel", wheel, { passive: false });
    return () => svg.removeEventListener("wheel", wheel);
  });

  const distance = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a!.x - b!.x, a!.y - b!.y);
  };
  const handlers: PanZoom["handlers"] = {
    onPointerDown: (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.current.size === 1) {
        start.current = { x: e.clientX, y: e.clientY };
        dragged.current = false;
      }
    },
    onPointerMove: (e) => {
      const last = pointers.current.get(e.pointerId);
      if (!last) return;
      const r = ref.current!.getBoundingClientRect();
      if (pointers.current.size === 2) {
        const before = distance();
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const [a, b] = [...pointers.current.values()];
        const [mx, my] = toMap((a!.x + b!.x) / 2, (a!.y + b!.y) / 2);
        dragged.current = true;
        if (before > 0) zoomAround(distance() / before, mx, my);
        return;
      }
      const s = start.current;
      if (!dragged.current && s && Math.hypot(e.clientX - s.x, e.clientY - s.y) < DRAG) return;
      if (!dragged.current) {
        dragged.current = true;
        ref.current!.setPointerCapture(e.pointerId);
      }
      const [dx, dy] = [e.clientX - last.x, e.clientY - last.y];
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      setView((v) =>
        clamp({ ...v, x: v.x - (dx / r.width) * v.w, y: v.y - (dy / r.height) * v.h }),
      );
    },
    onPointerUp: (e) => {
      pointers.current.delete(e.pointerId);
    },
    onPointerCancel: (e) => {
      pointers.current.delete(e.pointerId);
    },
    onClickCapture: (e) => {
      if (!dragged.current) return;
      e.preventDefault();
      e.stopPropagation();
      dragged.current = false;
    },
  };
  return {
    view,
    zoom: width / view.w,
    ref,
    handlers,
    zoomBy,
    reset: () => setView(full),
  };
}

/** The zoom buttons, at the map's bottom right. */
export function ZoomButtons({ pan }: { pan: PanZoom }) {
  const t = useTranslations();
  const moved = pan.view.x !== 0 || pan.view.y !== 0 || pan.zoom !== 1;
  const button =
    "text-muted-foreground hover:bg-muted flex size-7 items-center justify-center rounded-md disabled:opacity-40";
  return (
    <nav
      aria-label={t("map.zoom")}
      className="bg-card absolute right-3 bottom-3 z-10 flex flex-col items-center gap-px rounded-lg border-2 p-0.5 shadow-[4px_4px_0_rgb(0_0_0/0.3)]"
    >
      <button
        type="button"
        aria-label={t("map.zoomIn")}
        title={t("map.zoomIn")}
        className={button}
        disabled={pan.zoom >= MAX_ZOOM}
        onClick={() => pan.zoomBy(STEP)}
      >
        <Plus className="size-3.5" aria-hidden />
      </button>
      <button
        type="button"
        aria-label={t("map.zoomOut")}
        title={t("map.zoomOut")}
        className={button}
        disabled={pan.zoom <= 1}
        onClick={() => pan.zoomBy(1 / STEP)}
      >
        <Minus className="size-3.5" aria-hidden />
      </button>
      <button
        type="button"
        aria-label={t("map.zoomReset")}
        title={t("map.zoomReset")}
        className={button}
        disabled={!moved}
        onClick={pan.reset}
      >
        <Maximize className="size-3.5" aria-hidden />
      </button>
    </nav>
  );
}
