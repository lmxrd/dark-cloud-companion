// Balance Valley: a valley the player rebuilds by Georama, most of it the Georama area. The train
// station and its pond in the south-west, the Time Gate to Starlight Temple in the north and the way
// east to Starlight Canyon. Laid out our own way: only what the player can't move is drawn.
import { band, circle, ellipse, named, poly, rect, type TownMap } from "./shapes";

export const balanceValley: TownMap = {
  width: 820,
  height: 540,
  shapes: [
    poly("ground", [
      [60, 90],
      [360, 50],
      [700, 80],
      [780, 260],
      [720, 470],
      [400, 510],
      [80, 480],
      [30, 280],
    ]),
    named("Georama area", rect("ground", 220, 130, 380, 250, 24)),
    // The railway, the station and its pond.
    band("thing", 0, 450, 820, 520, 6),
    named("Train station", rect("building", 70, 400, 100, 42, 4)),
    ellipse("water", 100, 330, 54, 30),
    band("ground", 170, 412, 240, 372, 22),
    // The Time Gate, and the way to the canyon.
    band("ground", 410, 130, 410, 92, 18),
    circle("ground", 410, 76, 26),
    circle("thing", 410, 76, 12),
    band("ground", 600, 260, 820, 250, 26),
  ],
  labels: [
    { text: "Time Gate", x: 450, y: 80, anchor: "start" },
    { text: "To Starlight Canyon", x: 800, y: 228, anchor: "end" },
  ],
  doors: [
    { id: "station", at: [196, 404], name: "Train station", to: { map: "world" } },
    {
      id: "time-gate",
      at: [410, 76],
      name: "Time Gate",
      to: { map: "starlight-temple", door: "time-gate" },
    },
  ],
  pins: [{ kind: "fishing", id: "Station pond", at: [110, 330] }],
};
