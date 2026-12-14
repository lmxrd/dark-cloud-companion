import { describe, expect, it } from "vitest";
import { moveOldKeys } from "./names";

/** A Storage over a Map, in its keys' order. */
function memory(entries: Record<string, string>): Storage {
  const m = new Map(Object.entries(entries));
  return {
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
  };
}
const contents = (s: Storage) =>
  Object.fromEntries(
    Array.from({ length: s.length }, (_, i) => s.key(i)!).map((k) => [k, s.getItem(k)]),
  );

describe("moveOldKeys", () => {
  it("moves every dcc: key to its gw: name and leaves the rest", () => {
    const s = memory({
      "dcc:state": "S",
      "dcc:state:backup-1": "B",
      "dcc:install-dismissed": "1",
      theme: "dark",
    });
    moveOldKeys(s, 5);
    expect(contents(s)).toEqual({
      "gw:state": "S",
      "gw:state:backup-1": "B",
      "gw:install-dismissed": "1",
      theme: "dark",
    });
  });

  it("never writes over a gw: key: an old state becomes a backup, anything else stays", () => {
    const s = memory({ "gw:state": "new", "dcc:state": "old", "gw:views": "2", "dcc:views": "1" });
    moveOldKeys(s, 7);
    expect(contents(s)).toEqual({
      "gw:state": "new",
      "gw:state:backup-7": "old",
      "gw:views": "2",
      "dcc:views": "1",
    });
  });

  it("runs from its own source, as the layout runs it", () => {
    const s = memory({ "dcc:state": "S" });
    new Function("s", `(${moveOldKeys.toString()})(s)`)(s);
    expect(contents(s)).toEqual({ "gw:state": "S" });
  });
});
