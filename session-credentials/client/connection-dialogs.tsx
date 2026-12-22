import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { ExternalLink, TextInput } from "@getpaseo/plugin/client/ui";
import { storeToken } from "../shared/config";
import { Button, Choice, Dialog, inputStyle, Note, type Surface } from "./controls";
import { checkKey, tokenKey, tokenLabel, useToken } from "./queries";

/** Adds a connection, or replaces the token of an existing one. */
export function TokenDialog({ host, theme, connection, connections, onSaved, onClose }: Surface & {
  connection?: string;
  connections: string[];
  onSaved(name: string): void;
  onClose(): void;
}) {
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
  const problem = used ? `${account} already exists. Use Replace token to change it.` : store.error?.message ?? (store.data && store.data.state !== "ok" ? tokenLabel[store.data.state] : null);
  return (
    <Dialog
      title={connection ? `Replace the token for ${connection}` : "Add a 1Password connection"}
      onClose={onClose}
      footer={<>
        <Button theme={theme} label="Cancel" onPress={onClose} />
        <Button
          theme={theme}
          primary
          label={store.isPending ? "Connecting…" : "Connect"}
          disabled={!account || used || !token.trim() || store.isPending}
          onPress={() => store.mutate()}
        />
      </>}
    >
      {connection ? null : (
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Connection name, such as shop-dev-read"
          placeholderTextColor={theme.colors.foregroundMuted}
          accessibilityLabel="Connection name"
          autoCapitalize="none"
          autoCorrect={false}
          style={inputStyle(theme)}
        />
      )}
      <TextInput
        value={token}
        onChangeText={setToken}
        secureTextEntry
        placeholder="Service account token (ops_…)"
        placeholderTextColor={theme.colors.foregroundMuted}
        accessibilityLabel="Service account token"
        autoCapitalize="none"
        autoCorrect={false}
        style={inputStyle(theme)}
      />
      <Note theme={theme}>Stored in the macOS Keychain on this Paseo host. Read access to the vault is enough.</Note>
      {connection ? null : (
        <ExternalLink href="https://developer.1password.com/docs/service-accounts/get-started">How to create a service account</ExternalLink>
      )}
      {problem ? <Note theme={theme} danger>{problem}</Note> : null}
    </Dialog>
  );
}

export function ConnectionPicker({ connections, serviceAccount, vault, onPick, onAdd, onClose, ...surface }: Surface & {
  connections: string[];
  serviceAccount: string;
  vault: string;
  onPick(serviceAccount: string, vault: string): void;
  onAdd(): void;
  onClose(): void;
}) {
  const { host, theme } = surface;
  const [account, setAccount] = useState(serviceAccount || (connections.length === 1 ? connections[0] : ""));
  const token = useToken(host.id, account);
  const vaults = token.data?.vaults ?? [];
  const [picked, setPicked] = useState(vault);
  const only = vaults.length === 1 ? vaults[0] : "";
  const chosen = vaults.includes(picked) ? picked : only;
  return (
    <Dialog
      title="Connect to 1Password"
      onClose={onClose}
      footer={<>
        <Button theme={theme} label="Cancel" onPress={onClose} />
        <Button theme={theme} primary label="Use this vault" disabled={!chosen} onPress={() => onPick(account, chosen)} />
      </>}
    >
      <Note theme={theme}>Choose a connection</Note>
      {connections.map((name) => (
        <Choice key={name} theme={theme} label={name} selected={name === account} onPress={() => setAccount(name)} />
      ))}
      {connections.length ? null : <Note theme={theme}>No connections yet. Add one to continue.</Note>}
      <View style={{ alignItems: "flex-start" }}>
        <Button theme={theme} label="Add connection" onPress={onAdd} />
      </View>
      {account ? <Note theme={theme}>Choose a vault</Note> : null}
      {account && token.isPending ? <Note theme={theme}>Loading vaults…</Note> : null}
      {token.data && token.data.state !== "ok" ? <Note theme={theme} danger>{tokenLabel[token.data.state]}</Note> : null}
      {vaults.map((name) => (
        <Choice
          key={name}
          theme={theme}
          label={name}
          selected={name === chosen}
          onPress={() => setPicked(name)}
        />
      ))}
    </Dialog>
  );
}
