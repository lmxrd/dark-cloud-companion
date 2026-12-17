// Pieces the fishing page's tabs and the fish pages share: links to fish and spots, when a fish
// bites, how it races, and a bait match (the baits that bring a fish at a spot, and what else bites on them there).
import type { ReactNode } from "react";
import { useTranslations } from "@/i18n";
import { core } from "@/lib/gamedata";
import { dbHref, sectionHref } from "@/lib/db/routes";
import {
  biteTimes,
  fishOf,
  raceEdges,
  type BaitMatch,
  type HourRange,
  type Spot,
} from "@/lib/minigames/fishing";
import type { Fish } from "@/lib/gamedata/types";
import { fishing } from "@/lib/gamedata/fishing";
import { NativeSelect } from "@/components/ui/native-select";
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

type T = ReturnType<typeof useTranslations>;

const hoursText = (t: T, ranges: HourRange[]) =>
  ranges.map((r) => t("fishing.hours", { from: r.from, to: r.to })).join(", ");

/** When a fish bites ("Bites 6:00–21:00 · best 9:00–17:00"); empty when any time is alike. */
export function biteText(t: T, f: Fish): string {
  const { hours, best } = biteTimes(f);
  return [
    hours && t("fishing.bites", { hours: hoursText(t, hours) }),
    best && t("fishing.bitesBest", { hours: hoursText(t, best) }),
  ]
    .filter(Boolean)
    .join(" · ");
}

/** How a species races: the stats its multipliers raise or lower. */
export function raceText(t: T, f: Fish): string {
  const edges = raceEdges(f);
  if (!edges.length) return t("fishing.race.even");
  return t("fishing.race.edges", {
    list: edges
      .map((e) =>
        t("fishing.race.edge", {
          stat: t(`fishing.stat.${e.stat}` as const),
          n: e.multiplier.toFixed(2),
        }),
      )
      .join(", "),
  });
}

/** When a fish bites, when that isn't any time alike. */
export function Hours({ fishId }: { fishId: string }) {
  const t = useTranslations();
  const f = fishOf(fishId);
  const text = f && biteText(t, f);
  return text ? <Chip tone="dashed">{text}</Chip> : null;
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
      <Hours fishId={fishId} />
    </span>
  );
}

const byName = [...fishing.fish].sort((a, b) => a.name.localeCompare(b.name));

/** A dropdown of every fish, A–Z. */
export function FishSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <NativeSelect
      className="w-40"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {byName.map((f) => (
        <option key={f.id} value={f.id}>
          {f.name}
        </option>
      ))}
    </NativeSelect>
  );
}
