import { useTranslations } from "@/i18n";
import { fishing } from "@/lib/gamedata/fishing";
import { productHref } from "@/lib/db/routes";
import { Detail, Empty, matches, nameOf, Ref, Row, Section } from "../kit";

/** The two contests in Palm Brinks: when they run, their classes and prizes. */
export function ContestsTab({ needle }: { needle: string }) {
  const t = useTranslations();
  const prize = (p: FishingPrize, i: number) => (
    <span key={i}>
      {i > 0 && ", "}
      {p.quantity > 1 ? `${p.quantity}× ` : ""}
      <Ref href={productHref(p)}>
        {p.weaponId ? nameOf("weapons", p.weaponId) : nameOf("items", p.itemId)}
      </Ref>
    </span>
  );
  const shown = fishing.contests.filter((c) => matches(needle, c.name));
  if (!shown.length) return <Empty>{t("reference.noMatch")}</Empty>;
  return (
    <>
      {shown.map((c) => {
        const classes = c.classes.length ? c.classes : [{ id: 0, name: "", position: 0 }];
        return (
          <Section
            key={c.id}
            title={c.name}
            meta={[
              nameOf("towns", c.townId),
              c.fromChapterNumber && t("reference.fromChapter", { n: c.fromChapterNumber }),
              c.intervalDays &&
                t("fishing.every", { n: c.intervalDays, hours: c.durationHours ?? "?" }),
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            {classes.map((cl) => {
              const prizes = c.prizes.filter((p) => (cl.id ? p.classId === cl.id : true));
              const places = [...new Set(prizes.map((p) => p.place))].sort((a, b) => a - b);
              return (
                <Row key={cl.id} title={cl.name || t(`fishing.contest.${c.type}` as const)}>
                  {places.map((place) => {
                    const at = prizes.filter((p) => p.place === place);
                    const first = at.filter((p) => p.prizeSet === "first-win");
                    const pool = at.filter((p) => p.prizeSet === "pool");
                    return (
                      <Detail key={place}>
                        <span className="text-foreground font-semibold">
                          {t("fishing.place", { n: place })}
                        </span>{" "}
                        {first.length > 0 && (
                          <>
                            {t("fishing.firstWin")} {first.map(prize)}
                          </>
                        )}
                        {first.length > 0 && pool.length > 0 && " · "}
                        {pool.length > 0 && (
                          <>
                            {t("fishing.pool")} {pool.map(prize)}
                          </>
                        )}
                      </Detail>
                    );
                  })}
                </Row>
              );
            })}
          </Section>
        );
      })}
    </>
  );
}

type FishingPrize = (typeof fishing.contests)[number]["prizes"][number];
