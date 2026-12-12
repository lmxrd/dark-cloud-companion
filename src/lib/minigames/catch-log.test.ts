import { expect, test } from "vitest";
import { catchesToCsv } from "./catch-log";

test("one row a catch, oldest first, names as the game shows them and text quoted", () => {
  const stats = { flight: 12, strength: 6, resilience: 10, grip: 1, luck: 6 };
  const csv = catchesToCsv([
    { id: "b", at: 2, fishId: "gummy", centimeters: 30, fp: 12, rod: "bait", stats },
    {
      id: "a",
      at: 1,
      fishId: "nonky",
      centimeters: 42.5,
      fp: 57,
      rod: "bait",
      tackleId: "battan",
      spot: "palm-brinks:Lake",
      stats,
      notes: 'nearly snapped, "big" one',
    },
  ]);
  expect(csv.split("\n")).toEqual([
    "species,length_cm,fp,rod,tackle,flight,strength,resilience,grip,luck,place,notes",
    'Nonky,42.5,57,bait,Battan,12,6,10,1,6,Palm Brinks · Lake,"nearly snapped, ""big"" one"',
    "Gummy,30,12,bait,,12,6,10,1,6,,",
    "",
  ]);
});
