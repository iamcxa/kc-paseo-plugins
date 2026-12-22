import { useMutation, useQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { Text, TextInput } from "react-native";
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
import { importConductor, listRefs, type Project, projectEnv, storeToken, testProject, tokenStatus, variableName } from "../shared/config";

type Ready = Extract<SettingsState<typeof projectEnv.schema>, { status: "ready" }>;
type HostStyle = Pick<PluginSurfaceProps, "host" | "theme">;
type Vault = { serviceAccount: string; vault: string };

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
  const tokenInput = useRef<SettingsInputHandle>(null);
  const checkToken = useRpc(tokenStatus);
  const saveToken = useRpc(storeToken);
  const browseVault = useRpc(listRefs);
  const checkMappings = useRpc(testProject);
  const importSettings = useRpc(importConductor);

  const account = draft.serviceAccount.trim();
  const vault = { serviceAccount: account, vault: draft.vault };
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
  const browse = useMutation({
    mutationFn: async (selection: Vault) => ({ ...selection, ...await browseVault(selection) }),
  });
  const test = useMutation({ mutationFn: () => checkMappings({ project: { ...draft, serviceAccount: account } }) });
  const imported = useMutation({
    mutationFn: () => importSettings({ root: draft.root }),
    onSuccess: ({ names, prompt }) => setDraft((current) => {
      const existing = new Set(current.variables.map(({ name }) => name));
      return {
        ...current,
        variables: [...current.variables, ...names.filter((name) => !existing.has(name)).map((name) => mappingFor(current.vault, name))],
        prompt: current.prompt || prompt,
      };
    }),
  });

  const change = (fields: Partial<Project>) => setDraft((current) => ({ ...current, ...fields }));
  const updateRef = (name: string, ref: string) => change({
    variables: draft.variables.map((v) => v.name === name ? { ...v, ref } : v),
  });
  const save = async (project?: Project) => {
    const projects = settings.values.projects.filter(({ root }) => root !== draft.root);
    if (project) projects.push({ ...project, serviceAccount: account });
    if (await settings.save({ projects }, revision)) onDone();
  };

  const vaultOptions = options(token.data?.vaults);
  const currentVault = browse.data?.serviceAccount === account && browse.data.vault === draft.vault;
  const refs = currentVault ? browse.data?.refs ?? [] : [];
  const unsupported = token.data?.state === "unsupported";
  const colors = theme.colors;

  return (
    <>
      <SettingsSection title={basename(draft.root)}>
        <SettingsCard>
          <SettingsRow label="Main checkout" hint={draft.root} />
          <SettingsInput
            label="1Password service account"
            hint="Keychain item name for the service account token, such as project-dev"
            initialValue={draft.serviceAccount}
            onChangeText={(serviceAccount) => { browse.reset(); change({ serviceAccount }); }}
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
              onValueChange={(name) => { browse.reset(); change({ vault: name }); }}
            />
          ) : (
            <SettingsInput
              label="Vault"
              initialValue={draft.vault}
              onChangeText={(name) => { browse.reset(); change({ vault: name }); }}
            />
          )}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Environment variables">
        <SettingsCard>
          {draft.variables.map(({ name, ref }) => refs.length ? (
            <SettingsSelect
              key={name}
              label={name}
              value={ref}
              options={options(refs.includes(ref) ? refs : [ref, ...refs])}
              onValueChange={(value) => updateRef(name, value)}
            />
          ) : (
            <SettingsInput
              key={name}
              label={name}
              initialValue={ref}
              placeholder="op://vault/item/field"
              onChangeText={(value) => updateRef(name, value)}
            />
          ))}
          {draft.variables.map(({ name }) => (
            <SettingsAction
              key={`remove-${name}`}
              label={`Remove ${name}`}
              actionLabel="Remove"
              onPress={() => change({ variables: draft.variables.filter((v) => v.name !== name) })}
            />
          ))}
          <SettingsInput label="New variable name" placeholder="NETLIFY_AUTH_TOKEN" onChangeText={setNewName} />
          <SettingsAction
            label="Add variable"
            actionLabel="Add"
            disabled={!variableName.safeParse(newName).success || draft.variables.some(({ name }) => name === newName)}
            onPress={() => change({ variables: [...draft.variables, mappingFor(draft.vault, newName)] })}
          />
          <SettingsAction
            label="Pick fields from the vault"
            hint="Lists 1Password field references."
            actionLabel={browse.isPending ? "Loading…" : "Browse vault"}
            disabled={token.data?.state !== "ok" || !draft.vault || browse.isPending}
            onPress={() => browse.mutate(vault)}
            error={browse.error?.message}
          />
          <SettingsAction
            label="Import names and prompt from Conductor"
            hint="Reads variable names and the general prompt from .conductor settings."
            actionLabel={imported.isPending ? "Importing…" : "Import"}
            disabled={imported.isPending}
            onPress={() => imported.mutate()}
            error={imported.isError ? "Could not read Conductor settings." : undefined}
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
