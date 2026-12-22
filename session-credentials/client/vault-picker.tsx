import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { FlatList } from "@getpaseo/plugin/client/ui";
import { listFields, listItems, type Project, type Variable } from "../shared/config";
import { defaultName, nameError } from "../shared/names";
import { BackLink, Button, Choice, Dialog, Field, Note, useSurface } from "./controls";

/** Adds the checked fields, or picks one field when `replacing` names a variable. */
export function VaultPicker({ project, replacing, onAdd, onReplace, onClose }: {
  project: Project;
  replacing: string | null;
  onAdd(variables: Variable[]): void;
  onReplace(ref: string): void;
  onClose(): void;
}) {
  const { serviceAccount, vault, variables: existing } = project;
  const { host, layout } = useSurface();
  const [item, setItem] = useState<{ id: string; title: string } | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Variable[]>([]);
  const loadItems = useRpc(listItems);
  const loadFields = useRpc(listFields);

  const items = useQuery({
    queryKey: ["project-env", "vault-items", host.id, serviceAccount, vault],
    queryFn: () => loadItems({ serviceAccount, vault }),
    retry: false,
  });
  const fields = useQuery({
    queryKey: ["project-env", "vault-fields", host.id, serviceAccount, vault, item?.id],
    queryFn: () => loadFields({ serviceAccount, vault, item: item ?? { id: "", title: "" } }),
    enabled: item !== null,
    retry: false,
  });

  const active = item ? fields : items;
  const matches = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase());
  const errorFor = ({ name, ref }: Variable) =>
    nameError(name, [...existing.map((v) => v.name), ...picked.filter((other) => other.ref !== ref).map((other) => other.name)]);
  const toggle = (variable: Variable) => setPicked((before) => before.some((v) => v.ref === variable.ref)
    ? before.filter((v) => v.ref !== variable.ref) : [...before, variable]);
  const rows = item
    ? (fields.data?.fields ?? []).filter(({ label }) => matches(label)).map(({ label, ref }) => ({
        key: ref, label, onPress: () => replacing ? onReplace(ref) : toggle({ name: defaultName(item.title, label), ref }),
      }))
    : (items.data?.items ?? []).filter(({ title }) => matches(title)).map((entry) => ({
        key: entry.id, label: entry.title, onPress: () => { setItem(entry); setQuery(""); },
      }));
  const empty = active.isPending ? `Loading ${item ? "fields" : "items"} from 1Password…`
    : active.isError ? null
    : query.trim() ? "No matches" : `No ${item ? "fields" : "items"} to show`;
  const search = item ? "Search fields" : "Search items";

  return (
    <Dialog
      fill
      title={replacing ? `Choose a field for ${replacing}` : "Add from 1Password"}
      onClose={onClose}
      action={replacing ? null : {
        label: picked.length ? `Add ${picked.length}` : "Add",
        disabled: !picked.length || picked.some(errorFor),
        onPress: () => onAdd(picked),
      }}
    >
      {item ? (
        <BackLink label="Back to items" to={item.title} onPress={() => { setItem(null); setQuery(""); }} />
      ) : <Note>{vault}</Note>}
      <Field label={search} autoFocus={!layout.compact} value={query} onChangeText={setQuery} placeholder={search} />
      {active.isError ? (
        <View style={{ gap: 8, alignItems: "flex-start" }}>
          <Note danger>Could not read this vault. Check the connection and vault access.</Note>
          <Button label="Try again" onPress={() => void active.refetch()} />
        </View>
      ) : null}
      <FlatList
        style={{ flex: 1, minHeight: 0 }}
        data={rows}
        extraData={picked}
        keyExtractor={({ key }) => key}
        ListEmptyComponent={empty ? <Note>{empty}</Note> : null}
        renderItem={({ item: row }) => {
          const choice = item ? picked.find((v) => v.ref === row.key) : undefined;
          const problem = choice ? errorFor(choice) : null;
          const added = item && !replacing ? existing.filter((v) => v.ref === row.key).map((v) => v.name).join(", ") : "";
          const inside = item ? 0 : picked.filter((v) => v.ref.startsWith(`op://${vault}/${row.label}/`)).length;
          return (
            <Choice
              label={row.label}
              note={added ? `Added as ${added}` : inside ? `${inside} selected` : undefined}
              mark={item ? replacing ? "radio" : "checkbox" : undefined}
              checked={Boolean(choice)}
              onPress={row.onPress}
            >
              {choice ? (
                <View style={{ paddingLeft: 28, paddingBottom: 4, gap: 4 }}>
                  <Note>Name in agent</Note>
                  <Field
                    label={`Name in agent for ${row.label}`}
                    value={choice.name}
                    onChangeText={(name) => setPicked((before) => before.map((v) => v.ref === choice.ref ? { ...v, name: name.trim() } : v))}
                  />
                  {problem ? <Note danger>{problem}</Note> : null}
                </View>
              ) : null}
            </Choice>
          );
        }}
      />
    </Dialog>
  );
}
