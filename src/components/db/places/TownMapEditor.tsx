// The map editor for Dark Chronicle's towns: pins are the game's things (pickups numbered as on the
// town's page, people, photos, fishing spots, shops), drawn as on the town's page; a shape of its own
// for each of the town's Georama parts. In the dev server it also writes the map as a module of src/lib/db/maps/.
import { useCallback } from "react";
import { useTranslations } from "@/i18n";
import type { DrawnMap } from "@/lib/content/schemas";
import { constName } from "@/lib/maps/export";
import type { MapDrawing } from "@/lib/maps/shapes";
import { PIN_KINDS, type PinKind } from "@/lib/db/maps/shapes";
import {
  MapEditor,
  type EditorPlace,
  type MapEditorProps,
  type PinChoice,
  type ShapeChoice,
} from "@/components/maps/MapEditor";
import type { MapTarget } from "@/components/maps/editor-model";
import { PinMark } from "./pin-marks";

const choiceLabel = (c: PinChoice) => (c.n !== undefined ? `${c.n}. ${c.name}` : c.name);

export function TownMapEditor({
  drawn,
  place,
  choices,
  shapeChoices,
  targets,
  onChange,
}: {
  drawn: DrawnMap;
  place?: EditorPlace;
  /** The town's things a pin can be the spot of. */
  choices: PinChoice[];
  /** The town's Georama parts, each drawn as a shape of its own. */
  shapeChoices: ShapeChoice[];
  /** The maps a door or a shape may lead to. */
  targets?: MapTarget[];
  onChange: (map: MapDrawing) => void;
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
  const exportOptions = useCallback<NonNullable<MapEditorProps["exportOptions"]>>(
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
      map={drawn.map}
      onChange={onChange}
      place={place}
      withoutPins={drawn.kind === "georama"}
      choices={choices}
      shapeChoices={shapeChoices}
      targets={targets}
      pinKinds={PIN_KINDS.map((kind) => ({ kind, label: t(`mapEditor.pin.${kind}`) }))}
      shapeKinds={[{ kind: "georama", label: t("mapEditor.link.georama") }]}
      renderPin={renderPin}
      // A module of the app's own maps is written in the dev server only.
      exportOptions={import.meta.env.DEV ? exportOptions : undefined}
    />
  );
}
