import { useMemo } from "react";
import { useTranslations } from "@/i18n";
import { fishing } from "@/lib/gamedata/fishing";
import { dbHref } from "@/lib/db/routes";
import { Chip, Chips, Detail, Empty, matches, nameOf, Ref, Row, Section } from "../kit";

/** Every bait and lure: where it works, what it attracts and what feeding it does. */
export function TackleTab({ needle }: { needle: string }) {
  const t = useTranslations();
  const attracts = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const f of fishing.fish)
      for (const id of f.tackle) m.set(id, [...(m.get(id) ?? []), f.name]);
    return m;
  }, []);
  const feed = (id: string) => fishing.feedEffects.filter((e) => e.itemId === id);
  const rows = fishing.tackle.filter((x) =>
    matches(needle, nameOf("items", x.itemId), ...(attracts.get(x.itemId) ?? [])),
  );
  const group = (type: "bait" | "lure") => rows.filter((x) => x.type === type);
  if (!rows.length) return <Empty>{t("reference.noMatch")}</Empty>;
  return (
    <>
      {(["bait", "lure"] as const).map(
        (type) =>
          group(type).length > 0 && (
            <Section key={type} title={t(`fishing.${type}s` as const)}>
              {group(type).map((x) => (
                <Row
                  key={x.itemId}
                  title={<Ref href={dbHref("item", x.itemId)}>{nameOf("items", x.itemId)}</Ref>}
                  aside={
                    x.water && <Chip tone="dashed">{t(`fishing.bait.${x.water}` as const)}</Chip>
                  }
                >
                  {(attracts.get(x.itemId) ?? []).length > 0 && (
                    <Detail>
                      {t("fishing.attracts")} {(attracts.get(x.itemId) ?? []).join(", ")}
                    </Detail>
                  )}
                  {feed(x.itemId).length > 0 && (
                    <Chips>
                      {feed(x.itemId).map((e) => (
                        <Chip key={e.stat} tone={e.change === "lower" ? "bad" : "good"}>
                          {t(`fishing.feed.${e.change}` as const, {
                            stat: t(`fishing.stat.${e.stat}` as const),
                          })}
                        </Chip>
                      ))}
                    </Chips>
                  )}
                </Row>
              ))}
            </Section>
          ),
      )}
      <p className="text-muted-foreground text-xs">{t("fishing.feedNote")}</p>
    </>
  );
}
