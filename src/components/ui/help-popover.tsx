import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleHelpIcon } from "lucide-react";

/**
 * A small "?" that explains something: opens while the mouse is over it, and on tap (phones) or
 * keyboard; closes on leaving, a second tap, Escape or a tap elsewhere.
 */
export function HelpPopover({
  label,
  children,
  align = "start",
  trigger,
  boxClassName = "w-72",
}: {
  /** Accessible name of the button ("About abilities"). */
  label: string;
  children: ReactNode;
  /** Which edge of the "?" the box lines up with: "end" for one near the right edge. */
  align?: "start" | "end";
  /** What to press in place of the "?" (a table header's short name). */
  trigger?: ReactNode;
  /** The box's width. */
  boxClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  /** How the last press came in: a mouse already opened it by hovering, so its click keeps it open. */
  const pointer = useRef<string>("");
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <span
      ref={root}
      className="relative inline-flex"
      onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onPointerDown={(e) => (pointer.current = e.pointerType)}
        onClick={() => {
          if (pointer.current === "mouse") setOpen(true);
          else setOpen((o) => !o);
          pointer.current = "";
        }}
        className={
          trigger
            ? "rounded-sm decoration-dotted underline-offset-2 hover:underline"
            : "text-muted-foreground hover:text-foreground rounded-full"
        }
      >
        {trigger ?? <CircleHelpIcon className="size-4" />}
      </button>
      {open && (
        // The padding bridges the gap to the box, so the mouse can reach a link in it.
        <span className={`absolute top-full z-50 pt-2 ${align === "end" ? "right-0" : "left-0"}`}>
          <span
            role="tooltip"
            className={`bg-popover text-popover-foreground shadow-sticker block ${boxClassName} max-w-[calc(100vw-2rem)] rounded-md border-2 p-3 text-left text-xs font-normal tracking-normal normal-case`}
          >
            {children}
          </span>
        </span>
      )}
    </span>
  );
}
