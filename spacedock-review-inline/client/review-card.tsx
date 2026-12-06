import {
  openExternalUrl,
  type PluginTimelineItemProps,
  useAgent,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { Icon, Markdown } from "@getpaseo/plugin/client/ui";
import { Pressable, Text, View } from "react-native";
import { requestReview } from "./pending";
import { z } from "zod";

export const REVIEW_PANEL_ID = "review";

export const reviewMessageSchema = z.object({
  text: z.string(),
  shareUrls: z.array(z.string()),
});

function ReviewLink({
  shareUrl,
  workspaceId,
  theme,
}: {
  shareUrl: string;
  workspaceId: string | null;
  theme: PluginTimelineItemProps["theme"];
}) {
  const layout = useWorkspaceLayout(workspaceId ?? "");
  const c = theme.colors;
  const open = () => {
    if (!workspaceId) {
      void openExternalUrl(shareUrl);
      return;
    }
    requestReview(workspaceId, shareUrl);
    layout.open(
      { panelId: REVIEW_PANEL_ID },
      { placement: { type: "beside" } },
    );
  };
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        borderWidth: 1,
        borderColor: c.border,
        backgroundColor: c.surface1,
        borderRadius: 8,
        padding: 10,
        marginTop: 6,
        flexWrap: "wrap",
      }}
    >
      <Icon name="FileSearch" size={18} color={c.accent} />
      <View style={{ flex: 1, minWidth: 160 }}>
        <Text style={{ color: c.foreground, fontWeight: "600" }}>Spacedock Review</Text>
        <Text style={{ color: c.foregroundMuted, fontSize: 12 }} numberOfLines={1}>
          {shareUrl}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open review inline"
        onPress={open}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          backgroundColor: c.accent,
          borderRadius: 6,
          paddingHorizontal: 12,
          paddingVertical: 6,
        }}
      >
        <Icon name="PanelRightOpen" size={14} color={c.accentForeground} />
        <Text style={{ color: c.accentForeground, fontWeight: "600" }}>Open review</Text>
      </Pressable>
    </View>
  );
}

export function ReviewMessage({
  agentId,
  item,
  theme,
}: PluginTimelineItemProps<z.output<typeof reviewMessageSchema>>) {
  const workspaceId = useAgent(agentId, (agent) => agent.workspaceId);
  return (
    <View>
      <Markdown>{item.data.text}</Markdown>
      {item.data.shareUrls.map((shareUrl) => (
        <ReviewLink key={shareUrl} shareUrl={shareUrl} workspaceId={workspaceId} theme={theme} />
      ))}
    </View>
  );
}
