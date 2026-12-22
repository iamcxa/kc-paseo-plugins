import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, SettingsCard, SettingsSection, TextInput } from "@getpaseo/plugin/client/ui";
import type { Project, Variable } from "../shared/config";
import { nameError, sourceOf } from "../shared/names";
import { Button, Dialog, IconButton, inputStyle, Note, type Surface } from "./controls";
import { ConnectionPicker, TokenDialog } from "./connection-dialogs";
import { EnvImport } from "./env-import";
import { checkKey, tokenLabel, useFieldCheck, useToken } from "./queries";
import { VaultPicker } from "./vault-picker";

export const basename = (path: string) => path.split("/").filter(Boolean).pop() ?? path;

type Open = { kind: "connection" | "token" | "vault" | "env" | "prompt" } | { kind: "replace"; name: string };

function VariableRow({ variable, serviceAccount, taken, first, onRename, onReplace, onRemove, ...surface }: Surface & {
  variable: Variable;
  serviceAccount: string;
  taken: string[];
  first: boolean;
  onRename(name: string): void;
  onReplace(): void;
  onRemove(): void;
}) {
  const { host, theme, layout } = surface;
  const [name, setName] = useState(variable.name);
  const [more, setMore] = useState(false);
  const check = useFieldCheck(host.id, serviceAccount, variable);
  const { colors } = theme;
  const { item, field } = sourceOf(variable.ref);
  const error = name === variable.name ? null : nameError(name, taken);
  const commit = () => { if (name !== variable.name && !error) onRename(name); };
  const failed = check.data === false || check.isError;
  const status = check.isFetching ? { icon: "LoaderCircle", color: colors.foregroundMuted, text: "Checking" }
    : failed ? { icon: "CircleAlert", color: colors.statusDanger, text: "Cannot be read" }
    : check.data ? { icon: "CircleCheck", color: colors.statusSuccess, text: "Readable" }
    : { icon: "Circle", color: colors.foregroundMuted, text: "Not checked" };

  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View accessible accessibilityLabel={`${variable.name}: ${status.text}`}>
          <Icon name={status.icon} size={16} color={status.color} />
        </View>
        <View style={{ flex: 1, minWidth: 0, flexDirection: layout.compact ? "column" : "row", alignItems: layout.compact ? "stretch" : "center", gap: 8 }}>
          <View style={{ flex: layout.compact ? undefined : 1, minWidth: 0 }}>
            <Text style={{ color: colors.foreground, fontSize: 14 }}>{field}</Text>
            <Note theme={theme}>{item}</Note>
          </View>
          <TextInput
            value={name}
            onChangeText={(value) => setName(value.trim())}
            onBlur={commit}
            onSubmitEditing={commit}
            accessibilityLabel={`Name in agent for ${item} ${field}`}
            autoCapitalize="none"
            autoCorrect={false}
            style={[inputStyle(theme), layout.compact ? null : { flex: 1, minWidth: 0 }]}
          />
        </View>
        <IconButton theme={theme} name="Ellipsis" label={`Actions for ${variable.name}`} onPress={() => setMore((open) => !open)} />
      </View>
      {error ? <Note theme={theme} danger>{error}</Note> : null}
      {failed && !check.isFetching ? <Note theme={theme} danger>Cannot be read. Choose another field or check vault access.</Note> : null}
      {more ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button theme={theme} label="Choose another field" onPress={onReplace} />
          <Button theme={theme} label="Check again" disabled={check.isFetching} onPress={() => void check.refetch()} />
          <Button theme={theme} label="Remove" accessibilityLabel={`Remove ${variable.name}`} onPress={onRemove} />
        </View>
      ) : null}
    </View>
  );
}

export function ProjectPage({ project, connections, onChange, onAddConnection, onRemove, onBack, ...surface }: Surface & {
  project: Project;
  connections: string[];
  onChange(update: (project: Project) => Project): void;
  onAddConnection(name: string): void;
  onRemove(): void;
  onBack(): void;
}) {
  const { host, theme } = surface;
  const [open, setOpen] = useState<Open | null>(project.serviceAccount && project.vault ? null : { kind: "connection" });
  const [undo, setUndo] = useState<{ text: string; revert(variables: Variable[]): Variable[] } | null>(null);
  const [prompt, setPrompt] = useState(project.prompt);
  const cache = useQueryClient();
  const token = useToken(host.id, project.serviceAccount);
  const { colors } = theme;
  const names = project.variables.map(({ name }) => name);
  const ready = token.data?.state === "ok" && Boolean(project.vault);
  const close = () => setOpen(null);
  const setVariables = useCallback((update: (variables: Variable[]) => Variable[]) =>
    onChange((current) => ({ ...current, variables: update(current.variables) })), [onChange]);
  const add = (added: Variable[]) => {
    setVariables((before) => [...before, ...added.filter(({ name }) => !before.some((v) => v.name === name))]);
    setUndo(null);
    close();
  };
  const rename = (from: string, to: string) => {
    const swap = (a: string, b: string) => (list: Variable[]) =>
      list.some((v) => v.name === b) ? list : list.map((v) => v.name === a ? { ...v, name: b } : v);
    setVariables(swap(from, to));
    setUndo({ text: `Renamed ${from} to ${to}`, revert: swap(to, from) });
  };
  const remove = (variable: Variable, index: number) => {
    setVariables((before) => before.filter((v) => v.name !== variable.name));
    setUndo({
      text: `Removed ${variable.name}`,
      revert: (list) => list.some((v) => v.name === variable.name) ? list : list.toSpliced(index, 0, variable),
    });
  };
  const picking = open?.kind === "vault" || open?.kind === "replace";

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to projects"
        onPress={onBack}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 }}
      >
        <Icon name="ChevronLeft" size={16} color={colors.foregroundMuted} />
        <Text style={{ color: colors.foregroundMuted, fontSize: 14 }}>Projects</Text>
      </Pressable>
      <View style={{ gap: 2, paddingBottom: 16 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 18, fontWeight: "600" }}>{basename(project.root)}</Text>
        <Note theme={theme}>{project.root}</Note>
      </View>

      <SettingsSection title="1Password">
        <SettingsCard>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ color: colors.foreground, fontSize: 14 }}>{project.serviceAccount || "Not connected"}</Text>
              {project.serviceAccount ? (
                <Note theme={theme} danger={token.data && token.data.state !== "ok"}>
                  {token.data && token.data.state !== "ok" ? tokenLabel[token.data.state] : `Vault: ${project.vault || "not chosen"}`}
                </Note>
              ) : null}
            </View>
            <Button theme={theme} label={project.serviceAccount ? "Change" : "Connect"} onPress={() => setOpen({ kind: "connection" })} />
          </View>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title="Variables"
        trailing={(
          <View style={{ flexDirection: "row", gap: 8, paddingBottom: 6 }}>
            <Button theme={theme} label="Import .env" disabled={!ready} onPress={() => setOpen({ kind: "env" })} />
            <Button theme={theme} primary label="Add from 1Password" disabled={!ready} onPress={() => setOpen({ kind: "vault" })} />
          </View>
        )}
      >
        <SettingsCard>
          {project.variables.length && !surface.layout.compact ? (
            <View style={{ flexDirection: "row", gap: 8, paddingLeft: 42, paddingRight: 56, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <View style={{ flex: 1 }}><Note theme={theme}>From 1Password</Note></View>
              <View style={{ flex: 1 }}><Note theme={theme}>Name in agent</Note></View>
            </View>
          ) : null}
          {project.variables.map((variable, index) => (
            <VariableRow
              {...surface}
              key={`${variable.name}\n${variable.ref}`}
              first={index === 0}
              variable={variable}
              serviceAccount={project.serviceAccount}
              taken={names.filter((name) => name !== variable.name)}
              onRename={(name) => rename(variable.name, name)}
              onReplace={() => setOpen({ kind: "replace", name: variable.name })}
              onRemove={() => remove(variable, index)}
            />
          ))}
          {project.variables.length ? null : (
            <View style={{ padding: 16 }}><Note theme={theme}>{ready ? "No variables yet." : "Connect to 1Password to add variables."}</Note></View>
          )}
        </SettingsCard>
        {undo ? (
          <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Note theme={theme}>{undo.text}</Note>
            <Button theme={theme} label="Undo" onPress={() => { setVariables(undo.revert); setUndo(null); }} />
          </View>
        ) : null}
        <Note theme={theme}>Changes save automatically. Use Credentials in a conversation to choose what to load.</Note>
      </SettingsSection>

      <SettingsSection title="More">
        <SettingsCard>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 16 }}>
            <Button
              theme={theme}
              label="Check all again"
              disabled={!project.variables.length}
              onPress={() => void cache.invalidateQueries({ queryKey: checkKey(host.id, project.serviceAccount) })}
            />
            <Button theme={theme} label="Default prompt" onPress={() => { setPrompt(project.prompt); setOpen({ kind: "prompt" }); }} />
            <Button theme={theme} label="Remove project" onPress={onRemove} />
          </View>
        </SettingsCard>
      </SettingsSection>

      {open?.kind === "connection" ? (
        <ConnectionPicker
          {...surface}
          connections={connections}
          serviceAccount={project.serviceAccount}
          vault={project.vault}
          onPick={(serviceAccount, vault) => { onChange((current) => ({ ...current, serviceAccount, vault })); close(); }}
          onAdd={() => setOpen({ kind: "token" })}
          onClose={close}
        />
      ) : null}
      {open?.kind === "token" ? (
        <TokenDialog
          {...surface}
          onSaved={(name) => { onAddConnection(name); setOpen({ kind: "connection" }); }}
          onClose={() => setOpen({ kind: "connection" })}
        />
      ) : null}
      {picking ? (
        <VaultPicker
          {...surface}
          serviceAccount={project.serviceAccount}
          vault={project.vault}
          replacing={open.kind === "replace" ? open.name : null}
          taken={names}
          onAdd={add}
          onReplace={(ref) => {
            if (open.kind === "replace") setVariables((before) => before.map((v) => v.name === open.name ? { ...v, ref } : v));
            setUndo(null);
            close();
          }}
          onClose={close}
        />
      ) : null}
      {open?.kind === "env" ? (
        <EnvImport
          {...surface}
          projectName={basename(project.root)}
          serviceAccount={project.serviceAccount}
          vault={project.vault}
          taken={names}
          onImported={(variables) => {
            void cache.invalidateQueries({ queryKey: ["project-env", "vault-items", host.id, project.serviceAccount] });
            add(variables);
          }}
          onClose={close}
        />
      ) : null}
      {open?.kind === "prompt" ? (
        <Dialog
          title="Default prompt"
          onClose={close}
          footer={<>
            <Button theme={theme} label="Cancel" onPress={close} />
            <Button theme={theme} primary label="Save" onPress={() => { onChange((current) => ({ ...current, prompt })); close(); }} />
          </>}
        >
          <Note theme={theme}>Appended to the system prompt of new agents in this project.</Note>
          <TextInput
            multiline
            value={prompt}
            onChangeText={setPrompt}
            accessibilityLabel="Default prompt"
            style={[inputStyle(theme), { minHeight: 140, textAlignVertical: "top" }]}
          />
        </Dialog>
      ) : null}
    </>
  );
}
