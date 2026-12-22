import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { Icon, Modal } from "@getpaseo/plugin/client/ui";

export type Surface = Pick<PluginSurfaceProps, "host" | "theme" | "layout">;
type Theme = Surface["theme"];

export function Button({ theme, label, accessibilityLabel, onPress, disabled, primary }: {
  theme: Theme;
  label: string;
  accessibilityLabel?: string;
  onPress(): void;
  disabled?: boolean;
  primary?: boolean;
}) {
  const { accent, accentForeground, border, foreground } = theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 34, justifyContent: "center", paddingHorizontal: 12, borderRadius: 8, borderWidth: 1,
        borderColor: primary ? accent : border, backgroundColor: primary ? accent : "transparent", opacity: disabled ? 0.4 : 1,
      }}
    >
      <Text style={{ color: primary ? accentForeground : foreground, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ theme, name, label, onPress }: { theme: Theme; name: string; label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress} style={{ padding: 6 }}>
      <Icon name={name} size={18} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

export function Note({ theme, children, danger }: { theme: Theme; children: ReactNode; danger?: boolean }) {
  return (
    <Text style={{ color: danger ? theme.colors.statusDanger : theme.colors.foregroundMuted, fontSize: 13 }}>{children}</Text>
  );
}

export const inputStyle = (theme: Theme) => ({
  color: theme.colors.foreground, backgroundColor: theme.colors.surface2,
  borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14,
});

export function Dialog({ title, onClose, footer, fill, children }: {
  title: string;
  onClose(): void;
  footer?: ReactNode;
  /** For a body that owns a list. */
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <Modal title={title} open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Modal.Content scrollable={!fill} contentContainerStyle={{ padding: 24, gap: 12, ...(fill ? { flex: 1 } : null) }}>
        {children}
        {footer ? (
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, paddingTop: 4 }}>
            {footer}
          </View>
        ) : null}
      </Modal.Content>
    </Modal>
  );
}

export function Choice({ theme, label, hint, selected, onPress }: {
  theme: Theme; label: string; hint?: string; selected?: boolean; onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: Boolean(selected) }}
      onPress={onPress}
      style={{
        minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8,
        borderBottomWidth: 1, borderBottomColor: theme.colors.border,
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: theme.colors.foreground, fontSize: 14 }}>{label}</Text>
        {hint ? <Note theme={theme}>{hint}</Note> : null}
      </View>
      {selected ? <Icon name="Check" size={16} color={theme.colors.accent} /> : null}
    </Pressable>
  );
}
