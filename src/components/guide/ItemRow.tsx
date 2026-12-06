import { Fragment } from "react";
import { CheckRow } from "@/components/chapter/CheckRow";
import { Ref } from "@/components/db/kit";
import { requirementText } from "@/components/db/text";
import { Badge } from "@/components/ui/badge";
import type { ChecklistItem } from "@/lib/data";
import { useTranslations } from "@/i18n";
import { inventionReady, sectionById } from "@/lib/data";
import { dbHref } from "@/lib/db/routes";
import { collectables, names } from "@/lib/gamedata";
import { setChecked } from "@/lib/store";
import { AddToListButton } from "@/components/shopping/AddToListButton";

const recruitOf = new Map(collectables.recruits.map((r) => [r.npcId, r]));

/**
 * A collectable (scoop, idea, invention, power-up, …) with its badges and details. `inSection` is
 * the section whose card the row is listed in: its name is not repeated on its own items.
 */
export function ItemRow({
  item,
  checks,
  inSection,
}: {
  item: ChecklistItem;
  checks: Record<string, true>;
  inSection?: string;
}) {
  const t = useTranslations();
  const section = item.sectionId ? sectionById.get(item.sectionId) : undefined;
  const ready = item.category === "invention" && !checks[item.id] && inventionReady(item, checks);
  // An invention's photos, each a link to its page ("Clock + Pipe (scoop)").
  const [beforeScoop, afterScoop] = t("item.scoopIngredient", { name: "\n" }).split("\n");
  const recipe = item.recipe?.length
    ? item.recipe.map((r, i) => (
        <Fragment key={r.id}>
          {i > 0 && " + "}
          {r.scoop && beforeScoop}
          <Ref href={dbHref("photo", r.id)}>{r.name}</Ref>
          {r.scoop && afterScoop}
        </Fragment>
      ))
    : undefined;
  const notes = [
    ...(item.notes ?? []),
    section && section.id !== inSection && !item.notes?.includes(section.title)
      ? section.title
      : undefined,
  ].filter((n): n is string => !!n);
  // (The first note is the town's name when the item has a town.)
  const town = item.townId && notes[0] === names.towns[item.townId] ? item.townId : undefined;
  const facts = notes.length
    ? notes.map((n, i) => (
        <Fragment key={i}>
          {i > 0 && " · "}
          {i === 0 && town ? <Ref href={dbHref("town", town)}>{n}</Ref> : n}
        </Fragment>
      ))
    : undefined;
  // A recruit: what recruiting them takes, with links to the things it names.
  const needs = item.npcId ? recruitOf.get(item.npcId)?.requirements : undefined;
  const lead =
    recipe ??
    (needs?.length
      ? needs.map((q, i) => (
          <Fragment key={i}>
            {i > 0 && " · "}
            {requirementText(t, q)}
          </Fragment>
        ))
      : undefined);
  const detail =
    lead || facts ? (
      <>
        {lead}
        {lead && facts && " · "}
        {facts}
      </>
    ) : undefined;
  return (
    <CheckRow
      dense
      checked={!!checks[item.id]}
      onChange={(v) => setChecked(item.id, v)}
      label={
        item.page ? <Ref href={dbHref(item.page.kind, item.page.id)}>{item.name}</Ref> : item.name
      }
      detail={detail}
      badges={
        <>
          <Badge variant="outline">{t(`cat.${item.category}` as const)}</Badge>
          {item.missable && <Badge variant="destructive">{t("missable.badge")}</Badge>}
          {item.ghost && <Badge variant="outline">{t("ghost.badge")}</Badge>}
          {item.postgame && <Badge variant="secondary">{t("postgame.badge")}</Badge>}
          {ready && <Badge>{t("ready.badge")}</Badge>}
          {item.category === "invention" && !checks[item.id] && (
            <AddToListButton name={item.name} goal={{ kind: "invention", name: item.name }} />
          )}
          {item.georamaPart && !checks[item.id] && (
            <AddToListButton
              name={`${item.georamaPart.qty}× ${item.georamaPart.name}`}
              goal={{ kind: "georama", name: item.georamaPart.name, qty: item.georamaPart.qty }}
            />
          )}
        </>
      }
    />
  );
}
