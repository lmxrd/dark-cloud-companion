// The town map editor on the canvas libraries it is compared with (dev server only): the same page
// as the tldraw editor's, with Fabric's or Konva's canvas and a draft of its own.
import type { ComponentProps } from "react";
import { TownMapEditor } from "@/components/db/places/TownMapEditor";
import type { MapEditorProps } from "@/components/maps/MapEditor";
import { StateEditor } from "./StateEditor";
import { FabricCanvas } from "./FabricCanvas";
import { KonvaCanvas } from "./KonvaCanvas";

type Props = Omit<ComponentProps<typeof TownMapEditor>, "Editor" | "storageKey">;

const FabricEditor = (p: MapEditorProps) => (
  <StateEditor {...p} Canvas={FabricCanvas} library="fabric" />
);
const KonvaEditor = (p: MapEditorProps) => (
  <StateEditor {...p} Canvas={KonvaCanvas} library="konva" />
);

export function TownMapEditorOn({ library, ...props }: Props & { library: "fabric" | "konva" }) {
  return (
    <TownMapEditor
      {...props}
      Editor={library === "fabric" ? FabricEditor : KonvaEditor}
      storageKey={`gw:map-editor:draft:${library}`}
    />
  );
}
