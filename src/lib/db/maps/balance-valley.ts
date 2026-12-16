// Balance Valley: a valley the player rebuilds by Georama, most of it the Georama area. The train
// station and its pond in the south-west, the Time Gate to Starlight Temple in the north and the way
// east to Starlight Canyon. Laid out our own way: only what the player can't move is drawn.
import { ellipse, leadsTo, named, path, rect, type TownMap } from "./shapes";

export const balanceValley: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    path("ground", [
      [60, 90],
      [360, 50],
      [700, 80],
      [780, 260],
      [720, 470],
      [400, 510],
      [80, 480],
      [30, 280],
    ]),
    leadsTo(
      { map: "balance-valley/georama", door: "entrance" },
      named("Georama area", rect("ground", 220, 130, 380, 250, 24)),
    ),
    // The railway, the station and its pond.
    path(
      "thing",
      [
        [0, 450],
        [820, 520],
      ],
      6,
    ),
    named("Train station", rect("building", 70, 400, 100, 42, 4)),
    ellipse("water", 100, 330, 54, 30),
    path(
      "ground",
      [
        [170, 412],
        [240, 372],
      ],
      22,
    ),
    // The way to the canyon.
    path(
      "ground",
      [
        [600, 260],
        [820, 250],
      ],
      26,
    ),
  ],
  labels: [{ text: "To Starlight Canyon", x: 800, y: 228, anchor: "end" }],
  doors: [
    { id: "station", at: [196, 404], name: "Train station", to: { map: "world" } },
    {
      id: "georama",
      at: [252, 366],
      name: "Georama area",
      to: { map: "balance-valley/georama", door: "entrance" },
    },
    {
      id: "starlight-canyon",
      at: [790, 251],
      name: "Starlight Canyon",
      to: { map: "balance-valley/starlight-canyon", door: "entrance" },
    },
  ],
  pins: [{ kind: "fishing", id: "Station pond", at: [110, 330] }],
};
