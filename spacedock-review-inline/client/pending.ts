// Paseo 0.19 workspace panels take no params, so the share link a card or /review opens is handed
// to the workspace's Review tab through this client-side store.
import { useSyncExternalStore } from "react";

const pending = new Map<string, { shareUrl: string; at: number }>();
const listeners = new Set<() => void>();

export function requestReview(workspaceId: string, shareUrl: string): void {
  pending.set(workspaceId, { shareUrl, at: Date.now() });
  for (const listener of listeners) listener();
}

export function usePendingReview(workspaceId: string): { shareUrl: string; at: number } | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => pending.get(workspaceId) ?? null,
  );
}
