import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, SettingsAction, SettingsCard, SettingsSection } from "@getpaseo/plugin/client/ui";
import type { Project, Variable } from "../shared/config";
import { basename, finder, nameError, shortPath, sourceOf } from "../shared/names";
import { BackLink, Button, Dialog, Field, Note, UndoBar, useSurface } from "./controls";
import { ConnectionPicker, TokenDialog } from "./connection-dialogs";
import { EnvImport } from "./env-import";
import { checkKey, tokenError, useFieldCheck, useToken } from "./queries";
import { VaultPicker } from "./vault-picker";

/** Identifies a row by its field, so a rename keeps the row. */
const keyOf = (list: Variable[], index: number) =>
  `${list.slice(0, index).filter((v) => v.ref === list[index].ref).length} ${list[index].ref}`;

type Undo = { text: string; revert(variables: Variable[]): Variable[] };
type Find = ReturnType<typeof finder>;
type Open = { kind: "connection"; account?: string } | { kind: "token" | "vault" | "env" | "prompt" } | { kind: "replace"; find: Find; name: string };

function VariableRow({ project, variable, first, onRename, onReplace, onRemove }: {
  project: Project;
  variable: Variable;
  first: boolean;
  onRename(name: string): void;
  onReplace(): void;
  onRemove(): void;
}) {
  const { layout, theme: { colors } } = useSurface();
  const [name, setName] = useState(variable.name);
  useEffect(() => setName(variable.name), [variable.name]);
  const [more, setMore] = useState(false);
  const check = useFieldCheck(project.serviceAccount, variable.ref);
  const { item, field } = sourceOf(variable.ref);
  const error = name === variable.name ? null : nameError(name, project.variables.map((v) => v.name).filter((other) => other !== variable.name));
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
            <Note>{item}</Note>
          </View>
          <Field
            label={`Name in agent for ${item} ${field}`}
            value={name}
            onChangeText={(value) => setName(value.trim())}
            onBlur={commit}
            onSubmitEditing={commit}
            style={layout.compact ? null : { flex: 1, minWidth: 0 }}
          />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`Actions for ${variable.name}`} hitSlop={8} onPress={() => setMore((open) => !open)} style={{ padding: 6 }}>
          <Icon name="Ellipsis" size={18} color={colors.foregroundMuted} />
        </Pressable>
      </View>
      {error ? <Note danger>{error}</Note> : null}
      {failed && !check.isFetching ? <Note danger>Cannot be read. Choose another field or check vault access.</Note> : null}
      {more ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button label="Choose another field" onPress={onReplace} />
          <Button label="Check again" disabled={check.isFetching} onPress={() => void check.refetch()} />
          <Button label="Remove" accessibilityLabel={`Remove ${variable.name}`} onPress={onRemove} />
        </View>
      ) : null}
    </View>
  );
}

export function ProjectPage({ project, connections, onChange, onAddConnection, onRemove, onBack }: {
  project: Project;
  connections: string[];
  onChange(update: (project: Project) => Project): Promise<boolean>;
  onAddConnection(name: string): void;
  onRemove(): void;
  onBack(): void;
}) {
  const { host, layout, theme: { colors } } = useSurface();
  const connect: Open = { kind: connections.length ? "connection" : "token" };
  const [open, setOpen] = useState<Open | null>(project.serviceAccount && project.vault ? null : connect);
  const [undo, setUndo] = useState<Undo | null>(null);
  const [prompt, setPrompt] = useState(project.prompt);
  const cache = useQueryClient();
  const token = useToken(project.serviceAccount);
  const ready = token.data?.state === "ok" && Boolean(project.vault);
  const close = () => setOpen(null);
  const setVariables = (update: (variables: Variable[]) => Variable[]) =>
    onChange((current) => ({ ...current, variables: update(current.variables) }));
  const add = (added: Variable[]) => {
    void setVariables((before) => [...before, ...added.filter(({ name }) => !before.some((v) => v.name === name))]);
    setUndo(null);
    close();
  };
  // Edits are queued, so each one finds its variable in the list it changes. Undo appears once the edit is saved.
  const edit = async (find: Find, change: (list: Variable[], index: number) => Undo & { list: Variable[] } | null) => {
    const changed: { undo?: Undo | null } = {};
    const saved = await setVariables((list) => {
      const index = find(list);
      const next = index < 0 ? null : change(list, index);
      changed.undo = next;
      return next?.list ?? list;
    });
    if (saved && changed.undo) setUndo(changed.undo);
  };
  const rename = (find: Find, to: string) => edit(find, (list, index) => {
    if (list.some((v) => v.name === to)) return null;
    const from = list[index].name;
    return {
      list: list.with(index, { ...list[index], name: to }),
      text: `Renamed ${from} to ${to}`,
      revert: (now) => now.some((v) => v.name === from) ? now : now.map((v) => v.name === to ? { ...v, name: from } : v),
    };
  });
  const remove = (find: Find) => edit(find, (list, index) => {
    const variable = list[index];
    return {
      list: list.toSpliced(index, 1),
      text: `Removed ${variable.name}`,
      revert: (now) => now.some((v) => v.name === variable.name) ? now : now.toSpliced(index, 0, variable),
    };
  });

  return (
    <>
      <BackLink label="Back to projects" to="Projects" onPress={onBack} />
      <View style={{ gap: 2, paddingBottom: 16 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 18, fontWeight: "600" }}>{basename(project.root)}</Text>
        <Note>{shortPath(project.root)}</Note>
      </View>

      <SettingsSection title="1Password">
        <SettingsCard>
          <SettingsAction
            label={project.serviceAccount || "Not connected"}
            hint={project.serviceAccount ? `Vault: ${project.vault || "not chosen"}` : "Choose the vault that holds this project's credentials."}
            error={tokenError(token.data)}
            actionLabel={project.serviceAccount ? "Change" : "Connect"}
            onPress={() => setOpen(connect)}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection
        title="Variables"
        trailing={(
          <View style={{ flexDirection: "row", gap: 8, paddingBottom: 6 }}>
            <Button label="Import .env" disabled={!ready} onPress={() => setOpen({ kind: "env" })} />
            <Button primary label="Add from 1Password" disabled={!ready} onPress={() => setOpen({ kind: "vault" })} />
          </View>
        )}
      >
        <SettingsCard>
          {project.variables.length && !layout.compact ? (
            <View style={{ flexDirection: "row", gap: 8, paddingLeft: 42, paddingRight: 56, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <View style={{ flex: 1 }}><Note>From 1Password</Note></View>
              <View style={{ flex: 1 }}><Note>Name in agent</Note></View>
            </View>
          ) : null}
          {project.variables.map((variable, index) => {
            const find = finder(project.variables, variable);
            return (
              <VariableRow
                key={keyOf(project.variables, index)}
                first={index === 0}
                variable={variable}
                project={project}
                onRename={(name) => void rename(find, name)}
                onReplace={() => setOpen({ kind: "replace", find, name: variable.name })}
                onRemove={() => void remove(find)}
              />
            );
          })}
          {project.variables.length ? null : (
            <View style={{ padding: 16 }}><Note>{ready ? "No variables yet." : "Connect to 1Password to add variables."}</Note></View>
          )}
        </SettingsCard>
        {undo ? <UndoBar text={undo.text} onUndo={() => { void setVariables(undo.revert); setUndo(null); }} /> : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Note>Changes save automatically. Use Credentials in a conversation to choose what to load.</Note>
          </View>
          {project.variables.length ? (
            <Button
              label="Check again"
              accessibilityLabel="Check all fields again"
              onPress={() => void cache.invalidateQueries({ queryKey: checkKey(host.id, project.serviceAccount) })}
            />
          ) : null}
        </View>
      </SettingsSection>

      <SettingsSection title="Project">
        <SettingsCard>
          <SettingsAction
            label="Default prompt"
            hint={project.prompt.trim() || "Add instructions to the system prompt of new agents in this project."}
            actionLabel="Edit"
            onPress={() => { setPrompt(project.prompt); setOpen({ kind: "prompt" }); }}
          />
          <SettingsAction
            label="Remove project"
            hint="Removes its variables from Paseo. 1Password stays unchanged."
            actionLabel="Remove"
            onPress={onRemove}
          />
        </SettingsCard>
      </SettingsSection>

      {open?.kind === "connection" ? (
        <ConnectionPicker
          connections={connections}
          serviceAccount={open.account ?? project.serviceAccount}
          vault={project.vault}
          onPick={(serviceAccount, vault) => { void onChange((current) => ({ ...current, serviceAccount, vault })); close(); }}
          onAdd={() => setOpen({ kind: "token" })}
          onClose={close}
        />
      ) : null}
      {open?.kind === "token" ? (
        <TokenDialog
          connections={connections}
          onSaved={(name) => { onAddConnection(name); setOpen({ kind: "connection", account: name }); }}
          onClose={() => setOpen(connections.length ? connect : null)}
        />
      ) : null}
      {open?.kind === "vault" || open?.kind === "replace" ? (
        <VaultPicker
          project={project}
          replacing={open.kind === "replace" ? open.name : null}
          onAdd={add}
          onReplace={(ref) => {
            if (open.kind === "replace") {
              void setVariables((before) => {
                const index = open.find(before);
                return index < 0 ? before : before.with(index, { ...before[index], ref });
              });
            }
            setUndo(null);
            close();
          }}
          onClose={close}
        />
      ) : null}
      {open?.kind === "env" ? (
        <EnvImport
          project={project}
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
          action={{ label: "Save", onPress: () => { void onChange((current) => ({ ...current, prompt })); close(); } }}
        >
          <Note>Appended to the system prompt of new agents in this project.</Note>
          <Field
            label="Default prompt"
            multiline
            value={prompt}
            onChangeText={setPrompt}
            autoCapitalize="sentences"
            autoCorrect
            style={{ minHeight: 140, textAlignVertical: "top" }}
          />
        </Dialog>
      ) : null}
    </>
  );
}
