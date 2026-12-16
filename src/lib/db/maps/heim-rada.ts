// Heim Rada: the miners' town under Mount Gundor, which the player rebuilds by Georama, most of it the
// Georama area. The train station in the south, the hot springs and the geyser in the east, the Time
// Gate to Gundorada Workshop in the west and the way north up Mount Gundor. Laid out our own way: only
// what the player can't move is drawn.
import { ellipse, leadsTo, named, path, rect, type TownMap } from "./shapes";

export const heimRada: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    path("ground", [
      [80, 70],
      [320, 30],
      [520, 30],
      [760, 90],
      [790, 330],
      [700, 490],
      [380, 520],
      [70, 470],
      [40, 250],
    ]),
    leadsTo(
      { map: "heim-rada/georama", door: "entrance" },
      named("Georama area", rect("ground", 220, 130, 340, 250, 24)),
    ),
    // The railway and the station.
    path(
      "thing",
      [
        [0, 510],
        [820, 510],
      ],
      6,
    ),
    named("Train station", rect("building", 340, 440, 110, 42, 4)),
    path(
      "ground",
      [
        [395, 440],
        [395, 380],
      ],
      22,
    ),
    // The hot springs and the geyser.
    named("Hot springs", ellipse("water", 670, 250, 56, 56)),
    ellipse("thing", 690, 390, 16, 16),
    path(
      "ground",
      [
        [560, 250],
        [614, 250],
      ],
      18,
    ),
    // The way up the mountain.
    path(
      "ground",
      [
        [390, 130],
        [400, 0],
      ],
      26,
    ),
  ],
  labels: [
    { text: "Geyser", x: 690, y: 426 },
    { text: "To Mount Gundor", x: 420, y: 24, anchor: "start" },
  ],
  doors: [
    { id: "station", at: [395, 420], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [395, 392],
      name: "Georama area",
      to: { map: "heim-rada/georama", door: "entrance" },
    },
    {
      id: "mount-gundor",
      at: [399, 18],
      name: "Mount Gundor",
      to: { map: "heim-rada/mount-gundor", door: "entrance" },
    },
  ],
  pins: [{ kind: "fishing", id: "Hot springs", at: [680, 260] }],
};
