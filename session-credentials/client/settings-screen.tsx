import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { type PluginSurfaceProps, type SettingsState, usePaseo, useRpc, useSettings } from "@getpaseo/plugin/client";
import { Icon, SettingsAction, SettingsCard, SettingsRow, SettingsSection, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { type Project, projectRoots, settingsDocument } from "../shared/config";
import { Button, Choice, Dialog, inputStyle, Note, type Surface } from "./controls";
import { TokenDialog } from "./connection-dialogs";
import { basename, ProjectPage, shortPath } from "./project-page";
import { checkKey, tokenLabel, useToken } from "./queries";
import { requestProject, useRequestedProject } from "./requested-project";

type Settings = SettingsState<typeof settingsDocument.schema>;
type Ready = Extract<Settings, { status: "ready" }>;
type Values = Ready["values"];

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
/** Lists the projects' connections too, so one stays visible after its last project is removed. */
const withConnections = (values: Values): Values => ({
  ...values,
  connections: [...new Set([...values.connections, ...values.projects.map((p) => p.serviceAccount)])].filter(Boolean).sort(),
});
const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

/** Applies edits one at a time, each to the newest saved document. */
function useCommit(settings: Settings) {
  const latest = useRef(settings);
  latest.current = settings;
  const queue = useRef<Promise<void>>(Promise.resolve());
  const toast = useToast();
  return useCallback((update: (values: Values) => Values) => {
    queue.current = queue.current.then(async () => {
      for (const retry of [true, false]) {
        const current = latest.current;
        if (current.status === "ready" && await current.save(update(withConnections(current.values)), current.revision)) {
          await settled();
          return;
        }
        if (retry) {
          await current.reload();
          await settled();
        }
      }
      toast.error("Could not save the change. Try again.");
    });
  }, [toast]);
}

function AddProject({ configured, onPick, onClose, host, theme }: Surface & {
  configured: string[];
  onPick(root: string): void;
  onClose(): void;
}) {
  const [query, setQuery] = useState("");
  const paseo = usePaseo();
  const resolve = useRpc(projectRoots);
  const { data, isPending, isError } = useQuery({
    queryKey: ["project-env", "roots", host.id],
    queryFn: async () => {
      const { projects } = await paseo.projects.list();
      return (await resolve({ paths: projects.map((p) => p.projectRootPath) })).roots;
    },
    retry: false,
  });
  const roots = (data ?? []).filter((root) => !configured.includes(root) && root.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Dialog title="Add project" onClose={onClose}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search projects"
        placeholderTextColor={theme.colors.foregroundMuted}
        accessibilityLabel="Search projects"
        autoCapitalize="none"
        autoCorrect={false}
        style={inputStyle(theme)}
      />
      <Note theme={theme}>Worktrees share their main project's variables.</Note>
      {isPending ? <Note theme={theme}>Loading projects…</Note> : null}
      {isError ? <Note theme={theme} danger>Could not load projects.</Note> : null}
      {data && !roots.length ? <Note theme={theme}>No projects to add.</Note> : null}
      <View>
        {roots.map((root) => <Choice key={root} theme={theme} label={basename(root)} hint={shortPath(root)} onPress={() => onPick(root)} />)}
      </View>
    </Dialog>
  );
}

function ProjectRow({ project, first, onPress, host, theme }: Surface & { project: Project; first: boolean; onPress(): void }) {
  const cache = useQueryClient();
  // Opening the list should not read secrets, so this only reports checks already made.
  const failed = project.variables.filter(({ ref }) =>
    cache.getQueryData(checkKey(host.id, project.serviceAccount, ref)) === false).length;
  const { colors } = theme;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${basename(project.root)}`}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: colors.foreground, fontSize: 14 }}>{basename(project.root)}</Text>
        <Note theme={theme}>{shortPath(project.root)}</Note>
        <Note theme={theme}>{`${plural(project.variables.length, "variable")} · ${project.serviceAccount || "Not connected"}`}</Note>
      </View>
      {failed ? <Note theme={theme} danger>{`${failed} cannot be read`}</Note> : null}
      <Icon name="ChevronRight" size={16} color={colors.foregroundMuted} />
    </Pressable>
  );
}

function ConnectionRow({ name, uses, onReplace, onRemove, host, theme }: Surface & {
  name: string; uses: number; onReplace(): void; onRemove(): void;
}) {
  const token = useToken(host.id, name);
  const state = token.data?.state;
  const usage = uses ? `used by ${plural(uses, "project")}` : "not used";
  return (
    <SettingsRow
      label={name}
      hint={`${!state ? "Checking…" : state === "ok" ? tokenLabel.ok : "Not connected"} · ${usage}`}
      error={state && state !== "ok" ? tokenLabel[state] : null}
    >
      <View style={{ flexDirection: "row", gap: 8 }}>
        {uses ? null : <Button theme={theme} label="Remove" accessibilityLabel={`Remove ${name}`} onPress={onRemove} />}
        <Button theme={theme} label="Replace token" accessibilityLabel={`Replace token for ${name}`} onPress={onReplace} />
      </View>
    </SettingsRow>
  );
}

function Home({ settings, ...surface }: Surface & { settings: Ready }) {
  const [openRoot, setOpenRoot] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ kind: "project" } | { kind: "token"; connection?: string } | null>(null);
  const [removed, setRemoved] = useState<Project | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [forgotten, setForgotten] = useState<string | null>(null);
  const commit = useCommit(settings);
  const { theme } = surface;
  const { projects, connections } = withConnections(settings.values);
  const addConnection = (name: string) => commit((values) =>
    values.connections.includes(name) ? values : { ...values, connections: [...values.connections, name] });
  const changeOpen = useCallback((update: (project: Project) => Project) => commit((values) => ({
    ...values,
    projects: values.projects.map((p) => p.root === openRoot ? update(p) : p),
  })), [commit, openRoot]);

  const addProject = (root: string) => {
    commit((values) => values.projects.some((p) => p.root === root) ? values : {
      ...values, projects: [...values.projects, { root, serviceAccount: "", vault: "", variables: [], prompt: "" }],
    });
    setRemoved(null);
    setOpenRoot(root);
    setDialog(null);
  };
  const requested = useRequestedProject();
  useEffect(() => {
    if (!requested) return;
    requestProject(null);
    setDialog(null);
    setOpenRoot(requested);
    setMissing(requested);
  }, [requested]);

  const current = projects.find(({ root }) => root === openRoot);
  if (current) {
    return (
      <ProjectPage
        {...surface}
        key={current.root}
        project={current}
        connections={connections}
        onChange={changeOpen}
        onAddConnection={addConnection}
        onRemove={() => {
          setMissing(null);
          commit((values) => {
            setRemoved(values.projects.find((p) => p.root === current.root) ?? null);
            return { ...values, projects: values.projects.filter((p) => p.root !== current.root) };
          });
          setOpenRoot(null);
        }}
        onBack={() => setOpenRoot(null)}
      />
    );
  }

  return (
    <>
      {missing && !projects.some(({ root }) => root === missing) ? (
        <SettingsSection title="This conversation">
          <SettingsCard>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text style={{ color: theme.colors.foreground, fontSize: 14 }}>{`${basename(missing)} is not set up`}</Text>
                <Note theme={theme}>{shortPath(missing)}</Note>
              </View>
              <Button theme={theme} primary label="Set up" accessibilityLabel={`Set up ${basename(missing)}`} onPress={() => addProject(missing)} />
            </View>
          </SettingsCard>
        </SettingsSection>
      ) : null}
      <SettingsSection
        title="Projects"
        trailing={<View style={{ paddingBottom: 6 }}><Button theme={theme} primary={!projects.length} label="Add project" onPress={() => setDialog({ kind: "project" })} /></View>}
      >
        <SettingsCard>
          {projects.map((project, index) => (
            <ProjectRow
              {...surface}
              key={project.root}
              project={project}
              first={index === 0}
              onPress={() => { setRemoved(null); setOpenRoot(project.root); }}
            />
          ))}
          {projects.length ? null : <View style={{ padding: 16 }}><Note theme={theme}>Add a project, connect its 1Password vault, then choose the variables its conversations can load.</Note></View>}
        </SettingsCard>
        {removed ? (
          <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Note theme={theme}>{`Removed ${basename(removed.root)}`}</Note>
            <Button
              theme={theme}
              label="Undo"
              onPress={() => {
                commit((values) => values.projects.some((p) => p.root === removed.root)
                  ? values : { ...values, projects: [...values.projects, removed] });
                setRemoved(null);
              }}
            />
          </View>
        ) : null}
      </SettingsSection>

      {connections.length || forgotten ? <SettingsSection
        title="1Password connections"
        trailing={<View style={{ paddingBottom: 6 }}><Button theme={theme} label="Add connection" onPress={() => setDialog({ kind: "token" })} /></View>}
      >
        <SettingsCard>
          {connections.map((name) => (
            <ConnectionRow
              {...surface}
              key={name}
              name={name}
              uses={projects.filter((p) => p.serviceAccount === name).length}
              onReplace={() => setDialog({ kind: "token", connection: name })}
              onRemove={() => {
                commit((values) => ({ ...values, connections: values.connections.filter((c) => c !== name) }));
                setForgotten(name);
              }}
            />
          ))}
          {connections.length ? null : <View style={{ padding: 16 }}><Note theme={theme}>No connections yet.</Note></View>}
        </SettingsCard>
        {forgotten && !connections.includes(forgotten) ? (
          <Note theme={theme}>
            {`Removed ${forgotten} from this list. Its token is still in the macOS Keychain. Delete it there, or revoke it in 1Password, to end access.`}
          </Note>
        ) : null}
      </SettingsSection> : null}

      {dialog?.kind === "project" ? (
        <AddProject
          {...surface}
          configured={projects.map(({ root }) => root)}
          onPick={addProject}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "token" ? (
        <TokenDialog
          {...surface}
          connection={dialog.connection}
          connections={connections}
          onSaved={(name) => { addConnection(name); setDialog(null); }}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </>
  );
}

export function CredentialSettings({ host, theme, layout }: PluginSurfaceProps) {
  const settings = useSettings(settingsDocument);
  // Keep the screen mounted through a reload, so an open dialog survives a save conflict.
  const shown = useRef<Ready | null>(null);
  if (settings.status === "ready") shown.current = settings;
  const ready = settings.status === "ready" ? settings : settings.status === "loading" ? shown.current : null;
  if (ready) return <Home settings={ready} host={host} theme={theme} layout={layout} />;
  if (settings.status === "loading") return <Note theme={theme}>Loading…</Note>;
  return (
    <SettingsSection title="Projects">
      <SettingsAction label="Could not load project settings" actionLabel="Retry" onPress={settings.reload} error={"error" in settings ? settings.error : undefined} />
    </SettingsSection>
  );
}
