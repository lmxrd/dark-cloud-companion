import { useTranslations } from "@/i18n";
import { fishing } from "@/lib/gamedata/fishing";
import { Detail, Empty, matches, Row, Section } from "../kit";

/** Both rods' five stats: their starting values, the cap and the FP a point costs. */
export function RodTab({ needle }: { needle: string }) {
  const t = useTranslations();
  const shown = fishing.rodStats.filter((s) => matches(needle, s.name, s.description));
  if (!shown.length) return <Empty>{t("reference.noMatch")}</Empty>;
  return (
    <Section title={t("fishing.rod")}>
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
  );
}
