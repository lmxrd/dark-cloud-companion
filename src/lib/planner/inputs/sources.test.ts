import { describe, expect, test } from "vitest";
import { LATE_RECRUIT_CHAPTER, soldIn, synthSourceByName } from "./sources";

describe("soldIn", () => {
  const dark = synthSourceByName.get("Dark Coin")!;
  const durable = synthSourceByName.get("Indestructible Coin")!;
  const poison = synthSourceByName.get("Poison Coin")!;

  test("Woody Tailor's Dark and Indestructible Coins are sold only until Donny is recruited", () => {
    expect(dark.untilRecruit).toBe("donny");
    expect(durable.untilRecruit).toBe("donny");
    expect(poison.untilRecruit).toBeUndefined();
  });

  test("by default they are never bought: Donny is taken to be recruited as soon as he can be", () => {
    for (let c = 1; c <= 8; c++) {
      expect(soldIn(dark, c)).toBe(false);
      expect(soldIn(durable, c)).toBe(false);
    }
  });

  test("recruiting Donny late, they are bought from when sold to chapter 4", () => {
    expect(LATE_RECRUIT_CHAPTER).toBe(4);
    expect([1, 2, 3, 4, 5, 8].map((c) => soldIn(dark, c, true))).toEqual([
      false,
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  test("other coins are bought once sold, as before", () => {
    expect(soldIn(poison, 7)).toBe(false);
    expect(soldIn(poison, 8)).toBe(true);
  });
});
