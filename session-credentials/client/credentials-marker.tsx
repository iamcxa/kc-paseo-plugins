import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import type { z } from "zod";
import type { credentialsMarker } from "../shared/config";

type Data = z.output<typeof credentialsMarker.data>;

/** Drawn like Paseo's own "context compacted" divider. */
export function CredentialsMarker({ item, theme, layout }: PluginTimelineItemProps<Data>) {
  const [open, setOpen] = useState(false);
  const { names, failed } = item.data;
  const { border, foregroundMuted, statusWarning } = theme.colors;
  const count = `${names.length} ${names.length === 1 ? "credential" : "credentials"} loaded`;
  const loaded = names.length ? count : "No credentials loaded";
  const label = failed.length ? `${loaded}, ${failed.length} could not be read` : loaded;
  const expandable = names.length + failed.length > 0;
  const muted = { color: foregroundMuted, fontSize: theme.fontSize?.sm ?? 13 };
  const name = {
    color: foregroundMuted,
    fontSize: theme.fontSize?.code ?? 12,
    fontFamily: layout.platform === "ios" ? "Menlo" : "monospace",
  };
  const rule = <View style={[styles.rule, { backgroundColor: border }]} />;

  return (
    <View style={styles.marker}>
      <View style={styles.line}>
        {rule}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !expandable, expanded: open }}
          disabled={!expandable}
          hitSlop={10}
          onPress={() => setOpen((before) => !before)}
          style={styles.label}
        >
          <Icon name="KeyRound" size={13} color={foregroundMuted} />
          <Text style={muted}>{label}</Text>
          {expandable && <Icon name={open ? "ChevronUp" : "ChevronDown"} size={13} color={foregroundMuted} />}
        </Pressable>
        {rule}
      </View>
      {open && (
        <View style={styles.names}>
          {names.map((value) => <Text key={value} selectable style={name}>{value}</Text>)}
          {failed.map((value) => (
            <Text key={value} selectable style={[name, { color: statusWarning }]}>{`${value} could not be read`}</Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  marker: { paddingVertical: 8, gap: 6 },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  label: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  names: { alignItems: "center", gap: 2 },
});
