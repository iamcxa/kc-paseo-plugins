import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { type PluginSurfaceProps, type SettingsState, usePaseo, useRpc, useSettings } from "@getpaseo/plugin/client";
import { Icon, SettingsAction, SettingsCard, SettingsRow, SettingsSection, useToast } from "@getpaseo/plugin/client/ui";
import { type Project, projectRoots, settingsDocument } from "../shared/config";
import { basename, shortPath } from "../shared/names";
import { Button, Choice, Dialog, Field, Note, SurfaceContext, UndoBar, useSurface } from "./controls";
import { TokenDialog } from "./connection-dialogs";
import { ProjectPage } from "./project-page";
import { checkKey, tokenError, useToken } from "./queries";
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
/** Applies edits one at a time, each to the newest saved document. */
function useCommit(settings: Ready) {
  const latest = useRef(settings);
  latest.current = settings;
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const toast = useToast();
  /** Saving and reloading settle before the screen shows the new document. */
  const shows = async (stale: string) => {
    for (let wait = 0; wait < 40 && latest.current.revision === stale; wait++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };
  return (update: (values: Values) => Values): Promise<boolean> => {
    const saved = queue.current.then(async () => {
      for (const retry of [true, false]) {
        const { values, revision, save, reload } = latest.current;
        const next = update(withConnections(values));
        if (JSON.stringify(next) === JSON.stringify(values)) return true;
        if (await save(next, revision)) {
          await shows(revision);
          return true;
        }
        if (retry) {
          await reload();
          await shows(revision);
        }
      }
      return false;
    }).catch(() => false).then((ok) => {
      if (!ok) toast.error("Could not save the change. Try again.");
      return ok;
    });
    queue.current = saved;
    return saved;
  };
}

function AddProject({ configured, onPick, onClose }: {
  configured: string[];
  onPick(root: string): void;
  onClose(): void;
}) {
  const { host } = useSurface();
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
      <Field label="Search projects" value={query} onChangeText={setQuery} placeholder="Search projects" />
      <Note>Worktrees share their main project's variables.</Note>
      {isPending ? <Note>Loading projects…</Note> : null}
      {isError ? <Note danger>Could not load projects.</Note> : null}
      {data && !roots.length ? <Note>No projects to add.</Note> : null}
      <View>
        {roots.map((root) => <Choice key={root} label={basename(root)} hint={shortPath(root)} onPress={() => onPick(root)} />)}
      </View>
    </Dialog>
  );
}

function ProjectRow({ project, first, onPress }: { project: Project; first: boolean; onPress(): void }) {
  const { host, theme: { colors } } = useSurface();
  const cache = useQueryClient();
  // Opening the list should not read secrets, so this only reports checks already made.
  const failed = project.variables.filter(({ ref }) =>
    cache.getQueryData(checkKey(host.id, project.serviceAccount, ref)) === false).length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${basename(project.root)}`}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: colors.foreground, fontSize: 14 }}>{basename(project.root)}</Text>
        <Note>{shortPath(project.root)}</Note>
        <Note>{`${plural(project.variables.length, "variable")} · ${project.serviceAccount || "Not connected"}`}</Note>
      </View>
      {failed ? <Note danger>{`${failed} cannot be read`}</Note> : null}
      <Icon name="ChevronRight" size={16} color={colors.foregroundMuted} />
    </Pressable>
  );
}

function ConnectionRow({ name, uses, onReplace, onRemove }: { name: string; uses: number; onReplace(): void; onRemove(): void }) {
  const { data } = useToken(name);
  const usage = uses ? `used by ${plural(uses, "project")}` : "not used";
  return (
    <SettingsRow
      label={name}
      hint={`${!data ? "Checking…" : data.state === "ok" ? "Connected" : "Not connected"} · ${usage}`}
      error={tokenError(data)}
    >
      <View style={{ flexDirection: "row", gap: 8 }}>
        {uses ? null : <Button label="Remove" accessibilityLabel={`Remove ${name}`} onPress={onRemove} />}
        <Button label="Replace token" accessibilityLabel={`Replace token for ${name}`} onPress={onReplace} />
      </View>
    </SettingsRow>
  );
}

function Home({ settings }: { settings: Ready }) {
  const [openRoot, setOpenRoot] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ kind: "project" } | { kind: "token"; connection?: string } | null>(null);
  const [removed, setRemoved] = useState<Project | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [forgotten, setForgotten] = useState<string | null>(null);
  const commit = useCommit(settings);
  const { colors } = useSurface().theme;
  const { projects, connections } = withConnections(settings.values);
  const addConnection = (name: string) => commit((values) =>
    values.connections.includes(name) ? values : { ...values, connections: [...values.connections, name] });

  const insert = (project: Project) => {
    commit((values) => values.projects.some((p) => p.root === project.root) ? values : { ...values, projects: [...values.projects, project] });
    setRemoved(null);
  };
  const addProject = (root: string) => {
    insert({ root, serviceAccount: "", vault: "", variables: [], prompt: "" });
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
        key={current.root}
        project={current}
        connections={connections}
        onChange={(update) => commit((values) => ({ ...values, projects: values.projects.map((p) => p.root === current.root ? update(p) : p) }))}
        onAddConnection={addConnection}
        onRemove={() => {
          setMissing(null);
          let project: Project | undefined;
          void commit((values) => {
            project = values.projects.find((p) => p.root === current.root);
            return { ...values, projects: values.projects.filter((p) => p.root !== current.root) };
          }).then((saved) => { if (saved) setRemoved(project ?? null); });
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
                <Text style={{ color: colors.foreground, fontSize: 14 }}>{`${basename(missing)} is not set up`}</Text>
                <Note>{shortPath(missing)}</Note>
              </View>
              <Button primary label="Set up" accessibilityLabel={`Set up ${basename(missing)}`} onPress={() => addProject(missing)} />
            </View>
          </SettingsCard>
        </SettingsSection>
      ) : null}
      <SettingsSection
        title="Projects"
        trailing={<View style={{ paddingBottom: 6 }}><Button primary={!projects.length} label="Add project" onPress={() => setDialog({ kind: "project" })} /></View>}
      >
        <SettingsCard>
          {projects.map((project, index) => (
            <ProjectRow
              key={project.root}
              project={project}
              first={index === 0}
              onPress={() => { setRemoved(null); setOpenRoot(project.root); }}
            />
          ))}
          {projects.length ? null : <View style={{ padding: 16 }}><Note>Add a project, connect its 1Password vault, then choose the variables its conversations can load.</Note></View>}
        </SettingsCard>
        {removed ? <UndoBar text={`Removed ${basename(removed.root)}`} onUndo={() => insert(removed)} /> : null}
      </SettingsSection>

      {connections.length || forgotten ? <SettingsSection
        title="1Password connections"
        trailing={<View style={{ paddingBottom: 6 }}><Button label="Add connection" onPress={() => setDialog({ kind: "token" })} /></View>}
      >
        <SettingsCard>
          {connections.map((name) => (
            <ConnectionRow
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
          {connections.length ? null : <View style={{ padding: 16 }}><Note>No connections yet.</Note></View>}
        </SettingsCard>
        {forgotten && !connections.includes(forgotten) ? (
          <Note>
            {`Removed ${forgotten} from this list. Its token is still in the macOS Keychain. Delete it there, or revoke it in 1Password, to end access.`}
          </Note>
        ) : null}
      </SettingsSection> : null}

      {dialog?.kind === "project" ? (
        <AddProject configured={projects.map(({ root }) => root)} onPick={addProject} onClose={() => setDialog(null)} />
      ) : null}
      {dialog?.kind === "token" ? (
        <TokenDialog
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
  if (ready || settings.status === "loading") {
    return <SurfaceContext value={{ host, theme, layout }}>{ready ? <Home settings={ready} /> : <Note>Loading…</Note>}</SurfaceContext>;
  }
  return (
    <SettingsSection title="Projects">
      <SettingsAction label="Could not load project settings" actionLabel="Retry" onPress={settings.reload} error={"error" in settings ? settings.error : undefined} />
    </SettingsSection>
  );
}
