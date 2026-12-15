// What the map editor pages hand their island (served by the dev server only): the towns in story
// order, the things each town's map can pin and stamp, and the maps drawn already to start from.
import { useTranslations } from "@/i18n";
import { core } from "@/lib/db/data";
import { placesByArea, townPinThings, townStampThings } from "@/lib/db/places";
import { partStamp } from "@/lib/db/maps/shapes";
import { GEORAMA_LAYOUTS, TOWN_MAPS } from "@/lib/db/maps/town-maps";
import { constName } from "@/lib/maps/export";
import type { EditorPreset } from "@/components/maps/MapEditor";

export function mapEditorData() {
  const t = useTranslations();
  // The towns in story order, in sections by area as on Places: a town of the present and its futures.
  const places = placesByArea().flatMap((area) =>
    area.places
      .filter((p) => p.kind !== "dungeon")
      .map((p) => ({ id: p.id, name: p.name, group: area.name })),
  );
  const choices = Object.fromEntries(
    core.towns.map((x) => [x.id, townPinThings(x.id).map((c) => ({ ...c, href: undefined }))]),
  );
  const stampChoices = Object.fromEntries(
    core.towns.map((x) => [
      x.id,
      townStampThings(x.id).map(({ kind, id, name, category }) => ({
        kind,
        id,
        name,
        stamp: partStamp(name, category),
      })),
    ]),
  );
  const townName = (id: string) => core.towns.find((x) => x.id === id)?.name ?? id;
  const placeOrder = (id: string) => places.findIndex((p) => p.id === id);
  const presets: EditorPreset[] = [
    ...Object.entries(TOWN_MAPS).map(([id, map]) => ({
      id: constName(id),
      name: townName(id),
      place: id,
      map: map!,
    })),
    ...Object.entries(GEORAMA_LAYOUTS).map(([id, map]) => ({
      id: `${constName(id)}Georama`,
      name: `${townName(id)} · ${t("town.layout")}`,
      place: id,
      map: { ...map!, pins: [] },
      withoutPins: true,
    })),
  ].sort((a, b) => placeOrder(a.place) - placeOrder(b.place));
  return { places, choices, stampChoices, presets };
}
