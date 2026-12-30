import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import { storeToken } from "../shared/config";
import { Button, Choice, Dialog, Field, Note, useSurface } from "./controls";
import { checkKey, tokenError, tokenKey, useToken } from "./queries";

/** Adds a connection, or replaces the token of an existing one. */
export function TokenDialog({ connection, connections, onSaved, onClose }: {
  connection?: string;
  connections: string[];
  onSaved(name: string): void;
  onClose(): void;
}) {
  const { host } = useSurface();
  const [name, setName] = useState(connection ?? "");
  const [token, setToken] = useState("");
  const cache = useQueryClient();
  const save = useRpc(storeToken);
  const account = name.trim();
  const store = useMutation({
    mutationFn: () => save({ serviceAccount: account, token }),
    onSuccess: (status) => {
      // The host keeps the earlier token when the new one fails.
      if (status.state !== "ok") return;
      cache.setQueryData(tokenKey(host.id, account), status);
      void cache.invalidateQueries({ queryKey: checkKey(host.id, account) });
      onSaved(account);
    },
  });
  const used = !connection && connections.includes(account);
  const problem = used ? `${account} already exists. Use Replace token to change it.` : store.error?.message ?? tokenError(store.data);
  return (
    <Dialog
      title={connection ? `Replace the token for ${connection}` : "Add a 1Password connection"}
      onClose={onClose}
      action={{
        label: store.isPending ? "Connecting…" : "Connect",
        disabled: !account || used || !token.trim() || store.isPending,
        onPress: () => store.mutate(),
      }}
    >
      {connection ? null : (
        <Field label="Connection name" value={name} onChangeText={setName} placeholder="Connection name, such as shop-dev-read" />
      )}
      <Field label="Service account token" value={token} onChangeText={setToken} secureTextEntry placeholder="Service account token (ops_…)" />
      <Note>Saved on this Paseo host: in the Keychain on macOS, in a file only your user can read on Linux. Read access to the vault is enough.</Note>
      {connection ? null : (
        <ExternalLink href="https://developer.1password.com/docs/service-accounts/get-started">How to create a service account</ExternalLink>
      )}
      {problem ? <Note danger>{problem}</Note> : null}
    </Dialog>
  );
}

export function ConnectionPicker({ connections, serviceAccount, vault, onPick, onAdd, onClose }: {
  connections: string[];
  serviceAccount: string;
  vault: string;
  onPick(serviceAccount: string, vault: string): void;
  onAdd(): void;
  onClose(): void;
}) {
  const [account, setAccount] = useState(serviceAccount || (connections.length === 1 ? connections[0] : ""));
  const token = useToken(account);
  const vaults = token.data?.vaults ?? [];
  const [picked, setPicked] = useState(vault);
  const only = vaults.length === 1 ? vaults[0] : "";
  const chosen = vaults.includes(picked) ? picked : only;
  return (
    <Dialog
      title="Connect to 1Password"
      onClose={onClose}
      action={{ label: "Use this vault", disabled: !chosen, onPress: () => onPick(account, chosen) }}
    >
      <Note>Choose a connection</Note>
      {connections.map((name) => (
        <Choice key={name} label={name} mark="radio" checked={name === account} onPress={() => setAccount(name)} />
      ))}
      {connections.length ? null : <Note>No connections yet. Add one to continue.</Note>}
      <View style={{ alignItems: "flex-start" }}>
        <Button label="Add connection" onPress={onAdd} />
      </View>
      {account ? <Note>Choose a vault</Note> : null}
      {account && token.isPending ? <Note>Loading vaults…</Note> : null}
      {tokenError(token.data) ? <Note danger>{tokenError(token.data)}</Note> : null}
      {vaults.map((name) => (
        <Choice key={name} label={name} mark="radio" checked={name === chosen} onPress={() => setPicked(name)} />
      ))}
    </Dialog>
  );
}
