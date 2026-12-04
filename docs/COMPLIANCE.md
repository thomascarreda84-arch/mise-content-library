# How MISE stays within Instagram's rules

MISE is a **link + embed library with AI over material you're authorized to use**. It is deliberately *not*
"connect Instagram and auto-analyze my saves", because no sanctioned way to do that exists.

## Facts this design rests on (checked 2026-12-04)

1. **There is no API for your Saved list.** The only official route is Meta's *Export your information* file
   (Accounts Center → Your information and permissions → Export your information → Saved). MISE imports that file.
2. **oEmbed / embeds are display-only.** Meta's Instagram oEmbed docs: the endpoint "is only meant to be used for
   embedding Instagram content in websites and apps," and using its metadata or content "(or their derivations) for any
   purpose other than providing a front-end view … is strictly prohibited", including "consuming, manipulating,
   extracting, or persisting the metadata and content". (Since June 2026 oEmbed works without a token; the rules are unchanged.)
3. **Scraping is prohibited** by Instagram's terms, logged in or not.

## What the code does about it

| Rule | Where it's enforced |
|---|---|
| Embeds rendered only in your browser at view time via Instagram's `embed.js`; nothing from the embed is read or stored | `src/components/item/OfficialEmbed.tsx` |
| The only thing recorded from an embed is **whether it rendered** (`availability`), to create tombstones | `OfficialEmbed` → `PATCH /api/items/:id` |
| No oEmbed API calls anywhere in the codebase; no thumbnails/captions persisted from Instagram | grep for `oembed`: none |
| Grid cards show your notes/labels or **your own uploads**, never Instagram thumbnails | `ItemCard.tsx`, `search.ts` |
| AI only receives: your notes, captions/comments **you** supplied (typed or from your own export), and uploads you attested rights to | `src/lib/evidence.ts` (`decideEvidence`), `handlers.ts` (`attestedAssets` filters on `rights_attested_at`) |
| Link-only items are marked `evidence_status = incomplete` and the UI asks for a note, tags or an upload | `decideEvidence().prompts`, item page |
| Carousels are never judged from the cover: OCR runs on every uploaded slide in order; one image ≠ complete | `analyzeSlides`, `decideEvidence` |
| AI labels are `pending` until you approve them; only approved/user labels affect filters, full-text and embeddings | `labels.review_state`, label trigger, `buildEmbeddingText` |
| No scraping, no session automation, no downloading of others' media | No such code exists; uploads come only from your device |
| Private/deleted/embeds-off posts become tombstones that keep your notes and labels | `tombstoned_at`, `availability` |

## Your responsibilities as the user

- Only tick "I have the right to have this media analyzed" for your own content, content you have the creator's
  permission for, or licensed content.
- Keep the library private. A public/multi-tenant launch needs a copyright complaint/removal process and upload attestation terms.
