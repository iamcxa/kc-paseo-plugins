import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { type PluginSurfaceProps, useRpc } from "@getpaseo/plugin/client";
import { FlatList, Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { listFields, listItems, variableName } from "../shared/config";

type Item = { id: string; title: string };
type Props = Pick<PluginSurfaceProps, "host" | "theme"> & {
  serviceAccount: string;
  vault: string;
  /** The variable being changed or added. Without one, the picked field names it. */
  target: string | null;
  existing: string[];
  onPick(name: string, ref: string): void;
  onClose(): void;
};

const ENV_STYLE = /^[A-Z_][A-Z0-9_]*$/;
const REFERENCE = /^op:\/\/[^/]+\/[^/]+\/.*[^/]$/;

function nameFor(item: string, field: string): string {
  if (ENV_STYLE.test(field)) return field;
  if (ENV_STYLE.test(item)) return item;
  const name = `${item}_${field}`.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").toUpperCase();
  return /^\d/.test(name) ? `_${name}` : name;
}

export function VaultPicker({ host, theme, serviceAccount, vault, target, existing, onPick, onClose }: Props) {
  const [item, setItem] = useState<Item | null>(null);
  const [query, setQuery] = useState("");
  const [reference, setReference] = useState("");
  const loadItems = useRpc(listItems);
  const loadFields = useRpc(listFields);
  const colors = theme.colors;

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
  const outcome = (title: string, field: string) => {
    const name = target ?? nameFor(title, field);
    if (!variableName.safeParse(name).success) return { name, note: "Enter a variable name first", ready: false };
    if (!target && existing.includes(name)) return { name, note: `${name} is already mapped`, ready: false };
    return { name, note: `Maps to ${name}`, ready: true };
  };
  const rows: { key: string; label: string; note: string | null; disabled: boolean; onPress(): void }[] = item
    ? (fields.data?.fields ?? []).filter(({ label }) => matches(label)).map(({ label, ref }) => {
        const { name, note, ready } = outcome(item.title, label);
        return { key: ref, label, note, disabled: !ready, onPress: () => onPick(name, ref) };
      })
    : (items.data?.items ?? []).filter(({ title }) => matches(title)).map((entry) => ({
        key: entry.id, label: entry.title, note: null, disabled: false,
        onPress: () => { setItem(entry); setQuery(""); },
      }));

  const typed = reference.trim();
  const [typedItem = "", ...typedField] = typed.replace(/^op:\/\/[^/]+\//, "").split("/");
  const manual = REFERENCE.test(typed) ? outcome(typedItem, typedField.at(-1) ?? "") : null;
  const input = {
    color: colors.foreground, backgroundColor: colors.surface2,
    borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14,
  };
  const empty = active.isPending ? `Loading ${item ? "fields" : "items"} from 1Password…`
    : active.isError ? null
    : query.trim() ? "No matches" : `No ${item ? "fields" : "items"} to show`;

  return (
    <Modal
      title={target ? `Choose a field for ${target}` : "Browse vault"}
      icon={<Icon name="KeyRound" size={18} color={colors.foreground} />}
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
    >
      <Modal.Content scrollable={false} contentContainerStyle={{ flex: 1, padding: 24, gap: 12 }}>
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
        ) : <Text style={{ color: colors.foregroundMuted, fontSize: 14 }}>{vault}</Text>}
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={item ? "Search fields" : "Search items"}
          placeholderTextColor={colors.foregroundMuted}
          accessibilityLabel={item ? "Search fields" : "Search items"}
          autoCapitalize="none"
          autoCorrect={false}
          style={input}
        />
        {active.isError ? (
          <Pressable accessibilityRole="button" onPress={() => void active.refetch()}>
            <Text style={{ color: colors.statusDanger, fontSize: 14 }}>
              Could not read this vault. Check the 1Password connection and vault access, then select here to retry.
            </Text>
          </Pressable>
        ) : null}
        <FlatList
          style={{ flex: 1, minHeight: 0 }}
          data={rows}
          keyExtractor={({ key }) => key}
          ListEmptyComponent={empty ? <Text style={{ color: colors.foregroundMuted, fontSize: 14 }}>{empty}</Text> : null}
          renderItem={({ item: row }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={row.label}
              disabled={row.disabled}
              onPress={row.onPress}
              style={{
                flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingVertical: 8,
                borderBottomWidth: 1, borderBottomColor: colors.border, opacity: row.disabled ? 0.5 : 1,
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: colors.foreground, fontSize: 14 }}>{row.label}</Text>
                {row.note ? <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>{row.note}</Text> : null}
              </View>
              {item ? null : <Icon name="ChevronRight" size={16} color={colors.foregroundMuted} />}
            </Pressable>
          )}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <TextInput
            value={reference}
            onChangeText={setReference}
            placeholder="Or enter op://vault/item/field"
            placeholderTextColor={colors.foregroundMuted}
            accessibilityLabel="Field reference"
            autoCapitalize="none"
            autoCorrect={false}
            style={[input, { flex: 1 }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Use reference"
            disabled={!manual?.ready}
            onPress={() => { if (manual) onPick(manual.name, typed); }}
            style={{ paddingHorizontal: 12, paddingVertical: 8, opacity: manual?.ready ? 1 : 0.4 }}
          >
            <Text style={{ color: colors.foreground, fontSize: 14 }}>Use</Text>
          </Pressable>
        </View>
        {manual ? <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>{manual.note}</Text> : null}
      </Modal.Content>
    </Modal>
  );
}
