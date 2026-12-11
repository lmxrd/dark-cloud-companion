import { describe, expect, test } from "vitest";
import { activeOrder, guideEntries, movedCollection, movedGuide, type GuideOrder } from "./order";
import { MAIN_GUIDE_ID, type Guide } from "../types";

const guide = (id: string, collection?: string): Guide => ({
  id,
  title: id,
  kind: "custom",
  steps: [],
  ...(collection ? { collection: { id: collection, name: collection } } : {}),
});
/** The entries of My guides by name: a collection by its id, the walkthrough as "main". */
const listed = (o: GuideOrder) =>
  guideEntries(o).map((e) => (e === MAIN_GUIDE_ID ? e : (e.collection?.id ?? e.guides[0].id)));
const ids = (o: GuideOrder) => o.guides.map((g) => g.id);

// A collection whose plans are not next to each other in the profile, as after saving one plan
// between two of them.
const guides = [guide("a"), guide("x1", "x"), guide("b"), guide("x2", "x"), guide("c")];
const order: GuideOrder = { guides };

describe("the order of a profile's guides", () => {
  test("the walkthrough is first until it is moved, and a collection's plans are kept together", () => {
    expect(listed(order)).toEqual([MAIN_GUIDE_ID, "a", "x", "b", "c"]);
    expect(listed({ guides: [] })).toEqual([MAIN_GUIDE_ID]);
  });

  test("the dashboard has the switched-on guides as they are listed", () => {
    // The order they were switched on in does not matter, nor ids that are no guide of the profile.
    expect(activeOrder(order, ["c", "gone", "x2", MAIN_GUIDE_ID, "a"])).toEqual([
      MAIN_GUIDE_ID,
      "a",
      "x2",
      "c",
    ]);
    expect(activeOrder(order, ["b"])).toEqual(["b"]);
    expect(
      activeOrder({ guides, walkthroughAfter: ["x1"] }, [MAIN_GUIDE_ID, "b", "a", "x1"]),
    ).toEqual(["a", "x1", MAIN_GUIDE_ID, "b"]);
  });

  test("a guide of its own moves past a whole collection", () => {
    const down = movedGuide(order, "a", 1);
    expect(listed(down)).toEqual([MAIN_GUIDE_ID, "x", "a", "b", "c"]);
    expect(ids(down)).toEqual(["x1", "x2", "a", "b", "c"]);
    expect(listed(movedGuide(order, "b", -1))).toEqual([MAIN_GUIDE_ID, "a", "b", "x", "c"]);
  });

  test("a collection's plan moves among that collection's plans only", () => {
    expect(ids(movedGuide(order, "x1", 1))).toEqual(["a", "x2", "x1", "b", "c"]);
    expect(movedGuide(order, "x1", -1)).toBe(order);
    expect(movedGuide(order, "x2", 1)).toBe(order);
    // The walkthrough stays where it is when the plan it comes after changes places.
    const after = { guides, walkthroughAfter: ["a", "x1", "x2"] };
    expect(listed(movedGuide(after, "x2", -1))).toEqual(["a", "x", MAIN_GUIDE_ID, "b", "c"]);
  });

  test("a collection moves as one", () => {
    expect(listed(movedCollection(order, "x", 1))).toEqual([MAIN_GUIDE_ID, "a", "b", "x", "c"]);
    expect(listed(movedCollection(order, "x", -1))).toEqual([MAIN_GUIDE_ID, "x", "a", "b", "c"]);
  });

  test("the walkthrough moves like any entry, and the others move past it", () => {
    let o = movedGuide(order, MAIN_GUIDE_ID, 1);
    expect(listed(o)).toEqual(["a", MAIN_GUIDE_ID, "x", "b", "c"]);
    o = movedGuide(o, MAIN_GUIDE_ID, 1);
    expect(listed(o)).toEqual(["a", "x", MAIN_GUIDE_ID, "b", "c"]);
    expect(o.walkthroughAfter).toEqual(["a", "x1", "x2"]);
    // A guide moving up past it, and a collection moving down past it.
    expect(listed(movedGuide(o, "b", -1))).toEqual(["a", "x", "b", MAIN_GUIDE_ID, "c"]);
    expect(listed(movedCollection(o, "x", 1))).toEqual(["a", MAIN_GUIDE_ID, "x", "b", "c"]);
    expect(listed(movedGuide(o, MAIN_GUIDE_ID, -1))).toEqual(["a", MAIN_GUIDE_ID, "x", "b", "c"]);
    // To the very end and no further.
    o = movedGuide(movedGuide(o, MAIN_GUIDE_ID, 1), MAIN_GUIDE_ID, 1);
    expect(listed(o)).toEqual(["a", "x", "b", "c", MAIN_GUIDE_ID]);
    expect(movedGuide(o, MAIN_GUIDE_ID, 1)).toBe(o);
    expect(movedGuide(order, MAIN_GUIDE_ID, -1)).toBe(order);
  });

  test("deleting and adding guides never moves the walkthrough past one that is left", () => {
    const o: GuideOrder = { guides, walkthroughAfter: ["a", "x1", "x2"] };
    const without = (...gone: string[]) => ({
      ...o,
      guides: guides.filter((g) => !gone.includes(g.id)),
    });
    // The entry right before it is deleted: it comes after the one before that.
    expect(listed(without("x1", "x2"))).toEqual(["a", MAIN_GUIDE_ID, "b", "c"]);
    expect(listed(without("a"))).toEqual(["x", MAIN_GUIDE_ID, "b", "c"]);
    expect(listed(without("a", "x1", "x2"))).toEqual([MAIN_GUIDE_ID, "b", "c"]);
    // A guide saved later is listed last, after it.
    expect(listed({ ...o, guides: [...guides, guide("new")] })).toEqual([
      "a",
      "x",
      MAIN_GUIDE_ID,
      "b",
      "c",
      "new",
    ]);
  });

  test("nothing moves past the ends, and an unknown id changes nothing", () => {
    expect(movedGuide(order, "c", 1)).toBe(order);
    expect(movedGuide(order, "nope", 1)).toBe(order);
    expect(movedCollection(order, "nope", 1)).toBe(order);
    // The first of the profile's own guides moves above the walkthrough.
    expect(listed(movedGuide(order, "a", -1))).toEqual(["a", MAIN_GUIDE_ID, "x", "b", "c"]);
  });

  test("moving keeps every guide", () => {
    for (const id of [...guides.map((g) => g.id), MAIN_GUIDE_ID])
      for (const by of [-1, 1] as const)
        expect(ids(movedGuide(order, id, by)).sort()).toEqual(ids(order).sort());
  });
});
