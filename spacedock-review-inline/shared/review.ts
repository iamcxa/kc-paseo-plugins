import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** A share address on a Spacedock Review deployment: `https://<host>/r/<shareId>`. */
export const SHARE_URL_PATTERN = /https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/r\/[A-Za-z0-9_-]{1,128}/g;

export function findShareUrls(text: string): string[] {
  return [...new Set(text.match(SHARE_URL_PATTERN) ?? [])];
}

export function isShareUrl(value: string): boolean {
  return /^https:\/\/[A-Za-z0-9.-]+(?::\d+)?\/r\/[A-Za-z0-9_-]{1,128}$/.test(value);
}

const comment = z.object({
  id: z.string().nullable(),
  author: z.string(),
  authorKind: z.enum(["person", "agent", "owner", "unknown"]),
  body: z.string(),
  quote: z.string().nullable(),
  receivedAt: z.string().nullable(),
  earlierVersion: z.boolean(),
  mine: z.boolean(),
});
export type ReviewComment = z.output<typeof comment>;

const decision = z.object({
  decision: z.string(),
  reason: z.string().nullable(),
  by: z.string().nullable(),
  at: z.string().nullable(),
});

export const reviewSnapshot = z.object({
  shareUrl: z.string(),
  briefingId: z.string(),
  version: z.number(),
  question: z.string().nullable(),
  publishedAt: z.string().nullable(),
  documentName: z.string(),
  mediaType: z.string(),
  document: z.string(),
  reviewerName: z.string(),
  /** True when this daemon's paired device published the Briefing and can list every comment. */
  publisherAccess: z.boolean(),
  /** Where the comment list came from. */
  commentSource: z.enum(["publisher", "session"]),
  comments: z.array(comment),
  decision: decision.nullable(),
  fetchedAt: z.string(),
});
export type ReviewSnapshot = z.output<typeof reviewSnapshot>;

export const openReviewRpc = defineRpc({
  name: "review.open",
  input: z.object({ shareUrl: z.string() }),
  output: reviewSnapshot,
});

export const commentRpc = defineRpc({
  name: "review.comment",
  input: z.object({
    shareUrl: z.string(),
    briefingId: z.string(),
    quote: z.string(),
    body: z.string(),
    /** Self-declared reviewer name. Empty keeps the Room's anonymous label. */
    name: z.string(),
  }),
  output: z.object({ resultId: z.string(), as: z.string() }),
});

export const publishRpc = defineRpc({
  name: "review.publish",
  input: z.object({ path: z.string(), question: z.string().optional() }),
  output: z.object({ shareUrl: z.string(), briefingId: z.string().nullable() }),
});
