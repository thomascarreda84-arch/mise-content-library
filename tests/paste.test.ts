import { describe, expect, it } from "vitest";
import { parsePasted } from "@/lib/ingest/paste";

describe("parsePasted", () => {
  it("keeps a note per line and dedupes", () => {
    const r = parsePasted(
      [
        "https://www.instagram.com/reel/AAA111/ | premium mismatch hook, use for MIRA pricing",
        "2. https://www.instagram.com/p/BBB222/ — carousel: before/after proof",
        "https://www.instagram.com/reel/AAA111/",
        "random line without link",
      ].join("\n"),
    );
    expect(r).toEqual([
      { url: "https://www.instagram.com/reel/AAA111/", note: "premium mismatch hook, use for MIRA pricing" },
      { url: "https://www.instagram.com/p/BBB222/", note: "carousel: before/after proof" },
    ]);
  });
  it("adds the shared note to every link", () => {
    const r = parsePasted("https://www.instagram.com/reel/CCC333/\nhttps://www.instagram.com/reel/DDD444/ | salon", "from Muse");
    expect(r.map((e) => e.note)).toEqual(["from Muse", "salon\nfrom Muse"]);
  });
});
