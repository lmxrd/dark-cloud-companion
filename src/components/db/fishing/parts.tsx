// Pieces the fishing page's tabs and the fish pages share: links to fish and spots, a spot's hours,
// and a bait match (the baits that bring a fish at a spot, and what else bites on them there).
import type { ReactNode } from "react";
import { useTranslations } from "@/i18n";
import { core } from "@/lib/gamedata";
import { dbHref, sectionHref } from "@/lib/db/routes";
import type { BaitMatch, Spot } from "@/lib/minigames/fishing";
import { Chip, Chips, nameOf, Ref } from "../kit";

const sectionById = new Map(core.sections.map((s) => [s.id, s]));

export const FishRef = ({ id }: { id: string }) => (
  <Ref href={dbHref("fish", id)}>{nameOf("fish", id)}</Ref>
);

export const ItemRef = ({ id }: { id: string }) => (
  <Ref href={dbHref("item", id)}>{nameOf("items", id)}</Ref>
);

/** A list of links, comma-separated. */
export function Refs({ ids, of }: { ids: string[]; of: (id: string) => ReactNode }) {
  return (
    <>
      {ids.map((id, i) => (
        <span key={id}>
          {i > 0 && ", "}
          {of(id)}
        </span>
      ))}
    </>
  );
}

/** The place's name, with the spot in it when the data names one. */
export const spotName = (s: Spot) =>
  [
    s.sectionId
      ? nameOf("sections", s.sectionId)
      : s.dungeonId
        ? nameOf("dungeons", s.dungeonId)
        : nameOf("towns", s.townId),
    s.spot,
  ]
    .filter(Boolean)
    .join(" · ");

/** A spot, linked to its floor, dungeon or town. */
export function SpotRef({ spot }: { spot: Spot }) {
  const section = spot.sectionId ? sectionById.get(spot.sectionId) : undefined;
  const href = section
    ? sectionHref(section)
    : spot.dungeonId
      ? dbHref("dungeon", spot.dungeonId)
      : dbHref("town", spot.townId!);
  return <Ref href={href}>{spotName(spot)}</Ref>;
}

/** A fish's hours at a spot, when it bites at certain hours only. */
export function Hours({ spot, fishId }: { spot: Spot; fishId: string }) {
  const t = useTranslations();
  const f = spot.fish.find((x) => x.fishId === fishId);
  if (f?.fromHour == null || f.toHour == null) return null;
  return <Chip tone="dashed">{t("fishing.hours", { from: f.fromHour, to: f.toHour })}</Chip>;
}

/** The baits of a match and what else can bite on them, for a fish whose match it is. */
export function MatchLine({ match, showSpot }: { match: BaitMatch; showSpot?: boolean }) {
  const t = useTranslations();
  const [fishId, ...others] = match.biters;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {showSpot && (
        <span className="font-semibold">
          <SpotRef spot={match.spot} />
        </span>
      )}
      <Chips>
        {match.tackle.map((id) => (
          <Chip key={id} tone={others.length ? "plain" : "accent"}>
            <ItemRef id={id} />
          </Chip>
        ))}
      </Chips>
      <span className="text-muted-foreground">
        {others.length ? (
          <>
            {t("fishing.match.also")} <Refs ids={others} of={(id) => <FishRef id={id} />} />
          </>
        ) : (
          t("fishing.match.alone", { fish: nameOf("fish", fishId) })
        )}
      </span>
      <Hours spot={match.spot} fishId={fishId} />
    </span>
  );
}
