import { useQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import { checkField, tokenStatus } from "../shared/config";

const FRESH_MS = 5 * 60_000;

export const tokenLabel = {
  missing: "No token in Keychain",
  truncated: "The token looks truncated. Replace it.",
  invalid: "Could not connect to 1Password with this token",
  ok: "Connected",
  unsupported: "Credentials require a macOS Paseo host",
};

export const tokenKey = (hostId: string, account: string) => ["project-env", "token", hostId, account];
export const checkKey = (hostId: string, account: string, ref?: string) =>
  ["project-env", "check", hostId, account, ...(ref === undefined ? [] : [ref])];

export function useToken(hostId: string, account: string) {
  const check = useRpc(tokenStatus);
  return useQuery({
    queryKey: tokenKey(hostId, account),
    queryFn: () => check({ serviceAccount: account }),
    enabled: Boolean(account),
    staleTime: FRESH_MS,
  });
}

/** Whether one field can be read. */
export function useFieldCheck(hostId: string, account: string, ref: string) {
  const check = useRpc(checkField);
  return useQuery({
    queryKey: checkKey(hostId, account, ref),
    queryFn: async () => (await check({ serviceAccount: account, ref })).ok,
    enabled: Boolean(account),
    staleTime: FRESH_MS,
  });
}
