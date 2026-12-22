import { useSyncExternalStore } from "react";

/** `openSettings` takes no parameters, so the conversation leaves its project here for the settings screen. */
let requested: string | null = null;
const listeners = new Set<() => void>();

export function requestProject(root: string | null) {
  requested = root;
  for (const listener of listeners) listener();
}

export const useRequestedProject = () => useSyncExternalStore(
  (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  () => requested,
);
