// The card a map opens over a shape or a pin that stands for a thing with details (a dungeon's floor, a
// town's photo, person, fishing spot or shop): what it is, its facts, its chips and its rows (a floor's
// enemies), with a button to its page at its top right. It is worked out where the page is built, so
// the map needs none of the game data.
import { useEffect, useRef } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";

export type MapDetail = {
  title: string;
  /** Its page, from the game's home. */
  href: string;
  /** What it is, above its name ("Chapter 1 · Boss"). */
  kinds: string[];
  facts: { label: string; value: string }[];
  chips: string[];
  /** A list under it (a floor's enemies), with its heading. */
  list?: { title: string; rows: { name: string; href?: string; aside?: string }[] };
};

export function DetailCard({
  detail,
  at,
  onClose,
}: {
  detail: MapDetail;
  /** Where on the map it was opened, in pixels from the map's top left, and the map's width. */
  at: { x: number; y: number; width: number };
  onClose: () => void;
}) {
  const t = useTranslations();
  const card = useRef<HTMLDivElement>(null);
  // Escape or a press outside closes it.
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const press = (e: PointerEvent) => {
      if (!card.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press, true);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", press, true);
    };
  }, [onClose]);
  useEffect(() => card.current?.focus(), [detail]);
  const w = Math.min(288, at.width - 16);
  const left = Math.max(8, Math.min(at.x - w / 2, at.width - w - 8));
  return (
    <div
      ref={card}
      role="dialog"
      aria-label={detail.title}
      tabIndex={-1}
      style={{ left, top: at.y + 16, width: w }}
      className="bg-card absolute z-20 flex flex-col gap-2 rounded-lg border-2 p-3 text-sm shadow-[4px_4px_0_rgb(0_0_0/0.3)] outline-none"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
            {detail.kinds.join(" · ")}
          </p>
          <p className="font-heading leading-tight font-extrabold">{detail.title}</p>
        </div>
        <a
          href={withBase(detail.href)}
          aria-label={t("map.openPage")}
          title={t("map.openPage")}
          className="text-muted-foreground hover:bg-muted hover:text-foreground flex size-7 shrink-0 items-center justify-center rounded-md"
        >
          <ArrowUpRight className="size-4" aria-hidden />
        </a>
        <button
          type="button"
          aria-label={t("editor.close")}
          title={t("editor.close")}
          onClick={onClose}
          className="text-muted-foreground hover:bg-muted hover:text-foreground flex size-7 shrink-0 items-center justify-center rounded-md"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      {detail.facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
          {detail.facts.map((f) => (
            <div key={f.label} className="flex flex-col">
              <dt className="text-muted-foreground text-[11px] font-semibold">{f.label}</dt>
              <dd className="font-semibold">{f.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {detail.chips.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {detail.chips.map((c) => (
            <li key={c} className="bg-muted rounded-md px-1.5 py-0.5 text-xs font-semibold">
              {c}
            </li>
          ))}
        </ul>
      )}
      {detail.list && detail.list.rows.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="text-muted-foreground text-[11px] font-semibold">{detail.list.title}</p>
          <ul className="flex max-h-40 flex-col gap-0.5 overflow-y-auto">
            {detail.list.rows.map((r) => (
              <li key={r.name} className="flex justify-between gap-2">
                {r.href ? (
                  <a href={withBase(r.href)} className="text-primary truncate hover:underline">
                    {r.name}
                  </a>
                ) : (
                  <span>{r.name}</span>
                )}
                {r.aside && <span className="text-muted-foreground shrink-0">{r.aside}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
