import type { PluginClientContext } from "@getpaseo/plugin/client";
import { REVIEW_PANEL_ID, ReviewMessage, reviewMessageSchema } from "./client/review-card";
import { requestReview } from "./client/pending";
import { ReviewPanel } from "./client/review-panel";
import { findShareUrls, isShareUrl, publishRpc } from "./shared/review";

export default function contribute(client: PluginClientContext) {
  client.addWorkspacePanel({
    id: REVIEW_PANEL_ID,
    title: "Review",
    icon: "FileSearch",
    locations: ["workspace", "explorer"],
    Component: ReviewPanel,
  });

  // An agent message that carries a share link gets an "Open review" card under it.
  client.addTimelineTransformer({
    id: "review-links",
    query: { itemType: "assistant_message" },
    transform({ item, phase }) {
      if (phase !== "complete") return undefined;
      const shareUrls = findShareUrls(item.text);
      if (shareUrls.length === 0) return undefined;
      return {
        items: [{ type: "plugin", kind: "review-message", version: 1, data: { text: item.text, shareUrls } }],
      };
    },
  });
  client.addTimelineRenderer({
    kind: "review-message",
    version: 1,
    schema: reviewMessageSchema,
    Component: ReviewMessage,
  });

  client.addSlashCommand({
    name: "review",
    description: "Open a Spacedock Review inline: a share link, or a Markdown file to publish",
    argumentHint: "<share-url | file.md> [question]",
    context: "workspace",
    async onSubmit({ args, rpc, workspace, workspaceLayout }) {
      const [target = "", ...rest] = args.split(/\s+/);
      let shareUrl = target.replace(/#.*$/, "");
      if (!isShareUrl(shareUrl)) {
        if (!target) throw new Error("Give a share link or a Markdown file path.");
        const path = target.startsWith("/") ? target : `${workspace.directory.replace(/\/$/, "")}/${target}`;
        const published = await rpc(publishRpc, { path, question: rest.join(" ") || undefined });
        shareUrl = published.shareUrl;
      }
      requestReview(workspace.id, shareUrl);
      workspaceLayout.open(
        { panelId: REVIEW_PANEL_ID },
        { placement: { type: "beside" } },
      );
    },
  });

  return () => {};
}
