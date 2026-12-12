import { describe, expect, it } from "vitest";
import { chapterPath, parseChapterPath } from "./route";

const isChapter = (id: string) => ["1", "3"].includes(id);

describe("tracking routes", () => {
  it("reads the chapter from the path", () => {
    expect(parseChapterPath("/", isChapter)).toBeNull();
    expect(parseChapterPath("/chapters", isChapter)).toBeNull();
    expect(parseChapterPath("/chapters/3", isChapter)).toBe("3");
    expect(parseChapterPath("/chapters/3/", isChapter)).toBe("3");
  });

  it("ignores unknown chapters", () => {
    expect(parseChapterPath("/chapters/9", isChapter)).toBeNull();
  });

  it("round-trips", () => {
    for (const c of [null, "1", "3"]) expect(parseChapterPath(chapterPath(c), isChapter)).toBe(c);
  });
});
