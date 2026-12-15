// Maps: the maps the player has drawn, each opening at its own address to be drawn on, with New map
// (its town, what it shows, an empty map or one the app has drawn) and Import (a content file).
import { useEffect, useState } from "react";
import {
  CopyPlusIcon,
  DownloadIcon,
  EllipsisIcon,
  PlusIcon,
  Trash2Icon,
  ImportIcon,
} from "lucide-react";
import { useTranslations } from "@/i18n";
import { withBase } from "@/lib/app/base";
import type { DrawnMap } from "@/lib/content/schemas";
import { mapHref } from "@/lib/guide/edit/paths";
import { useProfile, useReady } from "@/lib/state/use-app-store";
import { createMap, deleteMap, duplicateMap } from "@/lib/state/store";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useContentTransfer } from "@/components/ContentTransfer";
import type { EditorPlace, EditorPreset } from "@/components/maps/MapEditor";
import { Modal, NewMapForm } from "@/components/maps/editor-side";
import { MapPreview } from "./MapPreview";
import { storedMap } from "@/lib/maps/schema";
import { exportMap, moveOldDraft } from "./maps";

export function MapsPage({ places, presets }: { places: EditorPlace[]; presets: EditorPreset[] }) {
  const t = useTranslations();
  const ready = useReady();
  const profile = useProfile();
  const transfer = useContentTransfer();
  const [creating, setCreating] = useState(false);
  const placeName = (id: string) => places.find((p) => p.id === id)?.name ?? id;
  // The map editor's draft from when it was a page of the dev server's own becomes a map, once.
  useEffect(() => {
    if (ready) moveOldDraft(placeName, t("mapEditor.mapKind.georama"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  if (!ready) return null;
  const open = (id: string) => location.assign(withBase(mapHref(id)));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setCreating(true)}>
          <PlusIcon />
          {t("maps.new")}
        </Button>
        <Button variant="outline" onClick={transfer.openImport}>
          <ImportIcon />
          {t("maps.import")}
        </Button>
        {transfer.input}
      </div>
      {transfer.message && <p className="text-sm whitespace-pre-line">{transfer.message}</p>}
      <Modal open={creating} onClose={() => setCreating(false)} title={t("maps.new")}>
        <NewMapForm
          places={places}
          presets={presets}
          onCreate={({ map, place, withoutPins, name }) =>
            open(
              createMap({
                name,
                place,
                kind: withoutPins ? "georama" : "town",
                map: storedMap(map),
              }),
            )
          }
        />
      </Modal>
      {profile.maps.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("maps.none")}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {profile.maps.map((m) => (
            <MapCard key={m.id} map={m} placeName={placeName(m.place)} />
          ))}
        </ul>
      )}
    </div>
  );
}

function MapCard({ map: m, placeName }: { map: DrawnMap; placeName: string }) {
  const t = useTranslations();
  return (
    <li className="bg-card shadow-sticker relative flex flex-col overflow-hidden rounded-lg border-2">
      <a href={withBase(mapHref(m.id))} className="flex flex-col">
        <MapPreview map={m.map} className="bg-background aspect-[4/3] w-full border-b-2" />
        <span className="flex flex-col gap-0.5 p-3 pr-12">
          <span className="font-heading truncate font-extrabold tracking-tight">{m.name}</span>
          <span className="text-muted-foreground truncate text-xs">
            {placeName} · {t(`mapEditor.mapKind.${m.kind}`)}
          </span>
        </span>
      </a>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("maps.menu", { name: m.name })}
              className="absolute right-2 bottom-3"
            >
              <EllipsisIcon />
            </Button>
          }
        />
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onClick={() => exportMap(m)}>
            <DownloadIcon />
            {t("maps.export")}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => duplicateMap(m.id)}>
            <CopyPlusIcon />
            {t("maps.duplicate")}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => confirm(t("maps.deleteConfirm", { name: m.name })) && deleteMap(m.id)}
          >
            <Trash2Icon />
            {t("maps.delete")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
