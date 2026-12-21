import { TriangleAlertIcon } from "lucide-react";
import { cn } from "cn";
import { HelpPopover } from "@/components/ui/help-popover";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import { chapters, chapterLabel } from "@/lib/gamedata/checklist/data";
import {
  CATEGORY_ORDER,
  chapterCategoryProgress,
  lostMissables,
  openMissable,
} from "@/lib/guide/view/dashboard";
import type { Guide } from "@/lib/guide/types";
import { useProfile } from "@/lib/state/use-app-store";
import { chapterPath } from "@/components/tracking/route";

type Cell = { done: number; total: number };

/**
 * How far a cell is: a dot filled as a pie, what is done in the primary colour and the missables
 * lost (`lost`) after it in the accent colour; empty while nothing is either.
 */
function Dot({
  cell,
  missed,
  lost = 0,
}: {
  cell: Cell | undefined;
  missed?: boolean;
  lost?: number;
}) {
  if (!cell) return <span className="text-muted-foreground/50">–</span>;
  const done = (cell.done / cell.total) * 100;
  const gone = done + (Math.min(lost, cell.total - cell.done) / cell.total) * 100;
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-3.5 rounded-full border-2",
        gone > 0 ? "border-border" : "border-border/40",
        missed && "border-destructive ring-destructive/40 ring-2",
      )}
      style={
        gone > 0
          ? {
              background: `conic-gradient(var(--primary) 0 ${done}%, var(--accent) ${done}% ${gone}%, transparent ${gone}% 100%)`,
            }
          : undefined
      }
    />
  );
}

/**
 * Chapters in rows, collectable categories in columns: what was skipped where. A column's short
 * name opens its full name; a chapter opens it on the Tracking page, and a cell opens the chapter
 * there with only that category shown. A chapter before the one the player is in that still has
 * something missable open is marked, and so are the cells it is in.
 */
export function CollectableMatrix({
  guides,
  checks,
  currentId,
}: {
  guides: Guide[];
  checks: Record<string, true>;
  currentId: string;
}) {
  const t = useTranslations();
  const { view } = useProfile();
  const rows = chapters.map((c) => ({
    chapter: c,
    cells: new Map(chapterCategoryProgress(guides, c.id, checks).map((x) => [x.category, x])),
  }));
  const current = chapters.findIndex((c) => c.id === currentId);
  const before = new Set(chapters.slice(0, Math.max(current, 0)).map((c) => c.id));
  const missed = new Map<string, Set<string>>();
  // Up to the chapter the player is in: there a missable lost at the end is due.
  for (const item of openMissable(guides, checks, chapters[current]?.number ?? 99, {
    hideLate: view.hideLateMissables,
    lost: true,
  })) {
    if (!before.has(item.chapterId)) continue;
    const cats = missed.get(item.chapterId) ?? new Set<string>();
    cats.add(item.category);
    missed.set(item.chapterId, cats);
  }
  // What was missed for good: a share of its cell's dot.
  const lost = new Map<string, number>();
  for (const item of lostMissables(guides, checks, chapters[current]?.number ?? 0)) {
    const key = `${item.chapterId}:${item.category}`;
    lost.set(key, (lost.get(key) ?? 0) + 1);
  }
  const columns = CATEGORY_ORDER.filter((cat) => rows.some((r) => r.cells.has(cat)));
  if (columns.length === 0) return null;

  return (
    <section aria-labelledby="home-matrix" className="flex flex-col gap-2">
      <h2 id="home-matrix" className="font-heading text-base font-extrabold tracking-tight">
        {t("dash.matrixTitle")}
      </h2>
      <div className="bg-card overflow-x-auto rounded-lg border-2">
        <table className="w-full text-center text-xs tabular-nums">
          <thead>
            <tr className="border-b-2">
              <th scope="col" className="px-2 py-1.5 text-left font-semibold">
                <abbr title={t("dash.chapter")} className="no-underline">
                  {t("dash.chapterAbbr")}
                </abbr>
              </th>
              {columns.map((cat, i) => (
                <th key={cat} scope="col" className="px-1 py-1.5 font-semibold">
                  <HelpPopover
                    label={t(`dash.cat.${cat}` as const)}
                    trigger={t(`dash.catAbbr.${cat}` as const)}
                    align={i >= columns.length / 2 ? "end" : "start"}
                    boxClassName="w-max"
                  >
                    {t(`dash.cat.${cat}` as const)}
                  </HelpPopover>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ chapter: c, cells }) => (
              <tr
                key={c.id}
                className={cn("border-b last:border-b-0", c.id === currentId && "bg-secondary/15")}
              >
                <th scope="row" className="px-1 py-0.5 text-left font-semibold">
                  <a
                    href={withBase(chapterPath(c.id))}
                    title={chapterLabel(c)}
                    aria-label={`${t("dash.openChapter")}: ${chapterLabel(c)}${missed.has(c.id) ? ` (${t("dash.missedBefore")})` : ""}`}
                    className="flex min-h-8 w-full items-center gap-1 rounded px-1 text-left hover:underline"
                  >
                    {c.phase === "main" ? c.number : t("chapter.postgameShort")}
                    {missed.has(c.id) && (
                      <TriangleAlertIcon className="text-destructive size-3.5" aria-hidden />
                    )}
                  </a>
                </th>
                {columns.map((cat) => {
                  const cell = cells.get(cat);
                  const miss = missed.get(c.id)?.has(cat);
                  const gone = lost.get(`${c.id}:${cat}`) ?? 0;
                  const label = cell
                    ? `${chapterLabel(c)}, ${t(`dash.cat.${cat}` as const)}: ${cell.done} / ${cell.total}${gone ? `, ${t("dash.lostN", { n: gone })}` : ""}${miss ? ` (${t("dash.missedBefore")})` : ""}`
                    : undefined;
                  return (
                    <td key={cat} className="p-0">
                      {cell ? (
                        <a
                          href={withBase(`${chapterPath(c.id)}?cat=${cat}`)}
                          aria-label={label}
                          title={label}
                          className="hover:bg-muted/60 grid min-h-8 place-items-center rounded"
                        >
                          <Dot cell={cell} missed={miss} lost={gone} />
                        </a>
                      ) : (
                        <Dot cell={cell} />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
