import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { buildEmbeddingText, contentHash } from "@/lib/embedding-text";
import { normalizeValue, validateLabel } from "@/lib/taxonomy";

describe("taxonomy", () => {
  it("normalizes values to snake_case", () => {
    expect(normalizeValue("Before / After!")).toBe("before_after");
    expect(normalizeValue("Crème Brûlée")).toBe("creme_brulee");
  });
  it("accepts known values on closed dimensions and re-files unknown ones as tags", () => {
    expect(validateLabel("hook_type", "Premium Mismatch")).toEqual({ dimension: "hook_type", value: "premium_mismatch" });
    expect(validateLabel("hook_type", "weird new hook")).toEqual({ dimension: "tag", value: "hook_type:weird_new_hook" });
    expect(validateLabel("topic", "Salon Pricing")).toEqual({ dimension: "topic", value: "salon_pricing" });
    expect(validateLabel("nonsense", "x")).toBeNull();
  });
});

describe("csv", () => {
  it("escapes quotes, commas, newlines and blocks formula injection", () => {
    const out = toCsv([{ a: 'He said "hi", ok', b: "=HYPERLINK(1)", c: ["x", "y"], d: null }], ["a", "b", "c", "d"]);
    expect(out).toBe('a,b,c,d\r\n"He said ""hi"", ok",\'=HYPERLINK(1),x; y,\r\n');
  });
});

describe("embedding text", () => {
  it("uses only approved labels and lawful fields, in slide order", () => {
    const t = buildEmbeddingText({
      title: "T",
      user_note: "my note",
      labels: [
        { dimension: "hook_type", value: "pov", review_state: "approved" },
        { dimension: "cta", value: "secret_pending", review_state: "pending" },
      ],
      transcripts: [],
      ocr: [{ position: 1, text: "second" }, { position: 0, text: "first" }],
    });
    expect(t).toContain("hook type: pov");
    expect(t).not.toContain("secret_pending");
    expect(t.indexOf("(1) first")).toBeLessThan(t.indexOf("(2) second"));
    expect(contentHash(t)).toHaveLength(32);
  });
});
