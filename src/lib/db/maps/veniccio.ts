// Veniccio: a town by the sea the player rebuilds by Georama, most of it the Georama area. The train
// station in the north-west, the ocean along the south, the Cave of Ancient Murals in the east, the
// Time Gate to Luna Lab in the north and the way west to Ocean's Roar Cave. Laid out our own way: only
// what the player can't move is drawn.
import { band, circle, ellipse, named, poly, rect, type TownMap } from "./shapes";

export const veniccio: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    rect("water", 0, 0, 820, 540, 0),
    poly("ground", [
      [0, 30],
      [820, 30],
      [820, 380],
      [640, 420],
      [420, 400],
      [200, 430],
      [0, 400],
    ]),
    named("Georama area", rect("ground", 210, 120, 360, 240, 24)),
    // The railway and the station.
    band("thing", 0, 40, 820, 40, 6),
    named("Train station", rect("building", 60, 60, 100, 42, 4)),
    band("ground", 110, 102, 220, 150, 22),
    // The Cave of Ancient Murals.
    named("Cave of Ancient Murals", rect("building", 630, 160, 150, 120, 30)),
    ellipse("water", 705, 240, 44, 22),
    band("ground", 570, 220, 630, 220, 18),
    // The Time Gate, and the way to the cave by the sea.
    band("ground", 390, 120, 390, 96, 18),
    circle("ground", 390, 80, 24),
    circle("thing", 390, 80, 12),
    band("ground", 210, 300, 0, 330, 26),
  ],
  labels: [
    { text: "Time Gate", x: 426, y: 84, anchor: "start" },
    { text: "To Ocean's Roar Cave", x: 16, y: 300, anchor: "start" },
    { text: "Ocean", x: 410, y: 480 },
  ],
  doors: [
    { id: "station", at: [180, 120], name: "Train station", to: { map: "world" } },
    {
      id: "time-gate",
      at: [390, 80],
      name: "Time Gate",
      to: { map: "luna-lab", door: "time-gate" },
    },
  ],
  pins: [
    { kind: "fishing", id: "Ocean", at: [520, 440] },
    { kind: "fishing", id: "Cave of Ancient Murals", at: [740, 240] },
  ],
};
