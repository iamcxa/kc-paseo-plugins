import type { PluginTheme } from "@getpaseo/plugin";
import { openExternalUrl, type PluginWorkspacePanelProps, useRpc, useTabState } from "@getpaseo/plugin/client";
import { Icon, Loading, Markdown, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { Pressable, Text, View } from "react-native";
import { commentRpc, isShareUrl, openReviewRpc, type ReviewComment, type ReviewSnapshot } from "../shared/review";
import { defaultQuote, type DocBlock, plainText, splitBlocks } from "./blocks";
import { usePendingReview } from "./pending";

const tabStateSchema = z.object({ shareUrl: z.string(), at: z.number() });

function makeStyles(theme: PluginTheme, compact: boolean) {
  const c = theme.colors;
  return {
    root: { flex: 1, backgroundColor: c.surface0 },
    header: {
      paddingHorizontal: compact ? 12 : 20,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
      gap: 6,
    },
    title: { color: c.foreground, fontSize: compact ? 16 : 18, fontWeight: "600" as const },
    meta: { color: c.foregroundMuted, fontSize: 12 },
    row: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, flexWrap: "wrap" as const },
    button: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.surface1,
    },
    primary: { backgroundColor: c.accent, borderColor: c.accent },
    buttonText: { color: c.foreground, fontSize: 13 },
    primaryText: { color: c.accentForeground, fontSize: 13, fontWeight: "600" as const },
    tab: { paddingHorizontal: 10, paddingVertical: 6, borderBottomWidth: 2, borderBottomColor: "transparent" },
    tabActive: { borderBottomColor: c.accent },
    tabText: { color: c.foregroundMuted, fontSize: 13 },
    tabTextActive: { color: c.foreground, fontWeight: "600" as const },
    body: { paddingHorizontal: compact ? 12 : 24, paddingVertical: 16, gap: 4, maxWidth: 920, width: "100%" as const, alignSelf: "center" as const },
    block: { flexDirection: "row" as const, gap: 6, borderRadius: 6, paddingVertical: 2 },
    blockSelected: { backgroundColor: c.surface1 },
    blockContent: { flex: 1, minWidth: 0 },
    gutter: { width: 30, alignItems: "center" as const, paddingTop: 4, gap: 2 },
    count: { color: c.accent, fontSize: 11, fontWeight: "600" as const },
    badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
    composer: {
      borderTopWidth: 1,
      borderTopColor: c.border,
      backgroundColor: c.surface1,
      padding: compact ? 12 : 16,
      gap: 8,
    },
    label: { color: c.foregroundMuted, fontSize: 12 },
    input: {
      color: c.foreground,
      backgroundColor: c.surface0,
      borderWidth: 1,
      borderColor: c.border,
      borderRadius: 6,
      paddingHorizontal: 10,
      paddingVertical: 8,
      fontSize: 14,
    },
    card: { borderWidth: 1, borderColor: c.border, borderRadius: 8, padding: 12, gap: 6, backgroundColor: c.surface1 },
    quote: { color: c.foregroundMuted, fontStyle: "italic" as const, fontSize: 13, borderLeftWidth: 3, borderLeftColor: c.border, paddingLeft: 8 },
    text: { color: c.foreground, fontSize: 14 },
    error: { color: c.statusDanger, fontSize: 13 },
    note: { color: c.foregroundMuted, fontSize: 12 },
  };
}

type Styles = ReturnType<typeof makeStyles>;

function Button(props: {
  styles: Styles;
  theme: PluginTheme;
  label: string;
  icon?: string;
  primary?: boolean;
  disabled?: boolean;
  onPress(): void;
}) {
  const { styles, theme } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      style={[styles.button, props.primary ? styles.primary : null, props.disabled ? { opacity: 0.5 } : null]}
    >
      {props.icon ? (
        <Icon
          name={props.icon}
          size={14}
          color={props.primary ? theme.colors.accentForeground : theme.colors.foreground}
        />
      ) : null}
      <Text style={props.primary ? styles.primaryText : styles.buttonText}>{props.label}</Text>
    </Pressable>
  );
}

function DecisionBadge({ snapshot, theme, styles }: { snapshot: ReviewSnapshot; theme: PluginTheme; styles: Styles }) {
  const decision = snapshot.decision?.decision;
  const color =
    decision === "approve"
      ? theme.colors.statusSuccess
      : decision
        ? theme.colors.statusWarning
        : theme.colors.foregroundMuted;
  const label = decision ? `Owner decided: ${decision}` : "Awaiting the owner's decision";
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <Text style={{ color, fontSize: 12 }}>{label}</Text>
    </View>
  );
}

function commentsOn(block: DocBlock, comments: ReviewComment[]): ReviewComment[] {
  const text = plainText(block.source);
  return comments.filter((c) => {
    const quote = c.quote?.trim();
    if (!quote) return false;
    if (block.kind === "mermaid" || block.kind === "code") return false;
    return text.includes(quote) || (block.kind === "heading" && quote === block.heading);
  });
}

function CommentCard({ comment, styles, theme }: { comment: ReviewComment; styles: Styles; theme: PluginTheme }) {
  const kind =
    comment.authorKind === "owner"
      ? "owner"
      : comment.authorKind === "agent"
        ? "agent"
        : comment.mine
          ? "you"
          : "guest";
  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={[styles.text, { fontWeight: "600" }]}>{comment.author}</Text>
        <View style={[styles.badge, { borderColor: theme.colors.border }]}>
          <Text style={styles.note}>{kind}</Text>
        </View>
        {comment.earlierVersion ? <Text style={styles.note}>earlier version</Text> : null}
        {comment.receivedAt ? (
          <Text style={styles.note}>{new Date(comment.receivedAt).toLocaleString()}</Text>
        ) : null}
      </View>
      {comment.quote ? <Text style={styles.quote}>{comment.quote}</Text> : null}
      <Text selectable style={styles.text}>
        {comment.body}
      </Text>
    </View>
  );
}

export function ReviewPanel({ theme, layout, workspaceId, tab: paseoTab }: PluginWorkspacePanelProps) {
  const [tabState, setTabState] = useTabState(paseoTab, tabStateSchema, { shareUrl: "", at: 0 });
  const requested = usePendingReview(workspaceId);
  useEffect(() => {
    if (requested && requested.at > tabState.at) setTabState(requested);
  }, [requested, tabState.at, setTabState]);
  const shareUrl = requested && requested.at > tabState.at ? requested.shareUrl : tabState.shareUrl;
  const [typed, setTyped] = useState("");
  const styles = useMemo(() => makeStyles(theme, layout.compact), [theme, layout.compact]);
  const openReview = useRpc(openReviewRpc);
  const sendComment = useRpc(commentRpc);
  const queryClient = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<"document" | "comments">("document");
  const [selected, setSelected] = useState<DocBlock | null>(null);
  const [quote, setQuote] = useState("");
  const [body, setBody] = useState("");
  const [name, setName] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["spacedock-review", shareUrl],
    queryFn: () => openReview({ shareUrl }),
    enabled: shareUrl.length > 0,
    staleTime: 30_000,
  });
  const snapshot = query.data;
  const blocks = useMemo(() => (snapshot ? splitBlocks(snapshot.document) : []), [snapshot?.document]);

  const comment = useMutation({
    mutationFn: () =>
      sendComment({
        shareUrl,
        briefingId: snapshot?.briefingId ?? "",
        quote,
        body,
        name: name ?? snapshot?.reviewerName ?? "",
      }),
    onSuccess: (result) => {
      toast.show(`Comment sent as ${result.as}`, { variant: "success" });
      setSelected(null);
      setBody("");
      void queryClient.invalidateQueries({ queryKey: ["spacedock-review", shareUrl] });
    },
  });

  if (!shareUrl) {
    const valid = isShareUrl(typed.trim().replace(/#.*$/, ""));
    return (
      <View style={[styles.root, styles.body, { gap: 10 }]}>
        <Text style={styles.title}>Open a Spacedock Review</Text>
        <Text style={styles.note}>
          Paste a share link, press Open review on a link an agent posted, or type /review followed by
          a share link or a Markdown file path in the composer.
        </Text>
        <TextInput
          style={styles.input}
          value={typed}
          onChangeText={setTyped}
          placeholder="https://review.spacedock.md/r/..."
          placeholderTextColor={theme.colors.foregroundMuted}
          autoCapitalize="none"
        />
        <View style={styles.row}>
          <Button
            styles={styles}
            theme={theme}
            label="Open"
            icon="FileSearch"
            primary
            disabled={!valid}
            onPress={() => setTabState({ shareUrl: typed.trim().replace(/#.*$/, ""), at: Date.now() })}
          />
        </View>
      </View>
    );
  }
  if (query.isPending) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <Loading />
      </View>
    );
  }
  if (query.isError || !snapshot) {
    return (
      <View style={[styles.root, styles.body]}>
        <Text style={styles.error}>{String(query.error?.message ?? "Could not open the review.")}</Text>
        <Button styles={styles} theme={theme} label="Try again" icon="RotateCcw" onPress={() => void query.refetch()} />
      </View>
    );
  }

  const pick = (block: DocBlock) => {
    setSelected(block);
    setQuote(defaultQuote(block));
    comment.reset();
  };
  const commentCount = snapshot.comments.length;

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={2}>
          {snapshot.question ?? snapshot.documentName}
        </Text>
        <Text style={styles.meta}>
          {snapshot.documentName} · version {snapshot.version}
          {snapshot.publishedAt ? ` · published ${new Date(snapshot.publishedAt).toLocaleString()}` : ""}
        </Text>
        <View style={styles.row}>
          <DecisionBadge snapshot={snapshot} theme={theme} styles={styles} />
          <Button
            styles={styles}
            theme={theme}
            label={query.isFetching ? "Refreshing" : "Refresh"}
            icon="RefreshCw"
            disabled={query.isFetching}
            onPress={() => void query.refetch()}
          />
          <Button
            styles={styles}
            theme={theme}
            label="Decide in browser"
            icon="ExternalLink"
            onPress={() => void openExternalUrl(snapshot.shareUrl)}
          />
        </View>
        <View style={styles.row}>
          {(["document", "comments"] as const).map((value) => (
            <Pressable
              key={value}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === value }}
              onPress={() => setTab(value)}
              style={[styles.tab, tab === value ? styles.tabActive : null]}
            >
              <Text style={[styles.tabText, tab === value ? styles.tabTextActive : null]}>
                {value === "document" ? "Document" : `Comments (${commentCount})`}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 24 }}>
        {tab === "document" ? (
          <View style={styles.body}>
            <Text style={styles.note}>
              Tap the speech bubble beside a passage to comment on it. You comment as a guest reviewer;
              only the signed-in owner decides, in the browser.
            </Text>
            {blocks.map((block) => {
              const on = commentsOn(block, snapshot.comments);
              const isSelected = selected?.key === block.key;
              return (
                <View key={block.key} style={[styles.block, isSelected ? styles.blockSelected : null]}>
                  <View style={styles.blockContent}>
                    <Markdown>{block.source}</Markdown>
                    {on.length > 0 && isSelected
                      ? on.map((c, i) => (
                          <CommentCard key={c.id ?? i} comment={c} styles={styles} theme={theme} />
                        ))
                      : null}
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Comment on this passage"
                    onPress={() => (isSelected ? setSelected(null) : pick(block))}
                    style={styles.gutter}
                  >
                    <Icon
                      name={on.length > 0 ? "MessageSquareText" : "MessageSquarePlus"}
                      size={16}
                      color={on.length > 0 || isSelected ? theme.colors.accent : theme.colors.foregroundMuted}
                    />
                    {on.length > 0 ? <Text style={styles.count}>{on.length}</Text> : null}
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={[styles.body, { gap: 10 }]}>
            <Text style={styles.note}>
              {snapshot.commentSource === "publisher"
                ? "Every reviewer's comments, read with this computer's paired device (it published this document)."
                : "Your own comments. Other reviewers' comments are visible here only to the publisher's device, or when the Room shares them."}
            </Text>
            {snapshot.comments.length === 0 ? <Text style={styles.text}>No comments yet.</Text> : null}
            {snapshot.comments.map((c, i) => (
              <CommentCard key={c.id ?? i} comment={c} styles={styles} theme={theme} />
            ))}
            {snapshot.decision?.reason ? (
              <View style={styles.card}>
                <Text style={[styles.text, { fontWeight: "600" }]}>Owner's reason</Text>
                <Text style={styles.text}>{snapshot.decision.reason}</Text>
              </View>
            ) : null}
          </View>
        )}
      </ScrollView>

      {selected ? (
        <View style={styles.composer}>
          <Text style={styles.label}>Quote (exact text from the document; trim it to the part you mean)</Text>
          <TextInput style={styles.input} value={quote} onChangeText={setQuote} multiline />
          <TextInput
            style={[styles.input, { minHeight: 72 }]}
            value={body}
            onChangeText={setBody}
            placeholder="Your comment"
            placeholderTextColor={theme.colors.foregroundMuted}
            multiline
            autoFocus
          />
          <View style={styles.row}>
            <Text style={styles.label}>Comment as</Text>
            <TextInput
              style={[styles.input, { flex: 1, minWidth: 140, paddingVertical: 4 }]}
              value={name ?? snapshot.reviewerName}
              onChangeText={setName}
            />
          </View>
          {comment.isError ? <Text style={styles.error}>{comment.error.message}</Text> : null}
          <View style={styles.row}>
            <Button
              styles={styles}
              theme={theme}
              label={comment.isPending ? "Sending" : "Send comment"}
              icon="Send"
              primary
              disabled={comment.isPending || !body.trim() || !quote.trim()}
              onPress={() => comment.mutate()}
            />
            <Button styles={styles} theme={theme} label="Cancel" onPress={() => setSelected(null)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
