import { describe, expect, it } from "vitest";
import { extractUrls, formatFromKind, parseLink } from "@/lib/ingest/url";

describe("parseLink", () => {
  it("extracts shortcode from post, reel, reels, tv and strips tracking", () => {
    expect(parseLink("https://www.instagram.com/p/CxABC123def/?igsh=xyz&utm_source=ig")).toMatchObject({
      platform: "instagram", shortcode: "CxABC123def", mediaKind: "post", url: "https://www.instagram.com/p/CxABC123def/",
    });
    expect(parseLink("instagram.com/reel/CyREEL_9-x")).toMatchObject({ shortcode: "CyREEL_9-x", mediaKind: "reel" });
    expect(parseLink("https://www.instagram.com/reels/CyREEL99/")?.url).toBe("https://www.instagram.com/reel/CyREEL99/");
    expect(parseLink("https://m.instagram.com/tv/CzTV12345/")).toMatchObject({ mediaKind: "tv" });
  });
  it("captures the handle only when it is in the URL path", () => {
    expect(parseLink("https://www.instagram.com/some.creator/p/CxABC123def/")).toMatchObject({ creatorHandle: "some.creator", shortcode: "CxABC123def" });
    expect(parseLink("https://www.instagram.com/p/CxABC123def/")?.creatorHandle).toBeNull();
  });
  it("same post via different URLs dedupes to one shortcode", () => {
    const a = parseLink("https://www.instagram.com/p/CxABC123def/?igsh=1");
    const b = parseLink("https://instagram.com/someone/p/CxABC123def");
    expect(a?.shortcode).toBe(b?.shortcode);
  });
  it("rejects profiles and garbage", () => {
    expect(parseLink("https://www.instagram.com/some.creator/")).toBeNull();
    expect(parseLink("not a url at all")).toBeNull();
    expect(parseLink("")).toBeNull();
  });
  it("supports tiktok and generic links", () => {
    expect(parseLink("https://www.tiktok.com/@maker/video/7234567890123456789?is_from_webapp=1")).toMatchObject({ platform: "tiktok", shortcode: "7234567890123456789", creatorHandle: "maker" });
    expect(parseLink("https://example.com/a?utm_source=x&id=2#top")).toMatchObject({ platform: "other", url: "https://example.com/a?id=2" });
  });
  it("maps URL kinds to formats without guessing carousels", () => {
    expect(formatFromKind("reel")).toBe("reel");
    expect(formatFromKind("post")).toBe("unknown");
  });
});

describe("extractUrls", () => {
  it("pulls links out of SMS/email text", () => {
    const text = "look at this https://www.instagram.com/reel/CyREEL99/, and instagram.com/p/CxABC123def. thanks!";
    expect(extractUrls(text)).toEqual(["https://www.instagram.com/reel/CyREEL99/", "instagram.com/p/CxABC123def"]);
  });
});
