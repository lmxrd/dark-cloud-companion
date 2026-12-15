// The map editor for Dark Chronicle's towns: pins are the game's things (pickups numbered as on the
// town's page, people, photos, fishing spots, shops), drawn as on the town's page; stamps can stand for
// the town's Georama parts; and the map is written as a module of src/lib/db/maps/.
import { useCallback, type ComponentType } from "react";
import { useTranslations } from "@/i18n";
import { constName } from "@/lib/maps/export";
import { PIN_KINDS, type PinKind } from "@/lib/db/maps/shapes";
import {
  MapEditor,
  type EditorPlace,
  type EditorPreset,
  type MapEditorProps,
  type PinChoice,
  type StampChoice,
} from "@/components/maps/MapEditor";
import { PinMark } from "./pin-marks";

const choiceLabel = (c: PinChoice) => (c.n !== undefined ? `${c.n}. ${c.name}` : c.name);

export function TownMapEditor({
  places,
  choices,
  stampChoices,
  presets,
  Editor = MapEditor,
  storageKey = "gw:map-editor:draft",
}: {
  places: EditorPlace[];
  choices: Record<string, PinChoice[]>;
  stampChoices: Record<string, StampChoice[]>;
  presets: EditorPreset[];
  /** The editor to use: the tldraw one, or (in the dev server) one to compare it with. */
  Editor?: ComponentType<MapEditorProps>;
  /** Where the draft is kept: each editor keeps its own. */
  storageKey?: string;
}) {
  const t = useTranslations();
  const renderPin = useCallback<MapEditorProps["renderPin"]>(
    (pin, choice) => (
      <PinMark
        kind={
          (PIN_KINDS as readonly string[]).includes(pin.kind) ? (pin.kind as PinKind) : "pickup"
        }
        n={choice?.n}
        missable={choice?.missable}
      />
    ),
    [],
  );
  const exportOptions = useCallback<MapEditorProps["exportOptions"]>(
    ({ place, name, withoutPins, choiceOf }) => ({
      name: name.trim() || constName(`${place?.id ?? "town"}${withoutPins ? "-georama" : ""}`),
      from: "./shapes",
      type: "TownMap",
      withoutPins,
      header: [
        withoutPins
          ? `${place?.name ?? ""}'s Georama layout, drawn in the map editor.`
          : `${place?.name ?? ""}, drawn in the map editor.`,
      ],
      pinComment: (pin) => {
        const c = choiceOf(pin);
        return c ? choiceLabel(c) : undefined;
      },
    }),
    [],
  );
  return (
    <Editor
      places={places}
      choices={choices}
      stampChoices={stampChoices}
      presets={presets}
      pinKinds={PIN_KINDS.map((kind) => ({ kind, label: t(`mapEditor.pin.${kind}`) }))}
      stampKinds={[{ kind: "georama", label: t("mapEditor.link.georama") }]}
      renderPin={renderPin}
      exportOptions={exportOptions}
      storageKey={storageKey}
    />
  );
}
