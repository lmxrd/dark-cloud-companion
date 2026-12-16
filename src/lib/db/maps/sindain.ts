// Sindain's area: an open field, the railway running north along its west side with the train standing
// on it. From the train the village, the Georama area, a local map of its own (`GEORAMA_AREAS`) with
// the Withered Jurak and the Time Gate, lies north-east, and the way to the Rainbow Butterfly Wood
// south-east. Laid out our own way.
import { named, path, rect, type TownMap } from "./shapes";

export const sindain: TownMap = {
  width: 720,
  height: 420,
  shapes: [
    path("ground", [
      [30, 24],
      [600, 16],
      [700, 110],
      [700, 310],
      [600, 404],
      [30, 396],
    ]),
    // The railway and the train on it.
    path(
      "thing",
      [
        [60, 0],
        [60, 420],
      ],
      6,
    ),
    named("Train", rect("building", 34, 98, 52, 224, 8)),
  ],
  labels: [
    { text: "To Sindain", x: 336, y: 120, anchor: "end" },
    { text: "To Dungeon", x: 336, y: 300, anchor: "end" },
  ],
  doors: [
    { id: "station", at: [104, 210], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [356, 116],
      name: "Sindain (Georama area)",
      to: { map: "sindain/georama", door: "entrance" },
    },
    {
      id: "rainbow-butterfly-wood",
      at: [356, 296],
      name: "Rainbow Butterfly Wood",
      to: { map: "sindain/rainbow-butterfly-wood", door: "entrance" },
    },
  ],
  pins: [],
};
