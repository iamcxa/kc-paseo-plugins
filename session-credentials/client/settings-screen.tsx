import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { type PluginSurfaceProps, type SettingsState, usePaseo, useRpc, useSettings } from "@getpaseo/plugin/client";
import {
  SettingsAction,
  SettingsCard,
  SettingsInput,
  type SettingsInputHandle,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
} from "@getpaseo/plugin/client/ui";
import { type Project, projectEnv, storeToken, testProject, tokenStatus, variableName } from "../shared/config";
import { VaultPicker } from "./vault-picker";

type Ready = Extract<SettingsState<typeof projectEnv.schema>, { status: "ready" }>;
type HostStyle = Pick<PluginSurfaceProps, "host" | "theme">;

const tokenLabel = {
  missing: "No token in Keychain",
  truncated: "The token looks truncated. Save a fresh copy.",
  invalid: "Could not connect to 1Password with this token",
  ok: "Connected to 1Password",
  unsupported: "Credentials require a macOS Paseo host",
};

const basename = (path: string) => path.split("/").filter(Boolean).pop() ?? path;
const options = (values: string[] = []) => values.map((value) => ({ label: value, value }));
const mappingFor = (vault: string, name: string) => ({ name, ref: `op://${vault || "VAULT"}/${name}/credential` });

function ProjectEditor({ settings, initial, theme, host, onDone }: HostStyle & {
  settings: Ready;
  initial: Project;
  onDone(): void;
}) {
  const [draft, setDraft] = useState(initial);
  const [revision] = useState(settings.revision);
  const [newName, setNewName] = useState("");
  const [tokenDraft, setTokenDraft] = useState("");
  const [picking, setPicking] = useState<{ target: string | null } | null>(null);
  const tokenInput = useRef<SettingsInputHandle>(null);
  const nameInput = useRef<SettingsInputHandle>(null);
  const checkToken = useRpc(tokenStatus);
  const saveToken = useRpc(storeToken);
  const checkMappings = useRpc(testProject);

  const account = draft.serviceAccount.trim();
  const token = useQuery({
    queryKey: ["project-env", "token", host.id, account],
    queryFn: () => checkToken({ serviceAccount: account }),
    enabled: Boolean(account),
  });
  const store = useMutation({
    mutationFn: () => saveToken({ serviceAccount: account, token: tokenDraft }),
    onSuccess: () => {
      tokenInput.current?.replaceText("");
      setTokenDraft("");
      void token.refetch();
    },
  });
  const test = useMutation({ mutationFn: () => checkMappings({ project: { ...draft, serviceAccount: account } }) });
  const change = (fields: Partial<Project>) => setDraft((current) => ({ ...current, ...fields }));
  const pick = (name: string, ref: string) => {
    const mapped = draft.variables.some((v) => v.name === name);
    change({
      variables: mapped
        ? draft.variables.map((v) => v.name === name ? { ...v, ref } : v)
        : [...draft.variables, { name, ref }],
    });
    if (name === newName.trim()) {
      nameInput.current?.replaceText("");
      setNewName("");
    }
    setPicking(null);
  };
  const save = async (project?: Project) => {
    const projects = settings.values.projects.filter(({ root }) => root !== draft.root);
    if (project) projects.push({ ...project, serviceAccount: account });
    if (await settings.save({ projects }, revision)) onDone();
  };

  const vaultOptions = options(token.data?.vaults);
  const canBrowse = token.data?.state === "ok" && Boolean(draft.vault);
  const unsupported = token.data?.state === "unsupported";
  const colors = theme.colors;

  return (
    <>
      {picking ? (
        <VaultPicker
          host={host}
          theme={theme}
          serviceAccount={account}
          vault={draft.vault}
          target={picking.target}
          existing={draft.variables.map(({ name }) => name)}
          onPick={pick}
          onClose={() => setPicking(null)}
        />
      ) : null}
      <SettingsSection title={basename(draft.root)}>
        <SettingsCard>
          <SettingsRow label="Main checkout" hint={draft.root} />
          <SettingsInput
            label="1Password service account"
            hint="Keychain item name for the service account token, such as project-dev"
            initialValue={draft.serviceAccount}
            onChangeText={(serviceAccount) => change({ serviceAccount })}
          />
          <SettingsRow label={token.data ? tokenLabel[token.data.state] : account ? "Checking token…" : "Token"} />
          <SettingsInput
            ref={tokenInput}
            label="Service account token"
            hint="Stored in the Keychain on this Paseo host."
            placeholder="ops_…"
            secureTextEntry
            initialValue=""
            disabled={unsupported}
            onChangeText={setTokenDraft}
            error={store.error?.message}
          />
          <SettingsAction
            label="Save token to Keychain"
            actionLabel={store.isPending ? "Saving…" : "Save token"}
            disabled={unsupported || !account || !tokenDraft.trim() || store.isPending}
            onPress={() => store.mutate()}
          />
          {vaultOptions.length ? (
            <SettingsSelect
              label="Vault"
              value={draft.vault}
              options={vaultOptions}
              onValueChange={(name) => change({ vault: name })}
            />
          ) : (
            <SettingsInput
              label="Vault"
              initialValue={draft.vault}
              onChangeText={(name) => change({ vault: name })}
            />
          )}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Environment variables">
        <SettingsCard>
          {draft.variables.map(({ name, ref }) => (
            <SettingsRow key={name} label={name} hint={ref}>
              <View style={{ flexDirection: "row", gap: 16 }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Choose a field for ${name}`}
                  disabled={!canBrowse}
                  onPress={() => setPicking({ target: name })}
                  style={{ opacity: canBrowse ? 1 : 0.4 }}
                >
                  <Text style={{ color: colors.foreground }}>Choose field</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${name}`}
                  onPress={() => change({ variables: draft.variables.filter((v) => v.name !== name) })}
                >
                  <Text style={{ color: colors.foregroundMuted }}>Remove</Text>
                </Pressable>
              </View>
            </SettingsRow>
          ))}
          <SettingsInput ref={nameInput} label="New variable name" placeholder="NETLIFY_AUTH_TOKEN" onChangeText={setNewName} />
          <SettingsAction
            label="Add variable"
            actionLabel="Add"
            disabled={!variableName.safeParse(newName).success || draft.variables.some(({ name }) => name === newName)}
            onPress={() => change({ variables: [...draft.variables, mappingFor(draft.vault, newName)] })}
          />
          <SettingsAction
            label="Pick a field from the vault"
            hint={canBrowse ? "Adds a variable for the field you choose." : "Connect to 1Password and choose a vault first."}
            actionLabel="Browse vault"
            disabled={!canBrowse}
            onPress={() => setPicking({ target: newName.trim() || null })}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Default prompt for new agents">
        <TextInput
          multiline
          value={draft.prompt}
          placeholder="Appended to the system prompt of new agents in this project"
          placeholderTextColor={colors.foregroundMuted}
          onChangeText={(prompt) => change({ prompt })}
          style={{
            color: colors.foreground, borderColor: colors.border, borderWidth: 1,
            borderRadius: 8, padding: 10, minHeight: 120, textAlignVertical: "top",
          }}
        />
      </SettingsSection>

      <SettingsSection title="Check and save">
        <SettingsCard>
          <SettingsAction
            label="Check mapped fields"
            hint="Shows whether each field can be read."
            actionLabel={test.isPending ? "Testing…" : "Test"}
            disabled={unsupported || test.isPending}
            onPress={() => test.mutate()}
            error={test.isError ? "Could not check mappings." : undefined}
          />
          {test.data?.results.map(({ name, ok, error }) => (
            <SettingsRow key={name} label={name} hint={ok ? "Readable" : error} />
          ))}
          <SettingsAction
            label="Save this project"
            actionLabel="Save"
            disabled={settings.saving}
            onPress={() => void save(draft)}
            error={settings.saveError ?? undefined}
          />
          <SettingsAction label="Discard changes" actionLabel="Discard" onPress={onDone} />
          <SettingsAction label="Stop managing this project" actionLabel="Remove" onPress={() => void save()} />
        </SettingsCard>
        <Text style={{ color: colors.foregroundMuted }}>Use Credentials in a conversation to choose which variables to load.</Text>
      </SettingsSection>
    </>
  );
}

function Projects({ settings, ...surface }: HostStyle & { settings: Ready }) {
  const [editing, setEditing] = useState<Project | null>(null);
  const paseo = usePaseo();
  const { data } = useQuery({ queryKey: ["project-env", "projects", surface.host.id], queryFn: () => paseo.projects.list() });
  const configured = settings.values.projects;
  const candidates = (data?.projects ?? []).filter((p) => !configured.some((c) => c.root === p.projectRootPath));

  if (editing) {
    return <ProjectEditor
      {...surface}
      settings={settings}
      initial={editing}
      onDone={() => { setEditing(null); void settings.reload(); }}
    />;
  }

  return (
    <SettingsSection title="Projects">
      <SettingsCard>
        {configured.map((project) => (
          <SettingsAction
            key={project.root}
            label={basename(project.root)}
            hint={`${project.variables.length} variables · ${project.serviceAccount || "No service account"}`}
            actionLabel="Edit"
            onPress={() => setEditing(project)}
          />
        ))}
        {candidates.length > 0 && (
          <SettingsSelect
            label="Add a project"
            value=""
            options={[{ label: "Choose…", value: "" }, ...candidates.map((p) => ({ label: p.projectDisplayName, value: p.projectRootPath }))]}
            onValueChange={(root) => root && setEditing({ root, serviceAccount: "", vault: "", variables: [], prompt: "" })}
          />
        )}
      </SettingsCard>
    </SettingsSection>
  );
}

export function ProjectEnvSettings({ host, theme }: PluginSurfaceProps) {
  const settings = useSettings(projectEnv);
  if (settings.status === "ready") return <Projects settings={settings} host={host} theme={theme} />;
  if (settings.status === "loading") return <Text style={{ color: theme.colors.foreground }}>Loading…</Text>;
  return (
    <SettingsSection title="Projects">
      <SettingsAction label="Could not load project settings" actionLabel="Retry" onPress={settings.reload} error={settings.error} />
    </SettingsSection>
  );
}
