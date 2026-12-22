import type { PluginClientContext } from "@getpaseo/plugin/client";
import { SessionCredentialsPill } from "./client/session-credentials";
import { CredentialSettings } from "./client/settings-screen";

export default function contribute(client: PluginClientContext) {
  const removeSettings = client.addSettingsScreen({
    id: "projects",
    title: "Session Credentials",
    icon: "KeyRound",
    Component: CredentialSettings,
  });
  const removeCommand = client.addCommandCenterItem({
    id: "open-settings",
    title: "Session Credentials settings",
    icon: "KeyRound",
    context: "global",
    onSelect({ openSettings }) {
      openSettings("projects");
    },
  });
  const removePill = client.addComposerPillItem({
    id: "session-credentials",
    title: "Session credentials",
    // biome-ignore lint/correctness/noComponentHookFactories: Paseo registers this host-bound component once per plugin activation.
    Component: (props) => <SessionCredentialsPill {...props} openMappings={() => client.openSettings("projects")} />,
  });
  return () => {
    removePill();
    removeCommand();
    removeSettings();
  };
}
