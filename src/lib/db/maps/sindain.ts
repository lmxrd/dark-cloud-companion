// Sindain's area: an open field walled in on the east, the railway running north along its west side
// with the train standing on it. Two openings in the walls lead east: the north one into the village,
// the Georama area, a local map of its own (`GEORAMA_AREAS`) with the Withered Jurak and the Time Gate,
// and the south one to the Rainbow Butterfly Wood. Laid out our own way.
import { named, path, rect, type TownMap } from "./shapes";

export const sindain: TownMap = {
  width: 400,
  height: 420,
  shapes: [
    path("ground", [
      [30, 24],
      [319, 20],
      [314, 72],
      [400, 90],
      [400, 157],
      [306, 157],
      [306, 257],
      [330, 257],
      [400, 278],
      [400, 357],
      [335, 337],
      [302, 332],
      [303, 400],
      [30, 396],
    ]),
    // The walls on the east, with the two openings between them.
    path(
      "building",
      [
        [321, 0],
        [314, 72],
        [400, 90],
      ],
      6,
    ),
    path(
      "building",
      [
        [400, 157],
        [306, 157],
        [306, 257],
        [330, 257],
        [400, 278],
      ],
      6,
    ),
    path(
      "building",
      [
        [400, 357],
        [335, 337],
        [302, 332],
        [304, 420],
      ],
      6,
    ),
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
    { text: "To Sindain", x: 356, y: 128, anchor: "end" },
    { text: "To Dungeon", x: 356, y: 322, anchor: "end" },
  ],
  doors: [
    { id: "station", at: [104, 210], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [376, 124],
      name: "Sindain (Georama area)",
      to: { map: "sindain/georama", door: "entrance" },
    },
    {
      id: "rainbow-butterfly-wood",
      at: [376, 318],
      name: "Rainbow Butterfly Wood",
      to: { map: "sindain/rainbow-butterfly-wood", door: "entrance" },
    },
  ],
  pins: [],
};
