import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseInstagramExport } from "@/lib/ingest/instagram-export";

const fx = (f: string) => readFileSync(path.join(__dirname, "fixtures", f), "utf8");

describe("parseInstagramExport", () => {
  it("parses saved_posts.json, dedupes and keeps earliest save + creator", () => {
    const r = parseInstagramExport(fx("saved_posts.json"));
    expect(r).toHaveLength(2);
    const first = r.find((x) => x.url.includes("CxSAMPLE01a"))!;
    expect(first.creatorHandle).toBe("sample_creator_one");
    expect(first.savedAt).toBe(new Date(1733300000 * 1000).toISOString());
  });
  it("parses saved_collections.json and attaches the collection name", () => {
    const r = parseInstagramExport(fx("saved_collections.json"));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ collection: "Pricing ideas", creatorHandle: "sample_creator_three" });
  });
  it("parses the HTML export including caption and date when present", () => {
    const r = parseInstagramExport(fx("saved_posts.html"));
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ creatorHandle: "sample_html_creator" });
    expect(r[0].caption).toContain("sample caption");
    expect(r[0].savedAt).toMatch(/^2024-12-0[23]/);
  });
  it("parses a DM thread from the messages export (posts sent to yourself)", () => {
    const r = parseInstagramExport(fx("message_1.json"));
    expect(r).toHaveLength(2);
    const reel = r.find((x) => x.url.includes("DmSAMPLE01"))!;
    expect(reel).toMatchObject({ creatorHandle: "sample_dm_creator", savedAt: new Date(1764800000000).toISOString() });
    expect(reel.caption).toBe("Why I raised my prices — sample caption");
  });
  it("accepts a plain list of links", () => {
    const r = parseInstagramExport("https://www.instagram.com/p/AAAAA1/\nhttps://www.instagram.com/reel/BBBBB2/\nnope");
    expect(r.map((x) => x.url)).toHaveLength(2);
  });
  it("survives malformed JSON", () => {
    expect(parseInstagramExport("{ not json")).toEqual([]);
  });
});
