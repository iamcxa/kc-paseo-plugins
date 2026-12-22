import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { type PluginComposerPillItemProps, type PluginPopoverProps, useRpc } from "@getpaseo/plugin/client";
import { ComposerPill, Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { applySessionEnv, applyStatus, sessionEnv, type ApplyResult, type SessionCredentials, type SessionScope } from "../shared/config";
import { basename, shortPath } from "./project-page";
import { requestProject } from "./requested-project";

type Theme = PluginPopoverProps["theme"];

const messages: Record<ApplyResult, string> = {
  applied: "",
  pending: "Selection saved. Select Apply and reload again.",
  cancelled: "Not approved. Nothing changed.",
  changed: "Mappings changed. Review your selection.",
  busy: "Wait until this conversation is idle.",
  confirming: "Another approval is open on the host.",
  unknown: "Could not confirm the change.",
  unavailable: "This host cannot apply credentials to this conversation.",
};

function sameNames(a: string[], b: string[]) {
  return a.length === b.length && a.every((name) => b.includes(name));
}

function credentialsKey(hostId: string, { workspaceId, agentId }: SessionScope) {
  return ["project-env", "session-env", hostId, workspaceId, agentId];
}

function CredentialSelection({ state, theme, applying, notice, apply, mappingsAction }: {
  state: SessionCredentials;
  theme: Theme;
  applying: boolean;
  notice: string;
  mappingsAction?: ReactNode;
  apply(names: string[], revision: string): void;
}) {
  const { approved, available, busy, failed, names, revision, root } = state;
  const [picked, setPicked] = useState(approved);
  const loaded = names ?? [];
  const rows = [...new Set([...available, ...loaded])].sort();
  const changed = !sameNames(picked, approved) || !sameNames(approved, loaded);
  const hasAction = revision !== null;
  const reloadWithoutCredentials = hasAction && names === null && picked.length === 0;
  const needsReload = changed || reloadWithoutCredentials;
  const canApply = hasAction && needsReload && !busy && !applying;
  const { accent, accentForeground, border, foreground, foregroundMuted, surface1, surface2, statusDanger, statusSuccess, statusWarning } = theme.colors;
  const muted = { color: foregroundMuted, fontSize: theme.fontSize?.sm ?? 12 };

  let status = names === null ? "Reload to confirm what is loaded" : loaded.length === 0 ? "No credentials loaded" : "";
  if (needsReload && busy) status = "Wait until this conversation is idle";
  else if (!sameNames(picked, approved)) status = "Changes apply after reload";
  else if (failed.length) status = "1Password did not return every field";
  else if (changed) status = "Changes apply after reload";
  if (applying) status = picked.every((name) => approved.includes(name)) ? "Applying…" : "Approve in the Session Credentials window on the Paseo host";
  if (notice) status = notice;

  if (rows.length === 0 && !reloadWithoutCredentials) {
    return (
      <>
        {mappingsAction ? (
          <View style={[styles.line, styles.compactEmpty, { backgroundColor: surface1 }]}>
            <Text style={[styles.grow, { color: foreground, fontSize: theme.fontSize?.base ?? 14 }]}>
              {root ? `No variables for ${basename(root)}` : "No Git project here"}
            </Text>
            {mappingsAction}
          </View>
        ) : (
          <View style={[styles.empty, { backgroundColor: surface1 }]}>
            <Text style={{ color: foreground, fontSize: theme.fontSize?.base ?? 14 }}>
              {root ? `No variables for ${basename(root)}` : "This conversation is not in a Git project."}
            </Text>
            {root ? <Text style={muted}>{shortPath(root)}</Text> : null}
          </View>
        )}
        {notice ? <Text accessibilityLiveRegion="polite" style={muted}>{notice}</Text> : null}
      </>
    );
  }

  const statusLabel = (
    <Text accessibilityLiveRegion="polite" style={[muted, !mappingsAction && styles.grow]}>{status}</Text>
  );
  const applyAction = hasAction && (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !canApply, busy: applying }}
      disabled={!canApply}
      onPress={() => apply(picked, revision)}
      style={[styles.button, reloadWithoutCredentials && styles.recoveryButton, { backgroundColor: canApply ? accent : surface2 }]}
    >
      <Text style={[muted, styles.buttonLabel, canApply && { color: accentForeground }]}>
        {reloadWithoutCredentials ? "Reload without credentials" : "Apply and reload"}
      </Text>
    </Pressable>
  );

  return (
    <>
      {rows.length > 0 && <ScrollView style={{ maxHeight: 246, minHeight: 0, flexShrink: 1, backgroundColor: surface1, borderRadius: 8 }}>
        {rows.map((name, index) => {
          const checked = picked.includes(name);
          const isLoaded = loaded.includes(name);
          const isFailed = failed.includes(name) && approved.includes(name);
          const label = isLoaded ? "Loaded" : isFailed ? "Cannot be read" : approved.includes(name) ? "Pending" : "";
          const labelColor = isLoaded ? statusSuccess : isFailed ? statusDanger : statusWarning;
          const disabled = applying || !available.includes(name);
          return (
            <Pressable
              key={name}
              accessibilityRole="checkbox"
              accessibilityLabel={name}
              accessibilityHint={label || undefined}
              accessibilityState={{ checked, disabled }}
              disabled={disabled}
              onPress={() => setPicked((before) => before.includes(name)
                ? before.filter((item) => item !== name) : [...before, name])}
              style={({ pressed }) => [
                styles.row,
                index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border },
                pressed && { backgroundColor: surface2 },
              ]}
            >
              <View style={[
                styles.checkbox,
                { borderColor: checked ? accent : foregroundMuted, backgroundColor: checked ? accent : "transparent" },
              ]}>
                {checked && <Icon name="Check" color={accentForeground} size={13} />}
              </View>
              <Text style={[styles.name, { color: foreground, fontSize: theme.fontSize?.code ?? 13 }]}>
                {name}
              </Text>
              {label ? <Text style={[muted, { color: labelColor }]}>{label}</Text> : null}
            </Pressable>
          );
        })}
      </ScrollView>}
      {mappingsAction ? (
        <View style={styles.compactFooter}>
          {status ? statusLabel : null}
          <View style={[styles.line, styles.footerActions]}>
            {mappingsAction}
            {applyAction}
          </View>
        </View>
      ) : (hasAction || Boolean(notice)) && (
        <View style={styles.line}>{statusLabel}{applyAction}</View>
      )}
    </>
  );
}

function CredentialsPopover({ agentId, workspaceId, host, layout, theme, close, openMappings }:
  PluginPopoverProps & SessionScope & { openMappings(): void }) {
  const read = useRpc(sessionEnv);
  const write = useRpc(applySessionEnv);
  const scope = { agentId, workspaceId };
  const query = useQuery({
    queryKey: credentialsKey(host.id, scope),
    queryFn: () => read(scope),
    refetchOnMount: layout.compact ? false : "always",
    retryOnMount: !layout.compact,
    refetchInterval: 3000,
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: (selection: { names: string[]; revision: string }) => write({ ...scope, ...selection }),
  });
  const poll = useRpc(applyStatus);
  const jobId = mutation.data?.id;
  const job = useQuery({
    queryKey: ["project-env", "apply", host.id, jobId],
    queryFn: async () => {
      const { result } = await poll({ id: jobId ?? "" });
      if (result) await query.refetch();
      return result;
    },
    enabled: Boolean(jobId),
    refetchInterval: ({ state }) => state.data ? false : 1000,
  });
  const applying = mutation.isPending || (Boolean(jobId) && !job.data);
  const { foreground, foregroundMuted, surface1, surface2 } = theme.colors;
  const state = query.data;
  const notice = mutation.isError ? messages.unknown : job.data ? messages[job.data] : "";
  const mappingBackground = layout.compact ? "transparent" : surface1;
  const mappingsAction = (
    <Pressable
      accessibilityRole="button"
      onPress={() => { close(); requestProject(state?.root ?? null); openMappings(); }}
      style={({ pressed }) => [
        styles.button,
        layout.compact && styles.compactMappings,
        { backgroundColor: pressed ? surface2 : mappingBackground },
      ]}
    >
      <Icon name="Settings2" size={14} color={foregroundMuted} />
      <Text style={{ color: foreground, fontSize: theme.fontSize?.sm ?? 12 }}>Manage mappings</Text>
    </Pressable>
  );

  return (
    <View testID="session-credentials" style={[styles.panel, { width: layout.compact ? "100%" : 368 }]}>
      {/* The compact sheet supplies the title. Its settings link sits with the session state. */}
      {!layout.compact && (
        <View style={styles.line}>
          <Text accessibilityRole="header" style={[styles.grow, styles.buttonLabel, { color: foreground, fontSize: theme.fontSize?.base ?? 14 }]}>
            Session credentials
          </Text>
          {mappingsAction}
        </View>
      )}
      {query.isError || query.isPending ? (
        <>
          <Text accessibilityLiveRegion="polite" style={{ color: foregroundMuted }}>
            {query.isError ? "Could not load credentials. Close and try again." : "Loading credentials…"}
          </Text>
          {layout.compact && mappingsAction}
        </>
      ) : state && (
        <CredentialSelection
          key={state.revision}
          state={state}
          theme={theme}
          applying={applying}
          notice={notice}
          mappingsAction={layout.compact ? mappingsAction : undefined}
          apply={(names, revision) => mutation.mutate({ names, revision })}
        />
      )}
    </View>
  );
}

export function SessionCredentialsPill({ agentId, workspaceId, host, layout, openPopover, openMappings }:
  PluginComposerPillItemProps & { openMappings(): void }) {
  const scope = { agentId, workspaceId };
  const read = useRpc(sessionEnv);
  const cache = useQueryClient();
  const prepare = useMutation({
    mutationFn: () => cache.prefetchQuery({
      queryKey: credentialsKey(host.id, scope),
      queryFn: () => read(scope),
      retry: false,
    }),
  });
  const { data } = useQuery({
    queryKey: credentialsKey(host.id, scope),
    queryFn: () => read(scope),
    staleTime: 30_000,
    retry: false,
  });
  const count = data?.names?.length ?? 0;
  const open = () => openPopover((props) => (
    <CredentialsPopover {...props} {...scope} openMappings={openMappings} />
  ));
  return (
    <ComposerPill
      icon="KeyRound"
      label={prepare.isPending ? "Loading…" : count ? `Credentials · ${count}` : "Credentials"}
      title={count ? `Session credentials, ${count} loaded` : "Session credentials"}
      disabled={prepare.isPending}
      onPress={() => {
        // The sheet measures its content on open.
        if (layout.compact) prepare.mutate(undefined, { onSettled: open });
        else open();
      }}
    />
  );
}

const styles = StyleSheet.create({
  panel: { maxWidth: "100%", maxHeight: "100%", padding: 12, gap: 10 },
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  grow: { flex: 1 },
  button: { minHeight: 40, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, borderRadius: 7 },
  compactMappings: { alignSelf: "flex-start", paddingHorizontal: 8 },
  compactEmpty: { paddingVertical: 4, paddingLeft: 12, paddingRight: 4, borderRadius: 8 },
  compactFooter: { gap: 6 },
  footerActions: { justifyContent: "space-between", flexWrap: "wrap" },
  recoveryButton: { marginLeft: "auto" },
  buttonLabel: { fontWeight: "600" },
  row: { minHeight: 44, padding: 10, flexDirection: "row", alignItems: "center", gap: 9 },
  checkbox: { width: 17, height: 17, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: 4 },
  name: { flex: 1, minWidth: 0, fontWeight: "500" },
  empty: { padding: 12, borderRadius: 8, gap: 2 },
});
