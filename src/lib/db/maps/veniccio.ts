// Veniccio: a town on the sea the player rebuilds by Georama, the Georama area out in the ocean. A
// small beach in the south-east, the railway crossing it from the south to the east at an angle with
// the train station by it, a jetty from the beach to the Georama area and the way along the shore to
// Ocean's Roar Cave. Laid out our own way: only what the player can't move is drawn.
import { colored, leadsTo, named, path, rect, turn, type TownMap } from "./shapes";

export const veniccio: TownMap = {
  width: 720,
  height: 600,
  shapes: [
    rect("water", 0, 0, 720, 600, 0),
    // The beach.
    path("ground", [
      [380, 600],
      [720, 600],
      [720, 300],
      [650, 318],
      [580, 384],
      [520, 470],
      [440, 540],
    ]),
    leadsTo(
      { map: "veniccio/georama", door: "entrance" },
      named("Georama area", colored("teal", rect("water", 50, 50, 440, 370, 28))),
    ),
    // The jetty from the beach to the Georama area.
    path(
      "ground",
      [
        [560, 470],
        [480, 410],
      ],
      22,
    ),
    // The railway and the station.
    path(
      "thing",
      [
        [560, 600],
        [720, 440],
      ],
      6,
    ),
    named("Train station", turn(-45, rect("building", 555, 500, 100, 34, 4))),
  ],
  labels: [
    { text: "To Ocean's Roar Cave", x: 690, y: 345, anchor: "end" },
    { text: "Ocean", x: 270, y: 510 },
  ],
  doors: [
    { id: "station", at: [575, 470], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [484, 413],
      name: "Georama area",
      to: { map: "veniccio/georama", door: "entrance" },
    },
    {
      id: "oceans-roar-cave",
      at: [704, 330],
      name: "Ocean's Roar Cave",
      to: { map: "veniccio/oceans-roar-cave", door: "entrance" },
    },
  ],
  pins: [{ kind: "fishing", id: "Ocean", at: [470, 560] }],
};
