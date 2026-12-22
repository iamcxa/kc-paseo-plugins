import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { importStatus, itemTitle, listAccounts, startImport, type Variable } from "../shared/config";
import { type EnvEntry, parseEnv } from "../shared/env";
import { nameError } from "../shared/names";
import { Button, Choice, Dialog, inputStyle, Note, type Surface } from "./controls";

export function EnvImport({ host, theme, layout, projectName, serviceAccount, vault, taken, onImported, onClose }: Surface & {
  projectName: string;
  serviceAccount: string;
  vault: string;
  taken: string[];
  onImported(variables: Variable[]): void;
  onClose(): void;
}) {
  const [text, setText] = useState("");
  const [entries, setEntries] = useState<EnvEntry[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [accountId, setAccountId] = useState("");
  const [title, setTitle] = useState(`${projectName} .env`);
  const accounts = useRpc(listAccounts);
  const begin = useRpc(startImport);
  const poll = useRpc(importStatus);
  const delivered = useRef(false);
  const { colors } = theme;

  const accountList = useQuery({
    queryKey: ["project-env", "accounts", host.id],
    queryFn: () => accounts({}),
    enabled: entries !== null,
    retry: false,
  });
  const account = accountId || (accountList.data?.accounts.length === 1 ? accountList.data.accounts[0].id : "");
  const reasonFor = ({ name, value }: EnvEntry) => value ? nameError(name, taken) : "no value";
  const chosen = (entries ?? []).filter((entry) => !reasonFor(entry) && !skipped.includes(entry.name));

  const start = useMutation({
    mutationFn: () => begin({ accountId: account, serviceAccount, vault, title: title.trim(), entries: chosen }),
  });
  const job = useQuery({
    queryKey: ["project-env", "import", host.id, start.data?.id],
    queryFn: () => poll({ id: start.data?.id ?? "" }),
    enabled: Boolean(start.data),
    refetchInterval: ({ state }) => !state.data || state.data.state === "waiting" ? 1000 : false,
  });
  const result = start.data ? job.data : undefined;
  const waiting = start.isPending || (Boolean(start.data) && (!result || result.state === "waiting"));

  useEffect(() => {
    if (result?.state !== "saved" || delivered.current) return;
    delivered.current = true;
    onImported(result.variables);
  }, [result, onImported]);

  if (waiting) {
    return (
      <Dialog title="Approve in 1Password" onClose={onClose}>
        <Text style={{ color: colors.foreground, fontSize: 14 }}>1Password is asking you to approve on the Mac that runs Paseo.</Text>
        <Note theme={theme}>To stop, cancel the request in 1Password. If you close this and then approve, use Add from 1Password to add the variables.</Note>
      </Dialog>
    );
  }

  if (!entries) {
    const parsed = parseEnv(text);
    return (
      <Dialog
        title="Import .env"
        onClose={onClose}
        footer={<>
          <Button theme={theme} label="Cancel" onPress={onClose} />
          <Button theme={theme} primary label="Continue" disabled={!parsed.length} onPress={() => { setEntries(parsed); setText(""); }} />
        </>}
      >
        <TextInput
          multiline
          autoFocus={!layout.compact}
          value={text}
          onChangeText={setText}
          placeholder={"API_KEY=value\nDATABASE_URL=value"}
          placeholderTextColor={colors.foregroundMuted}
          accessibilityLabel=".env contents"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          style={[inputStyle(theme), { minHeight: 160, textAlignVertical: "top" }]}
        />
        <Note theme={theme}>{`Next, choose which values to save as one new item in ${vault}.`}</Note>
        {text.trim() && !parsed.length ? <Note theme={theme} danger>No variables found.</Note> : null}
      </Dialog>
    );
  }

  const problem = start.error ? "Could not start the import." : result?.state === "failed" ? result.message : null;
  const badTitle = !itemTitle.safeParse(title.trim()).success;
  return (
    <Dialog
      title="Save to 1Password"
      onClose={onClose}
      footer={<>
        <Button theme={theme} label="Cancel" onPress={onClose} />
        <Button
          theme={theme}
          primary
          label={`Save ${chosen.length} to 1Password`}
          disabled={!chosen.length || !account || badTitle}
          onPress={() => start.mutate()}
        />
      </>}
    >
      {problem ? <Note theme={theme} danger>{problem}</Note> : null}
      <View>
        {entries.map((entry) => {
          const reason = reasonFor(entry);
          const checked = !reason && !skipped.includes(entry.name);
          return (
            <Pressable
              key={entry.name}
              accessibilityRole="checkbox"
              accessibilityLabel={entry.name}
              accessibilityState={{ checked, disabled: Boolean(reason) }}
              disabled={Boolean(reason)}
              onPress={() => setSkipped((before) => checked ? [...before, entry.name] : before.filter((name) => name !== entry.name))}
              style={{ minHeight: 38, flexDirection: "row", alignItems: "center", gap: 10, opacity: reason ? 0.6 : 1 }}
            >
              <Icon name={checked ? "SquareCheck" : "Square"} size={18} color={checked ? colors.accent : colors.foregroundMuted} />
              <Text style={{ flex: 1, color: colors.foreground, fontSize: 14 }}>{entry.name}</Text>
              <Note theme={theme}>{reason ? `Skipped: ${reason.replace(`${entry.name} is `, "")}` : "••••••••"}</Note>
            </Pressable>
          );
        })}
      </View>
      <Note theme={theme}>Choose your 1Password account</Note>
      {accountList.data?.accounts.map(({ id, label }) => (
        <Choice key={id} theme={theme} label={label} selected={id === account} onPress={() => setAccountId(id)} />
      ))}
      {accountList.isPending ? <Note theme={theme}>Loading your 1Password accounts…</Note> : null}
      {accountList.isError || accountList.data?.accounts.length === 0 ? (
        <Note theme={theme} danger>No 1Password account found. Turn on the CLI integration in the 1Password app.</Note>
      ) : null}
      <Note theme={theme}>{`New item in ${vault}`}</Note>
      <TextInput
        value={title}
        onChangeText={setTitle}
        accessibilityLabel="Item name"
        autoCorrect={false}
        style={inputStyle(theme)}
      />
      {badTitle ? <Note theme={theme} danger>Use letters, digits, spaces, dots, hyphens and underscores.</Note> : null}
      <Note theme={theme}>Existing 1Password items stay unchanged.</Note>
    </Dialog>
  );
}
