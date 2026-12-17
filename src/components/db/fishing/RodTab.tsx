import { useTranslations } from "@/i18n";
import { rodAdvice, rodEffects, rodStats, statsOf } from "@/lib/minigames/fishing-rods";
import { ROD_KINDS, type RodKind } from "@/lib/state/profiles";
import { setRodStats } from "@/lib/state/store";
import { useProfile } from "@/lib/state/use-app-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { num } from "@/lib/app/format";
import { Chip, Detail, Empty, matches, Row, Section } from "../kit";

/** Both rods with the player's stats and the next point to buy, then what each stat does. */
export function RodTab({ needle }: { needle: string }) {
  const t = useTranslations();
  const shown = rodStats.filter((s) => matches(needle, s.name, s.description));
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        {ROD_KINDS.map((rod) => (
          <RodCard key={rod} rod={rod} />
        ))}
      </div>
      <p className="text-muted-foreground -mt-2 text-xs">{t("fishing.rods.note")}</p>
      {shown.length ? (
        <Section title={t("fishing.rods.stats")}>
          {shown.map((s) => (
            <Row
              key={s.id}
              title={s.name}
              aside={
                <>
                  <span>
                    {t("fishing.rodStart", { bait: s.startValue, lure: s.lureRodStartValue })}
                  </span>
                  <span>{t("fishing.rodMax", { n: s.maxValue })}</span>
                  <span className="text-muted-foreground">
                    {t("fishing.fpPerPoint", { n: s.fpPerPoint })}
                  </span>
                </>
              }
            >
              {s.description && <Detail>{s.description}</Detail>}
            </Row>
          ))}
        </Section>
      ) : (
        <Empty>{t("reference.noMatch")}</Empty>
      )}
    </>
  );
}

function RodCard({ rod }: { rod: RodKind }) {
  const t = useTranslations();
  const profile = useProfile();
  const stats = statsOf(rod, profile.fishing?.rods[rod]);
  const advice = rodAdvice(rod, stats);
  const set = (id: string, value: number, max: number) =>
    setRodStats(rod, { ...stats, [id]: Math.max(0, Math.min(max, Math.round(value))) });
  const nextName = rodStats.find((s) => s.id === advice.next)?.name;
  const fx = rodEffects(stats);
  const pct = (x: number) => Math.round(x * 100);
  return (
    <Section
      title={t(`fishing.rods.${rod}` as const)}
      meta={
        advice.next
          ? t("fishing.rods.stage", { n: advice.stage + 1, of: advice.stages })
          : t("fishing.rods.done")
      }
    >
      {rodStats.map((s) => {
        const value = stats[s.id] ?? 0;
        const target = advice.targets[s.id];
        return (
          <li key={s.id} className="flex items-center gap-3 px-3 py-1.5 text-sm">
            <label htmlFor={`rod-${rod}-${s.id}`} className="w-20 shrink-0 font-semibold">
              {s.name}
            </label>
            <span className="bg-muted relative h-2 flex-1 overflow-hidden rounded-full" aria-hidden>
              <span
                className={
                  s.id === advice.next
                    ? "bg-primary absolute inset-y-0 left-0"
                    : "bg-foreground/40 absolute inset-y-0 left-0"
                }
                style={{ width: `${(value / s.maxValue) * 100}%` }}
              />
              {target !== undefined && (
                <span
                  className="bg-foreground absolute inset-y-0 w-0.5"
                  style={{ left: `${(target / s.maxValue) * 100}%` }}
                />
              )}
            </span>
            <span className="text-muted-foreground w-10 shrink-0 text-right text-xs tabular-nums">
              {target !== undefined && value < target ? `→ ${target}` : ""}
            </span>
            <Input
              id={`rod-${rod}-${s.id}`}
              type="number"
              inputMode="numeric"
              min={0}
              max={s.maxValue}
              value={value}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (e.target.value !== "" && Number.isFinite(n)) set(s.id, n, s.maxValue);
              }}
              className="w-16 shrink-0 text-right tabular-nums"
            />
          </li>
        );
      })}
      <li className="flex flex-wrap gap-1.5 px-3 py-2 text-xs">
        <Chip>{t("fishing.rods.effects.size", { n: fx.size.toFixed(2) })}</Chip>
        <Chip>{t("fishing.rods.effects.grip", { n: pct(fx.grip) })}</Chip>
        <Chip>{t("fishing.rods.effects.pull", { n: pct(fx.pull) })}</Chip>
        <Chip>{t("fishing.rods.effects.empty", { n: pct(fx.emptyCasts) })}</Chip>
        {rod === "bait" && <Chip>{t("fishing.rods.effects.bait", { n: pct(fx.baitLoss) })}</Chip>}
      </li>
      <li className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
        {advice.next ? (
          <>
            <span>
              {t("fishing.rods.next")} <Chip tone="accent">+1 {nextName}</Chip>
            </span>
            <Detail>{t("fishing.rods.fpToStage", { fp: num(advice.fpToStageEnd) })}</Detail>
            <Button
              size="sm"
              variant="outline"
              className="ml-auto"
              onClick={() => set(advice.next!, (stats[advice.next!] ?? 0) + 1, 99)}
            >
              {t("fishing.rods.bought", { stat: nextName ?? "" })}
            </Button>
          </>
        ) : (
          <Detail>{t("fishing.rods.allDone")}</Detail>
        )}
      </li>
    </Section>
  );
}
