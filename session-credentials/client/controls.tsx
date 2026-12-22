import { type ComponentProps, createContext, type ReactNode, useContext } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { Icon, Modal, TextInput } from "@getpaseo/plugin/client/ui";

type Surface = Pick<PluginSurfaceProps, "host" | "theme" | "layout">;
export const SurfaceContext = createContext({} as Surface);
export const useSurface = () => useContext(SurfaceContext);

type ButtonProps = {
  label: string;
  accessibilityLabel?: string;
  onPress(): void;
  disabled?: boolean;
  primary?: boolean;
};

export function Button({ label, accessibilityLabel, onPress, disabled, primary }: ButtonProps) {
  const { accent, accentForeground, border, foreground } = useSurface().theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 34, justifyContent: "center", paddingHorizontal: 14, borderRadius: 17, borderWidth: 1,
        borderColor: primary ? accent : border, backgroundColor: primary ? accent : "transparent",
        opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ color: primary ? accentForeground : foreground, fontSize: 14, fontWeight: "500" }}>{label}</Text>
    </Pressable>
  );
}

export function Note({ children, danger }: { children: ReactNode; danger?: boolean }) {
  const { statusDanger, foregroundMuted } = useSurface().theme.colors;
  return <Text style={{ color: danger ? statusDanger : foregroundMuted, fontSize: 13 }}>{children}</Text>;
}

/** A field for names and tokens, so the keyboard leaves its text alone unless told otherwise. */
export function Field({ label, style, ...props }: Omit<ComponentProps<typeof TextInput>, "accessibilityLabel"> & { label: string }) {
  const { foreground, foregroundMuted, surface2 } = useSurface().theme.colors;
  return (
    <TextInput
      accessibilityLabel={label}
      placeholderTextColor={foregroundMuted}
      autoCapitalize="none"
      autoCorrect={false}
      style={[{ color: foreground, backgroundColor: surface2, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 }, style]}
      {...props}
    />
  );
}

export function Dialog({ title, onClose, action, fill, children }: {
  title: string;
  onClose(): void;
  /** The main button beside Cancel, or `null` for Cancel alone. */
  action?: ButtonProps | null;
  /** For a body that owns a list. */
  fill?: boolean;
  children: ReactNode;
}) {
  const surface = useSurface();
  return (
    <Modal title={title} open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Modal.Content scrollable={!fill} contentContainerStyle={{ padding: 24, gap: 12, ...(fill ? { flex: 1 } : null) }}>
        <SurfaceContext value={surface}>
          {children}
          {action === undefined ? null : (
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, paddingTop: 4 }}>
              <Button label="Cancel" onPress={onClose} />
              {action ? <Button primary {...action} /> : null}
            </View>
          )}
        </SurfaceContext>
      </Modal.Content>
    </Modal>
  );
}

const marks = { radio: ["Circle", "CircleCheck"], checkbox: ["Square", "SquareCheck"] };

/** A radio or checkbox when `mark` is given, otherwise a row that opens something. */
export function Choice({ label, hint, note, mark, checked = false, disabled, onPress, children }: {
  label: string;
  hint?: string;
  note?: string;
  mark?: keyof typeof marks;
  checked?: boolean;
  disabled?: boolean;
  onPress(): void;
  children?: ReactNode;
}) {
  const { accent, border, foreground, foregroundMuted } = useSurface().theme.colors;
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: border }}>
      <Pressable
        accessibilityRole={mark ?? "button"}
        accessibilityLabel={label}
        accessibilityState={mark ? { checked, disabled } : undefined}
        disabled={disabled}
        onPress={onPress}
        style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, opacity: disabled ? 0.6 : 1 }}
      >
        {mark ? <Icon name={marks[mark][Number(checked)]} size={18} color={checked ? accent : foregroundMuted} /> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: foreground, fontSize: 14 }}>{label}</Text>
          {hint ? <Note>{hint}</Note> : null}
        </View>
        {note ? <Note>{note}</Note> : null}
        {mark ? null : <Icon name="ChevronRight" size={16} color={foregroundMuted} />}
      </Pressable>
      {children}
    </View>
  );
}

export function BackLink({ label, to, onPress }: { label: string; to: string; onPress(): void }) {
  const { foregroundMuted } = useSurface().theme.colors;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4 }}
    >
      <Icon name="ChevronLeft" size={16} color={foregroundMuted} />
      <Text style={{ color: foregroundMuted, fontSize: 14 }}>{to}</Text>
    </Pressable>
  );
}

export function UndoBar({ text, onUndo }: { text: string; onUndo(): void }) {
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Note>{text}</Note>
      <Button label="Undo" onPress={onUndo} />
    </View>
  );
}
