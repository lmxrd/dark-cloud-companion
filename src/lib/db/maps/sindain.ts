// Sindain's area: the railway runs north along the west side, with the train station on it. From the
// station a path leads south-east to the Rainbow Butterfly Wood and another north-east into the
// village, the round Georama area, a local map of its own (`GEORAMA_AREAS`) with the Withered Jurak and
// the Time Gate. Laid out our own way.
import { ellipse, leadsTo, named, path, rect, type TownMap } from "./shapes";

export const sindain: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    path("ground", [
      [40, 20],
      [520, 10],
      [790, 60],
      [800, 330],
      [640, 470],
      [440, 530],
      [40, 520],
    ]),
    // The railway, the station and the square before it.
    path(
      "thing",
      [
        [70, 0],
        [70, 540],
      ],
      6,
    ),
    named("Train station", rect("building", 82, 374, 100, 52, 4)),
    ellipse("ground", 250, 400, 24, 24),
    path(
      "ground",
      [
        [182, 400],
        [230, 400],
      ],
      20,
    ),
    // The way into the village, north-east, and the village itself.
    path(
      "ground",
      [
        [268, 388],
        [470, 296],
      ],
      22,
    ),
    leadsTo({ map: "sindain/georama", door: "entrance" }, ellipse("ground", 580, 190, 150, 150)),
    // The way to the wood, south-east.
    path(
      "ground",
      [
        [266, 418],
        [390, 530],
      ],
      22,
    ),
  ],
  labels: [
    { text: "Sindain (Georama area)", x: 580, y: 194 },
    { text: "To the Rainbow Butterfly Wood", x: 412, y: 512, anchor: "start" },
  ],
  doors: [
    { id: "station", at: [208, 400], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [456, 302],
      name: "Sindain (Georama area)",
      to: { map: "sindain/georama", door: "entrance" },
    },
    {
      id: "rainbow-butterfly-wood",
      at: [372, 508],
      name: "Rainbow Butterfly Wood",
      to: { map: "sindain/rainbow-butterfly-wood", door: "entrance" },
    },
  ],
  pins: [],
};
