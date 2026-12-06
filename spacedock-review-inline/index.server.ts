import type { PluginServerContext } from "@getpaseo/plugin/server";
import { publishMarkdown } from "./server/publish";
import { openReview, postComment } from "./server/relay";
import { commentRpc, openReviewRpc, publishRpc } from "./shared/review";

export default function contribute(server: PluginServerContext) {
  server.handle(openReviewRpc, ({ shareUrl }) => openReview(shareUrl));
  server.handle(commentRpc, (input) => postComment(input));
  server.handle(publishRpc, ({ path, question }) => publishMarkdown(path, question));
  return () => {};
}
