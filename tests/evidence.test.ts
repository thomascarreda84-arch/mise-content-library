import { describe, expect, it } from "vitest";
import { decideEvidence, type EvidenceInput } from "@/lib/evidence";

const base: EvidenceInput = { format: "unknown", user_note: null, caption: null, comments_text: null, assets: [], ocrCount: 0, transcriptCount: 0 };
const now = new Date().toISOString();

describe("decideEvidence (compliance gate)", () => {
  it("link-only item: no AI derivation, evidence incomplete, asks for note/upload", () => {
    const d = decideEvidence(base);
    expect(d.rightsBasis).toBe("link_only");
    expect(d.evidenceStatus).toBe("incomplete");
    expect(d.allowed).toEqual({ analyzeSlides: false, analyzeVideo: false, label: false, embed: false });
    expect(d.prompts[0]).toMatch(/has not seen this post/);
  });
  it("a short note allows embedding the user's own words but not AI labeling", () => {
    const d = decideEvidence({ ...base, user_note: "hook idea" });
    expect(d.allowed.embed).toBe(true);
    expect(d.allowed.label).toBe(false);
    expect(d.evidenceStatus).toBe("incomplete");
  });
  it("a substantial note or supplied caption allows labeling", () => {
    expect(decideEvidence({ ...base, user_note: "Premium mismatch hook on slide one, before/after proof" }).allowed.label).toBe(true);
    const d = decideEvidence({ ...base, caption: "caption the user pasted" });
    expect(d.rightsBasis).toBe("user_text");
    expect(d.evidenceStatus).toBe("partial");
  });
  it("uploads WITHOUT rights attestation are never analyzed", () => {
    const d = decideEvidence({ ...base, format: "carousel", assets: [{ kind: "slide", rights_attested_at: null }, { kind: "slide", rights_attested_at: null }] });
    expect(d.allowed.analyzeSlides).toBe(false);
    expect(d.rightsBasis).toBe("link_only");
  });
  it("attested carousel is partial until every slide is OCR'd, then complete", () => {
    const assets = [0, 1, 2].map(() => ({ kind: "slide", rights_attested_at: now }));
    expect(decideEvidence({ ...base, format: "carousel", assets, ocrCount: 2 }).evidenceStatus).toBe("partial");
    const done = decideEvidence({ ...base, format: "carousel", assets, ocrCount: 3 });
    expect(done.evidenceStatus).toBe("complete");
    expect(done.rightsBasis).toBe("user_upload");
  });
  it("a carousel judged from a single image is never 'complete'", () => {
    const d = decideEvidence({ ...base, format: "carousel", assets: [{ kind: "image", rights_attested_at: now }], ocrCount: 1 });
    expect(d.evidenceStatus).toBe("partial");
    expect(d.prompts.join(" ")).toMatch(/every slide/);
  });
  it("attested video needs a transcript to be complete", () => {
    const assets = [{ kind: "video", rights_attested_at: now }];
    expect(decideEvidence({ ...base, format: "reel", assets }).evidenceStatus).toBe("partial");
    expect(decideEvidence({ ...base, format: "reel", assets, transcriptCount: 1 }).evidenceStatus).toBe("complete");
  });
});
