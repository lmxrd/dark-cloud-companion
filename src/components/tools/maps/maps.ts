// What the Maps pages share: a map's content file, and the map editor's old draft made a map.
import { downloadJson } from "@/lib/app/download";
import { contentFile, DrawnMap, type MapKind } from "@/lib/content/schemas";
import { logger } from "@/lib/app/log";
import { createMap } from "@/lib/state/store";
import { fileSafe } from "@/components/ContentTransfer";

const log = logger("maps");

/** Downloads a map as a content file. */
export const exportMap = (m: DrawnMap) =>
  downloadJson(`georama-map-${fileSafe(m.name)}.json`, contentFile({ maps: [m] }));

/** Where the map editor kept its draft when it was a page of the dev server's own. */
const OLD_DRAFT = "gw:map-editor:draft";
/** Set once that draft is a map of the profile's; the draft itself is kept, never deleted. */
const MOVED = "gw:map-editor:draft-moved";

/**
 * The map editor's old draft, if it has anything drawn, made a map of the active profile's: once, so
 * that nothing drawn before the editor had maps of its own is lost.
 */
export function moveOldDraft(placeName: (id: string) => string, georamaName: string) {
  try {
    if (localStorage.getItem(MOVED)) return;
    const raw = localStorage.getItem(OLD_DRAFT);
    if (!raw) return;
    const old = JSON.parse(raw) as { place?: string; withoutPins?: boolean; map?: unknown };
    const kind: MapKind = old.withoutPins ? "georama" : "town";
    const parsed = DrawnMap.safeParse({
      id: "draft",
      name:
        kind === "georama"
          ? `${placeName(old.place ?? "")} · ${georamaName}`
          : placeName(old.place ?? ""),
      kind,
      place: old.place,
      map: old.map,
    });
    if (!parsed.success) {
      log.warn("The map editor's old draft isn't a map: kept as it is", { error: parsed.error });
      localStorage.setItem(MOVED, "1");
      return;
    }
    const { id: _, ...m } = parsed.data;
    const drawn =
      m.map.shapes.length + m.map.labels.length + m.map.pins.length + (m.map.stamps?.length ?? 0);
    if (drawn) createMap(m);
    localStorage.setItem(MOVED, "1");
  } catch (error) {
    log.warn("The map editor's old draft could not be read", { error });
  }
}
