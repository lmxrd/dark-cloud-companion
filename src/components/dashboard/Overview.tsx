import { cn } from "cn";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Gate } from "@/components/Gate";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import { chapters, chapterLabel } from "@/lib/gamedata/checklist/data";
import {
  CATEGORY_ORDER,
  chapterCategoryProgress,
  firstIncompleteChapter,
} from "@/lib/guide/view/dashboard";
import type { Guide } from "@/lib/guide/types";
import { PlansLoad } from "./PlansLoad";
import { chapterPath } from "./route";
import { useActiveGuides } from "./useActiveGuides";

/**
 * Every chapter at a glance, beside the dashboard's one chapter: what is left of each kind of
 * collectable in each, and what the weapon plans that are on cost against the story.
 */
function OverviewInner() {
  const t = useTranslations();
  const { profile, checks, guides } = useActiveGuides();
  const currentId = profile.dashboard.currentChapter ?? firstIncompleteChapter(guides, checks);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-extrabold tracking-tight">
          {t("seo.title.overview")}
        </h1>
        <a className="text-muted-foreground w-fit text-sm underline" href={withBase("/")}>
          ← {t("overview.back")}
        </a>
      </div>
      {guides.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("dash.noActive")}</p>
      ) : (
        <CollectableMatrix guides={guides} checks={checks} currentId={currentId} />
      )}
      <PlansLoad guides={guides} />
    </div>
  );
}

export function Overview() {
  const t = useTranslations();
  return (
    <ErrorBoundary label={t("error.dashboard")}>
      <Gate on={["state"]}>
        <OverviewInner />
      </Gate>
    </ErrorBoundary>
  );
}

type Cell = { done: number; total: number };

/** How far a cell is: an empty, half or full dot. */
function Dot({ cell }: { cell: Cell | undefined }) {
  if (!cell) return <span className="text-muted-foreground/50">–</span>;
  const state = cell.done === 0 ? "empty" : cell.done === cell.total ? "full" : "half";
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-3.5 rounded-full border-2",
        state === "full" && "bg-primary border-border",
        state === "half" &&
          "border-border bg-[linear-gradient(to_top,var(--primary)_50%,transparent_50%)]",
        state === "empty" && "border-border/40",
      )}
    />
  );
}

/** Chapters in rows, collectable categories in columns: what was skipped where. */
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
  const rows = chapters.map((c) => ({
    chapter: c,
    cells: new Map(chapterCategoryProgress(guides, c.id, checks).map((x) => [x.category, x])),
  }));
  const columns = CATEGORY_ORDER.filter((cat) => rows.some((r) => r.cells.has(cat)));
  if (columns.length === 0) return null;

  return (
    <section aria-labelledby="overview-matrix" className="flex flex-col gap-2">
      <h2 id="overview-matrix" className="font-heading text-base font-extrabold tracking-tight">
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
              {columns.map((cat) => (
                <th key={cat} scope="col" className="px-1 py-1.5 font-semibold">
                  <abbr title={t(`dash.cat.${cat}` as const)} className="no-underline">
                    {t(`dash.catAbbr.${cat}` as const)}
                  </abbr>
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
                    aria-label={`${t("dash.openChapter")}: ${chapterLabel(c)}`}
                    className="flex min-h-8 w-full items-center rounded px-1 text-left hover:underline"
                  >
                    {c.phase === "main" ? c.number : t("chapter.postgameShort")}
                  </a>
                </th>
                {columns.map((cat) => {
                  const cell = cells.get(cat);
                  return (
                    <td
                      key={cat}
                      className="px-1 py-0.5"
                      title={
                        cell
                          ? `${t(`dash.cat.${cat}` as const)}: ${cell.done} / ${cell.total}`
                          : undefined
                      }
                    >
                      <Dot cell={cell} />
                      {cell && (
                        <span className="sr-only">
                          {cell.done} / {cell.total}
                        </span>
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
