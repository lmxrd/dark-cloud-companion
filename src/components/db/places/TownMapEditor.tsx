// The map editor for Dark Chronicle's towns: pins are the game's things (pickups numbered as on the
// town's page, people, photos, fishing spots, shops), drawn as on the town's page, and the map is
// written as a module of src/lib/db/maps/.
import { useCallback } from "react";
import { useTranslations } from "@/i18n";
import { constName } from "@/lib/maps/export";
import { PIN_KINDS, type PinKind } from "@/lib/db/maps/shapes";
import {
  MapEditor,
  type EditorPlace,
  type EditorPreset,
  type MapEditorProps,
  type PinChoice,
} from "@/components/maps/MapEditor";
import { choiceLabel } from "@/components/maps/editor-panels";
import { PinMark } from "./pin-marks";

export function TownMapEditor({
  places,
  choices,
  presets,
}: {
  places: EditorPlace[];
  choices: Record<string, PinChoice[]>;
  presets: EditorPreset[];
}) {
  const t = useTranslations();
  const renderPin = useCallback<MapEditorProps["renderPin"]>(
    (pin, choice, active) => (
      <PinMark
        kind={
          (PIN_KINDS as readonly string[]).includes(pin.kind) ? (pin.kind as PinKind) : "pickup"
        }
        n={choice?.n}
        active={active}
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
    <MapEditor
      places={places}
      choices={choices}
      presets={presets}
      pinKinds={PIN_KINDS.map((kind) => ({ kind, label: t(`mapEditor.pin.${kind}`) }))}
      renderPin={renderPin}
      exportOptions={exportOptions}
      storageKey="gw:map-editor:draft"
    />
  );
}
