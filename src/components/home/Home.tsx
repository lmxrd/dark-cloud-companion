import { useEffect, useState, type ReactNode } from "react";
import {
  CheckIcon,
  ChevronRightIcon,
  DatabaseIcon,
  DownloadIcon,
  LayersIcon,
  ListChecksIcon,
  ShoppingCartIcon,
  SparklesIcon,
  SwordsIcon,
  WandSparklesIcon,
} from "lucide-react";
import { cn } from "cn";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { Gate } from "@/components/Gate";
import { ProgressBar } from "@/components/ui/progress-bar";
import { Button } from "@/components/ui/button";
import { CollectableMatrix } from "./CollectableMatrix";
import { chapterPath } from "@/components/tracking/route";
import { useActiveGuides } from "@/components/tracking/useActiveGuides";
import { useTranslations } from "@/i18n";
import { guidePath, withBase } from "@/lib/app/base";
import { isInstalled } from "@/lib/app/pwa/install";
import { chapterById, chapterLabel } from "@/lib/gamedata/checklist/data";
import { chapterProgressOfGuides, firstIncompleteChapter } from "@/lib/guide/view/dashboard";
import { guideProgress, isStepDone } from "@/lib/guide/view/progress";
import { COMBINE_PATH } from "@/lib/guide/edit/paths";
import { isStoryPlan } from "@/lib/plans/combine/load";
import { setHideSetup } from "@/lib/state/store";

const pct = (p: { done: number; total: number }) => (p.total ? (p.done / p.total) * 100 : 0);

/** A heading of the page's sections. */
const Heading = ({ id, children }: { id: string; children: ReactNode }) => (
  <h2 id={id} className="font-heading text-base font-extrabold tracking-tight">
    {children}
  </h2>
);

/**
 * The home page: where the playthrough is and the way back into it on the Tracking page, how to
 * set one up, the guides that are on, every chapter at a glance and the tools a player uses most.
 */
function HomeInner() {
  const t = useTranslations();
  const { profile, checks, guides } = useActiveGuides();
  const currentId = profile.dashboard.currentChapter ?? firstIncompleteChapter(guides, checks);
  const chapter = chapterById.get(currentId)!;
  const progress = chapterProgressOfGuides(guides, currentId, checks) ?? { done: 0, total: 0 };
  const main = guides[0];
  const next = main?.steps.find((s) => !isStepDone(main, s, checks));
  const tracking = withBase(chapterPath(currentId));

  const [installed, setInstalled] = useState(false);
  useEffect(() => setInstalled(isInstalled()), []);
  const setup = [
    {
      key: "weapons",
      done: profile.guides.some(isStoryPlan),
      href: "/guides#guides-builds",
      icon: SwordsIcon,
    },
    {
      key: "combine",
      done: profile.guides.some((g) => g.collection),
      href: COMBINE_PATH,
      icon: LayersIcon,
    },
    {
      key: "track",
      done: Object.keys(checks).length > 0,
      href: chapterPath(currentId),
      icon: ListChecksIcon,
    },
    { key: "install", done: installed, href: "/help#install", icon: DownloadIcon },
  ] as const;
  const setupDone = setup.filter((s) => s.done).length;
  const hideSetup = profile.dashboard.hideSetup;

  return (
    <div className="flex flex-col gap-6">
      {/* The page's heading for screen readers and search engines. */}
      <h1 className="sr-only">{t("seo.homeH1")}</h1>

      {/* Where the playthrough is, and the way back into it. */}
      <section
        aria-labelledby="home-now"
        className="bg-card shadow-sticker flex flex-col gap-3 rounded-lg border-2 p-4 sm:p-5"
      >
        <div className="flex flex-col gap-0.5">
          <p className="text-muted-foreground text-xs font-bold tracking-wider uppercase">
            {t("home.youAreIn")}
          </p>
          <h2 id="home-now" className="font-heading text-2xl font-extrabold tracking-tight">
            {chapterLabel(chapter)}
          </h2>
        </div>
        <div className="flex flex-col gap-1">
          <ProgressBar label={chapterLabel(chapter)} percent={pct(progress)} className="h-2" />
          <p className="text-muted-foreground text-xs tabular-nums">
            {t("home.chapterProgress", { done: progress.done, total: progress.total })}
          </p>
        </div>
        {next && (
          <p className="text-sm">
            <span className="text-muted-foreground">{t("home.nextUp")}</span> {next.title}
          </p>
        )}
        <a
          href={tracking}
          className="bg-primary text-primary-foreground shadow-sticker flex w-fit items-center gap-2 rounded-md border-2 px-4 py-2 text-sm font-bold transition-[translate,box-shadow] active:translate-x-(--shadow-offset) active:translate-y-(--shadow-offset) active:shadow-none"
        >
          {t("home.continue")}
          <ChevronRightIcon className="size-4" aria-hidden />
        </a>
      </section>

      <div className={cn("grid gap-6", !hideSetup && "md:grid-cols-2")}>
        {/* A new playthrough's first steps, each ticked once done; it can be hidden. */}
        {!hideSetup && (
          <section aria-labelledby="home-setup" className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <Heading id="home-setup">{t("home.setup")}</Heading>
              <span className="flex items-center gap-2">
                <span className="text-muted-foreground text-xs tabular-nums">
                  {t("step.progress", { done: setupDone, total: setup.length })}
                </span>
                <Button variant="ghost" size="xs" onClick={() => setHideSetup(true)}>
                  {t("home.setup.hide")}
                </Button>
              </span>
            </div>
            <ol className="bg-card flex flex-col rounded-lg border-2">
              {setup.map((s, i) => (
                <li key={s.key} className="border-b last:border-b-0">
                  <a
                    href={withBase(s.href)}
                    className="hover:bg-muted/40 flex items-start gap-3 p-3"
                  >
                    <span
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-full border-2 text-xs font-bold",
                        s.done
                          ? "bg-primary text-primary-foreground border-border"
                          : "border-border/50",
                      )}
                    >
                      {s.done ? <CheckIcon className="size-4" aria-hidden /> : i + 1}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span
                        className={cn(
                          "text-sm font-semibold",
                          s.done && "text-muted-foreground line-through",
                        )}
                      >
                        {t(`home.setup.${s.key}` as const)}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        {t(`home.setup.${s.key}.desc` as const)}
                      </span>
                    </span>
                    <s.icon className="text-muted-foreground mt-1 size-4 shrink-0" aria-hidden />
                  </a>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* The guides that are on: how far each is, and its own steps on the tracking page. */}
        <section aria-labelledby="home-guides" className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <Heading id="home-guides">{t("next.guides")}</Heading>
            <a className="text-muted-foreground text-xs underline" href={withBase("/guides")}>
              {t("home.manageGuides")}
            </a>
          </div>
          {guides.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("dash.noActive")}</p>
          ) : (
            <ul className="bg-card flex flex-col rounded-lg border-2">
              {guides.map((g) => {
                const p = guideProgress(g, checks);
                const step = g.steps.find((s) => !isStepDone(g, s, checks));
                return (
                  <li key={g.id} className="border-b last:border-b-0">
                    <a
                      href={withBase(guidePath(g.id))}
                      className="hover:bg-muted/40 flex flex-col gap-1 p-3"
                    >
                      <span className="flex items-baseline justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate font-semibold">{g.title}</span>
                        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                          {t("step.progress", { done: p.done, total: p.total })}
                        </span>
                      </span>
                      <ProgressBar label={g.title} percent={pct(p)} className="h-1" />
                      <span className="text-muted-foreground truncate text-xs">
                        {step ? t("next.nextStep", { title: step.title }) : t("next.allDone")}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {guides.length > 0 && (
        <CollectableMatrix guides={guides} checks={checks} currentId={currentId} />
      )}

      {/* The tools a player comes back to. */}
      <section aria-labelledby="home-tools" className="flex flex-col gap-2">
        <Heading id="home-tools">{t("home.tools")}</Heading>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              ["/tools/shopping", ShoppingCartIcon, t("nav.shopping"), t("tools.shopping")],
              ["/tools/planner", WandSparklesIcon, t("nav.planner"), t("tools.planner")],
              ["/tools/spheres", SparklesIcon, t("nav.spheres"), t("tools.spheres")],
              ["/db", DatabaseIcon, t("nav.db"), t("home.dbDesc")],
            ] as const
          ).map(([href, Icon, title, desc]) => (
            <li key={href}>
              <a
                href={withBase(href)}
                className="bg-card hover:bg-muted/40 flex h-full items-start gap-3 rounded-lg border-2 p-3"
              >
                <Icon className="text-muted-foreground mt-0.5 size-5 shrink-0" aria-hidden />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="text-sm font-semibold">{title}</span>
                  <span className="text-muted-foreground text-xs">{desc}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      {hideSetup && (
        <Button variant="link" size="sm" className="w-fit px-0" onClick={() => setHideSetup(false)}>
          {t("home.setup.show")}
        </Button>
      )}
    </div>
  );
}

export function Home() {
  const t = useTranslations();
  return (
    <ErrorBoundary label={t("error.dashboard")}>
      <Gate on={["state"]}>
        <HomeInner />
      </Gate>
    </ErrorBoundary>
  );
}
