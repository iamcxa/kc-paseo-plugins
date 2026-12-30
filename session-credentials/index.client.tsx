import type { PluginClientContext } from "@getpaseo/plugin/client";
import { SessionCredentialsPill } from "./client/session-credentials";
import { CredentialsMarker } from "./client/credentials-marker";
import { CredentialSettings } from "./client/settings-screen";
import { credentialsMarker } from "./shared/config";

export default function contribute(client: PluginClientContext) {
  client.addSettingsScreen({
    id: "projects",
    title: "Session Credentials",
    icon: "KeyRound",
    Component: CredentialSettings,
  });
  client.addCommandCenterItem({
    id: "open-settings",
    title: "Session Credentials settings",
    icon: "KeyRound",
    context: "global",
    onSelect({ openSettings }) {
      openSettings("projects");
    },
  });
  client.addComposerPillItem({
    id: "session-credentials",
    title: "Session credentials",
    // biome-ignore lint/correctness/noComponentHookFactories: Paseo registers this host-bound component once per plugin activation.
    Component: (props) => <SessionCredentialsPill {...props} openMappings={() => client.openSettings("projects")} />,
  });
  client.addTimelineRenderer({
    kind: credentialsMarker.kind,
    version: credentialsMarker.version,
    schema: credentialsMarker.data,
    Component: CredentialsMarker,
  });
  // Paseo removes the registrations when the plugin stops.
  return () => {};
}
