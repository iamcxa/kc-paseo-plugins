import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { type ImportResult, importStatus, itemTitle, listAccounts, type Project, startImport, type Variable } from "../shared/config";
import { type EnvEntry, parseEnv } from "../shared/env";
import { basename, nameError } from "../shared/names";
import { Choice, Dialog, Field, Note, useSurface } from "./controls";
import { useJob } from "./queries";

export function EnvImport({ project, onImported, onClose }: {
  project: Project;
  onImported(variables: Variable[]): void;
  onClose(): void;
}) {
  const { serviceAccount, vault } = project;
  const { host, layout, theme: { colors } } = useSurface();
  const [text, setText] = useState("");
  const [entries, setEntries] = useState<EnvEntry[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [accountId, setAccountId] = useState("");
  const [title, setTitle] = useState(`${basename(project.root)} .env`);
  const accounts = useRpc(listAccounts);
  const begin = useRpc(startImport);
  const delivered = useRef(false);

  const accountList = useQuery({
    queryKey: ["project-env", "accounts", host.id],
    queryFn: () => accounts({}),
    enabled: entries !== null,
    retry: false,
  });
  const account = accountId || (accountList.data?.accounts.length === 1 ? accountList.data.accounts[0].id : "");
  const reasonFor = ({ name, value }: EnvEntry) => value ? nameError(name, project.variables.map((v) => v.name)) : "no value";
  const chosen = (entries ?? []).filter((entry) => !reasonFor(entry) && !skipped.includes(entry.name));

  // The values stay out of the mutation's input, which the query cache would show.
  const { start, failed, result, running } = useJob<void, ImportResult>(
    () => begin({ accountId: account, serviceAccount, vault, title: title.trim(), entries: chosen }),
    useRpc(importStatus),
  );

  useEffect(() => {
    if (!result || "error" in result || delivered.current) return;
    delivered.current = true;
    onImported(result.variables);
  }, [result, onImported]);

  if (running) {
    return (
      <Dialog title="Approve in 1Password" onClose={onClose}>
        <Text style={{ color: colors.foreground, fontSize: 14 }}>1Password is asking you to approve on the computer that runs Paseo.</Text>
        <Note>To stop, cancel the request in 1Password. If you close this and then approve, use Add from 1Password to add the variables.</Note>
      </Dialog>
    );
  }

  if (!entries) {
    const parsed = parseEnv(text);
    return (
      <Dialog
        title="Import .env"
        onClose={onClose}
        action={{ label: "Continue", disabled: !parsed.length, onPress: () => { setEntries(parsed); setText(""); } }}
      >
        <Field
          label=".env contents"
          multiline
          autoFocus={!layout.compact}
          value={text}
          onChangeText={setText}
          placeholder={"API_KEY=value\nDATABASE_URL=value"}
          spellCheck={false}
          style={{ minHeight: 160, textAlignVertical: "top" }}
        />
        <Note>{`Next, choose which values to save as one new item in ${vault}.`}</Note>
        {text.trim() && !parsed.length ? <Note danger>No variables found.</Note> : null}
      </Dialog>
    );
  }

  const problem = failed ? "Could not confirm the import. Check 1Password before trying again." : result && "error" in result ? result.error : null;
  const badTitle = !itemTitle.safeParse(title.trim()).success;
  return (
    <Dialog
      title="Save to 1Password"
      onClose={onClose}
      action={{
        label: `Save ${chosen.length} to 1Password`,
        disabled: !chosen.length || !account || badTitle,
        onPress: () => start(),
      }}
    >
      {problem ? <Note danger>{problem}</Note> : null}
      <View>
        {entries.map((entry) => {
          const reason = reasonFor(entry);
          const checked = !reason && !skipped.includes(entry.name);
          return (
            <Choice
              key={entry.name}
              label={entry.name}
              note={reason ? `Skipped: ${reason.replace(`${entry.name} is `, "")}` : "••••••••"}
              mark="checkbox"
              checked={checked}
              disabled={Boolean(reason)}
              onPress={() => setSkipped((before) => checked ? [...before, entry.name] : before.filter((name) => name !== entry.name))}
            />
          );
        })}
      </View>
      <Note>Choose your 1Password account</Note>
      {accountList.data?.accounts.map(({ id, label }) => (
        <Choice key={id} label={label} mark="radio" checked={id === account} onPress={() => setAccountId(id)} />
      ))}
      {accountList.isPending ? <Note>Loading your 1Password accounts…</Note> : null}
      {accountList.isError || accountList.data?.accounts.length === 0 ? (
        <Note danger>No 1Password account on the Paseo host. Import needs the 1Password app there with its CLI integration on. Without it, use Add from 1Password.</Note>
      ) : null}
      <Note>{`New item in ${vault}`}</Note>
      <Field label="Item name" value={title} onChangeText={setTitle} autoCapitalize="sentences" />
      {badTitle ? <Note danger>Use letters, digits, spaces, dots, hyphens and underscores.</Note> : null}
      <Note>Existing 1Password items stay unchanged.</Note>
    </Dialog>
  );
}
