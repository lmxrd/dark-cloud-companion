// Sindain's area: the railway runs north along the west side, with the train station on it. From the
// square before the station a path leads north-east into the village, the Georama area, a local map of
// its own (`GEORAMA_AREAS`) with the Withered Jurak and the Time Gate, and another south-east to the
// Rainbow Butterfly Wood. Laid out our own way.
import { ellipse, path, rect, named, type TownMap } from "./shapes";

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
    // The railway, the station and the square before it.
    path(
      "thing",
      [
        [60, 0],
        [60, 420],
      ],
      6,
    ),
    named("Train station", rect("building", 72, 184, 100, 52, 4)),
    ellipse("ground", 240, 210, 24, 24),
    path(
      "ground",
      [
        [172, 210],
        [220, 210],
      ],
      20,
    ),
    // The way into the village, north-east.
    path(
      "ground",
      [
        [258, 196],
        [430, 96],
      ],
      22,
    ),
    // The way to the wood, south-east.
    path(
      "ground",
      [
        [258, 224],
        [430, 324],
      ],
      22,
    ),
  ],
  labels: [
    { text: "To Sindain (Georama area)", x: 446, y: 90, anchor: "start" },
    { text: "To the Rainbow Butterfly Wood", x: 446, y: 336, anchor: "start" },
  ],
  doors: [
    { id: "station", at: [198, 210], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [416, 104],
      name: "Sindain (Georama area)",
      to: { map: "sindain/georama", door: "entrance" },
    },
    {
      id: "rainbow-butterfly-wood",
      at: [416, 316],
      name: "Rainbow Butterfly Wood",
      to: { map: "sindain/rainbow-butterfly-wood", door: "entrance" },
    },
  ],
  pins: [],
};
