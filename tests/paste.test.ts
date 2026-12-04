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

describe("parsePasted (Muse export format)", () => {
  it("drops 'No note recorded' and picks up the creator handle", () => {
    const [e] = parsePasted("https://www.instagram.com/reel/DgfO-CLzuNY/ | No note recorded · Reel by @designby_san · Portfolio site as a virtual shelf · Topic: packaging");
    expect(e.note).toBe("Reel by @designby_san · Portfolio site as a virtual shelf · Topic: packaging");
    expect(e.creatorHandle).toBe("designby_san");
  });
});
