// A map of the player's own, drawn at its own address (`/tools/maps/<id>`, which this page shows by
// the id in the address; `?id=<id>`, from the 404 page on hosts without Netlify's rewrites, is put back
// as the address). Each change is saved to the profile as it is made.
import { useEffect, useRef } from "react";
import {
  ArrowLeftIcon,
  CopyPlusIcon,
  DownloadIcon,
  EllipsisIcon,
  EyeIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import { useTranslations } from "@/i18n";
import { stripBase, withBase } from "@/lib/app/base";
import { $pageName } from "@/lib/app/page-name";
import { pageTitle } from "@/lib/app/page-title";
import { queryParam } from "@/lib/app/url";
import { TITLE_MAX } from "@/lib/guide/ids";
import { MAPS_PATH, mapAt, mapHref } from "@/lib/guide/edit/paths";
import type { MapDrawing } from "@/lib/maps/shapes";
import { useProfile, useReady } from "@/lib/state/use-app-store";
import { $profile, deleteMap, duplicateMap, updateMap } from "@/lib/state/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { EditorPlace, PinChoice, ShapeChoice } from "@/components/maps/MapEditor";
import type { MapTarget } from "@/components/maps/editor-model";
import { TownMapEditor } from "@/components/db/places/TownMapEditor";
import { TownMapView } from "@/components/db/places/TownMapView";
import { exportMap } from "./maps";

export function MapEditPage({
  places,
  choices,
  shapeChoices,
  atlas,
}: {
  places: EditorPlace[];
  choices: Record<string, PinChoice[]>;
  shapeChoices: Record<string, ShapeChoice[]>;
  /** The app's own maps, which a door or a shape may lead to, with their pages. */
  atlas: { id: string; name: string; href: string; doors: { id: string; name?: string }[] }[];
}) {
  const t = useTranslations();
  const ready = useReady();
  const profile = useProfile();
  const id = useRef(mapAt(stripBase(location.pathname)) ?? queryParam("id") ?? "").current;
  const drawn = profile.maps.find((m) => m.id === id);
  // `?view` shows the map as it is followed, its doors and shapes leading to other maps.
  const viewing = useRef(new URLSearchParams(location.search).has("view")).current;
  // Opened by `?id=`, the address becomes the map's own; the tab takes the map's name.
  useEffect(() => {
    if (!drawn) return;
    const address = withBase(mapHref(drawn.id));
    if (location.pathname.replace(/\/$/, "") !== address.replace(/\/$/, ""))
      history.replaceState(history.state, "", address + (viewing ? "?view" : "") + location.hash);
  }, [drawn?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!drawn) return;
    $pageName.set(drawn.name);
    document.title = pageTitle(t, drawn.name);
  }, [drawn?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  // Changes come as fast as a shape is dragged: the profile is written once they stop.
  const pending = useRef<MapDrawing | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const flush = () => {
    clearTimeout(timer.current);
    if (pending.current) updateMap(id, { map: pending.current });
    pending.current = null;
  };
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ready) return null;
  const back = (
    <a
      href={withBase(MAPS_PATH)}
      className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
    >
      <ArrowLeftIcon className="size-4" />
      {t("nav.maps")}
    </a>
  );
  if (!drawn)
    return (
      <div className="flex flex-col gap-2">
        {back}
        <p className="text-sm">{t("maps.notFound")}</p>
      </div>
    );
  const place = drawn.place ? places.find((p) => p.id === drawn.place) : undefined;
  // The things its pins and shapes may stand for: its town's, or every town's for a map drawn freely.
  const townNames = Object.fromEntries(places.map((p) => [p.id, p.name]));
  const pinChoices = drawn.place ? (choices[drawn.place] ?? []) : everyTown(choices, townNames);
  const shapeChoiceList = drawn.place
    ? (shapeChoices[drawn.place] ?? [])
    : everyTown(shapeChoices, townNames);
  // A door or a shape may lead to another of the player's maps, or to one of the app's.
  const targets: MapTarget[] = [
    ...profile.maps
      .filter((m) => m.id !== drawn.id)
      .map((m) => ({
        ref: { map: m.id },
        name: m.name,
        group: t("maps.yours"),
        doors: (m.map.doors ?? []).map((d) => ({ id: d.id, name: d.name })),
      })),
    ...atlas.map((m) => ({
      ref: { map: m.id, atlas: true },
      name: m.name,
      group: t("maps.apps"),
      doors: m.doors,
    })),
  ];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {back}
        <Input
          aria-label={t("maps.name")}
          defaultValue={drawn.name}
          maxLength={TITLE_MAX}
          onBlur={(e) => {
            const name = e.currentTarget.value.trim();
            if (name && name !== drawn.name) updateMap(drawn.id, { name });
            else e.currentTarget.value = drawn.name;
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="font-heading h-9 w-auto min-w-48 flex-1 text-lg font-extrabold tracking-tight sm:max-w-md"
        />
        <span className="text-muted-foreground text-sm">
          {drawn.place
            ? `${place?.name ?? drawn.place} · ${t(`mapEditor.mapKind.${drawn.kind}`)}`
            : t("maps.drawnFreely")}
        </span>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          render={<a href={withBase(mapHref(drawn.id)) + (viewing ? "" : "?view")} />}
          nativeButton={false}
        >
          {viewing ? <PencilIcon /> : <EyeIcon />}
          {viewing ? t("maps.edit") : t("maps.view")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={t("maps.menu", { name: drawn.name })}
              >
                <EllipsisIcon />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="min-w-44">
            <DropdownMenuItem
              onClick={() => {
                flush();
                exportMap($profile.get().maps.find((m) => m.id === drawn.id) ?? drawn);
              }}
            >
              <DownloadIcon />
              {t("maps.export")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                flush();
                const copy = duplicateMap(drawn.id);
                if (copy) location.assign(withBase(mapHref(copy)));
              }}
            >
              <CopyPlusIcon />
              {t("maps.duplicate")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                if (!confirm(t("maps.deleteConfirm", { name: drawn.name }))) return;
                pending.current = null;
                deleteMap(drawn.id);
                location.assign(withBase(MAPS_PATH));
              }}
            >
              <Trash2Icon />
              {t("maps.delete")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {viewing ? (
        <TownMapView
          map={drawn.map}
          label={drawn.name}
          className="max-h-[80vh]"
          // Its pickups numbered as the town's are.
          pins={drawn.map.pins.flatMap((p) => {
            const c = pinChoices.find((x) => x.kind === p.kind && x.id === p.id);
            return p.kind === "pickup" && c?.n !== undefined
              ? [{ n: c.n, x: p.at[0], y: p.at[1], level: p.level, name: c.name }]
              : [];
          })}
          mapLinks={{
            ...Object.fromEntries(
              profile.maps.map((m) => [m.id, `${withBase(mapHref(m.id))}?view`]),
            ),
            ...Object.fromEntries(atlas.map((m) => [`atlas:${m.id}`, withBase(m.href)])),
          }}
          absolute
        />
      ) : (
        <TownMapEditor
          key={drawn.id}
          drawn={drawn}
          place={place}
          choices={pinChoices}
          shapeChoices={shapeChoiceList}
          targets={targets}
          onChange={(map) => {
            pending.current = map;
            clearTimeout(timer.current);
            timer.current = setTimeout(flush, 400);
          }}
        />
      )}
    </div>
  );
}

/**
 * Every town's things, for a map of no town: each listed once, with every town that has it (a Georama
 * part many towns have, a shop's keeper met in two), to filter them by, and without the numbers its
 * town gives it.
 */
function everyTown<T extends PinChoice | ShapeChoice>(
  byTown: Record<string, T[]>,
  townNames: Record<string, string>,
): T[] {
  const byKey = new Map<string, T>();
  for (const [town, list] of Object.entries(byTown))
    for (const c of list) {
      const key = `${c.kind}:${c.id}`;
      const name = townNames[town] ?? town;
      const had = byKey.get(key);
      if (had) had.towns = [...(had.towns ?? []), name];
      else {
        const one = { ...c, towns: [name] };
        delete (one as PinChoice).n;
        byKey.set(key, one);
      }
    }
  return [...byKey.values()];
}
