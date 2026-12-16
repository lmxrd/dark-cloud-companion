// Veniccio: a town by the sea the player rebuilds by Georama, most of it the Georama area. The train
// station in the north-west, the ocean along the south, the Cave of Ancient Murals in the east, the
// Time Gate to Luna Lab in the north and the way west to Ocean's Roar Cave. Laid out our own way: only
// what the player can't move is drawn.
import { ellipse, leadsTo, named, path, rect, type TownMap } from "./shapes";

export const veniccio: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    rect("water", 0, 0, 820, 540, 0),
    path("ground", [
      [0, 30],
      [820, 30],
      [820, 380],
      [640, 420],
      [420, 400],
      [200, 430],
      [0, 400],
    ]),
    leadsTo(
      { map: "veniccio/georama", door: "entrance" },
      named("Georama area", rect("ground", 210, 120, 360, 240, 24)),
    ),
    // The railway and the station.
    path(
      "thing",
      [
        [0, 40],
        [820, 40],
      ],
      6,
    ),
    named("Train station", rect("building", 60, 60, 100, 42, 4)),
    path(
      "ground",
      [
        [110, 102],
        [220, 150],
      ],
      22,
    ),
    // The Cave of Ancient Murals.
    named("Cave of Ancient Murals", rect("building", 630, 160, 150, 120, 30)),
    ellipse("water", 705, 240, 44, 22),
    path(
      "ground",
      [
        [570, 220],
        [630, 220],
      ],
      18,
    ),
    // The way to the cave by the sea.
    path(
      "ground",
      [
        [210, 300],
        [0, 330],
      ],
      26,
    ),
  ],
  labels: [
    { text: "To Ocean's Roar Cave", x: 16, y: 300, anchor: "start" },
    { text: "Ocean", x: 410, y: 480 },
  ],
  doors: [
    { id: "station", at: [180, 120], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [222, 152],
      name: "Georama area",
      to: { map: "veniccio/georama", door: "entrance" },
    },
    {
      id: "oceans-roar-cave",
      at: [24, 327],
      name: "Ocean's Roar Cave",
      to: { map: "veniccio/oceans-roar-cave", door: "entrance" },
    },
  ],
  pins: [
    { kind: "fishing", id: "Ocean", at: [520, 440] },
    { kind: "fishing", id: "Cave of Ancient Murals", at: [740, 240] },
  ],
};
