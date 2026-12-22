import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { FlatList, Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { listFields, listItems, type Variable } from "../shared/config";
import { defaultName, nameError } from "../shared/names";
import { Button, Dialog, inputStyle, Note, type Surface } from "./controls";

type Item = { id: string; title: string };

/** Adds the checked fields, or picks one field when `replacing` names a variable. */
export function VaultPicker({ host, theme, layout, serviceAccount, vault, replacing, existing, onAdd, onReplace, onClose }: Surface & {
  serviceAccount: string;
  vault: string;
  replacing: string | null;
  existing: Variable[];
  onAdd(variables: Variable[]): void;
  onReplace(ref: string): void;
  onClose(): void;
}) {
  const [item, setItem] = useState<Item | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Variable[]>([]);
  const loadItems = useRpc(listItems);
  const loadFields = useRpc(listFields);
  const { colors } = theme;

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
  const press = (title: string, label: string, ref: string) => {
    if (replacing) onReplace(ref);
    else setPicked((before) => before.some((v) => v.ref === ref)
      ? before.filter((v) => v.ref !== ref)
      : [...before, { name: defaultName(title, label), ref }]);
  };
  const rows = item
    ? (fields.data?.fields ?? []).filter(({ label }) => matches(label)).map(({ label, ref }) => ({
        key: ref, label, onPress: () => press(item.title, label, ref),
      }))
    : (items.data?.items ?? []).filter(({ title }) => matches(title)).map((entry) => ({
        key: entry.id, label: entry.title, onPress: () => { setItem(entry); setQuery(""); },
      }));
  const empty = active.isPending ? `Loading ${item ? "fields" : "items"} from 1Password…`
    : active.isError ? null
    : query.trim() ? "No matches" : `No ${item ? "fields" : "items"} to show`;
  const invalid = picked.some((variable) => errorFor(variable));

  return (
    <Dialog
      fill
      title={replacing ? `Choose a field for ${replacing}` : "Add from 1Password"}
      onClose={onClose}
      footer={<>
        <Button theme={theme} label="Cancel" onPress={onClose} />
        {replacing ? null : (
          <Button
            theme={theme}
            primary
            label={picked.length ? `Add ${picked.length}` : "Add"}
            disabled={!picked.length || invalid}
            onPress={() => onAdd(picked)}
          />
        )}
      </>}
    >
      {item ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to items"
          onPress={() => { setItem(null); setQuery(""); }}
          style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
        >
          <Icon name="ChevronLeft" size={16} color={colors.foregroundMuted} />
          <Text style={{ color: colors.foreground, fontSize: 14 }}>{item.title}</Text>
        </Pressable>
      ) : <Note theme={theme}>{vault}</Note>}
      <TextInput
        autoFocus={!layout.compact}
        value={query}
        onChangeText={setQuery}
        placeholder={item ? "Search fields" : "Search items"}
        placeholderTextColor={colors.foregroundMuted}
        accessibilityLabel={item ? "Search fields" : "Search items"}
        autoCapitalize="none"
        autoCorrect={false}
        style={inputStyle(theme)}
      />
      {active.isError ? (
        <View style={{ gap: 8, alignItems: "flex-start" }}>
          <Note theme={theme} danger>Could not read this vault. Check the connection and vault access.</Note>
          <Button theme={theme} label="Try again" onPress={() => void active.refetch()} />
        </View>
      ) : null}
      <FlatList
        style={{ flex: 1, minHeight: 0 }}
        data={rows}
        extraData={picked}
        keyExtractor={({ key }) => key}
        ListEmptyComponent={empty ? <Note theme={theme}>{empty}</Note> : null}
        renderItem={({ item: row }) => {
          const choice = item ? picked.find((v) => v.ref === row.key) : undefined;
          const problem = choice ? errorFor(choice) : null;
          const added = item && !replacing ? existing.filter((v) => v.ref === row.key).map((v) => v.name).join(", ") : "";
          const inside = item ? 0 : picked.filter((v) => v.ref.startsWith(`op://${vault}/${row.label}/`)).length;
          return (
            <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 6, gap: 6 }}>
              <Pressable
                accessibilityRole={item && !replacing ? "checkbox" : "button"}
                accessibilityLabel={row.label}
                accessibilityState={item && !replacing ? { checked: Boolean(choice) } : undefined}
                onPress={row.onPress}
                style={{ minHeight: 34, flexDirection: "row", alignItems: "center", gap: 10 }}
              >
                {item && !replacing ? (
                  <Icon name={choice ? "SquareCheck" : "Square"} size={18} color={choice ? colors.accent : colors.foregroundMuted} />
                ) : null}
                <Text style={{ flex: 1, color: colors.foreground, fontSize: 14 }}>{row.label}</Text>
                {added ? <Note theme={theme}>{`Added as ${added}`}</Note> : null}
                {inside ? <Note theme={theme}>{`${inside} selected`}</Note> : null}
                {item ? null : <Icon name="ChevronRight" size={16} color={colors.foregroundMuted} />}
              </Pressable>
              {choice ? (
                <View style={{ paddingLeft: 28, paddingBottom: 4, gap: 4 }}>
                  <Note theme={theme}>Name in agent</Note>
                  <TextInput
                    value={choice.name}
                    onChangeText={(name) => setPicked((before) => before.map((v) => v.ref === choice.ref ? { ...v, name: name.trim() } : v))}
                    accessibilityLabel={`Name in agent for ${row.label}`}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={inputStyle(theme)}
                  />
                  {problem ? <Note theme={theme} danger>{problem}</Note> : null}
                </View>
              ) : null}
            </View>
          );
        }}
      />
    </Dialog>
  );
}
