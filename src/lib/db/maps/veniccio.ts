// Veniccio: a town by the sea the player rebuilds by Georama, most of it the Georama area. The railway
// along the east with the train station by it in the north-east, the ocean along the west, the Cave of
// Ancient Murals in the south and the way north to Ocean's Roar Cave. Laid out our own way: only what
// the player can't move is drawn.
import { ellipse, leadsTo, named, path, rect, type TownMap } from "./shapes";

export const veniccio: TownMap = {
  width: 540,
  height: 820,
  shapes: [
    rect("water", 0, 0, 540, 820, 0),
    path("ground", [
      [510, 0],
      [510, 820],
      [160, 820],
      [120, 640],
      [140, 420],
      [110, 200],
      [140, 0],
    ]),
    leadsTo(
      { map: "veniccio/georama", door: "entrance" },
      named("Georama area", rect("ground", 180, 210, 240, 360, 24)),
    ),
    // The railway and the station.
    path(
      "thing",
      [
        [500, 0],
        [500, 820],
      ],
      6,
    ),
    named("Train station", rect("building", 376, 89, 100, 42, 4)),
    path(
      "ground",
      [
        [420, 131],
        [390, 220],
      ],
      22,
    ),
    // The Cave of Ancient Murals.
    named("Cave of Ancient Murals", rect("building", 260, 630, 120, 150, 30)),
    ellipse("water", 320, 748, 36, 16),
    path(
      "ground",
      [
        [320, 570],
        [320, 630],
      ],
      18,
    ),
    // The way to the cave by the sea.
    path(
      "ground",
      [
        [240, 210],
        [210, 0],
      ],
      26,
    ),
  ],
  labels: [
    { text: "To Ocean's Roar Cave", x: 236, y: 30, anchor: "start" },
    { text: "Ocean", x: 60, y: 410 },
  ],
  doors: [
    { id: "station", at: [420, 180], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [388, 222],
      name: "Georama area",
      to: { map: "veniccio/georama", door: "entrance" },
    },
    {
      id: "oceans-roar-cave",
      at: [213, 24],
      name: "Ocean's Roar Cave",
      to: { map: "veniccio/oceans-roar-cave", door: "entrance" },
    },
  ],
  pins: [
    { kind: "fishing", id: "Ocean", at: [100, 520] },
    { kind: "fishing", id: "Cave of Ancient Murals", at: [356, 748] },
  ],
};
