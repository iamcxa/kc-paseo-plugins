import { useQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import { testProject, tokenStatus, type Variable } from "../shared/config";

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

/** Whether one field can be read. The key omits the variable name, so a rename does not read it again. */
export function useFieldCheck(hostId: string, account: string, { name, ref }: Variable) {
  const check = useRpc(testProject);
  return useQuery({
    queryKey: checkKey(hostId, account, ref),
    queryFn: async () => {
      const project = { root: "/", serviceAccount: account, vault: "", prompt: "", variables: [{ name, ref }] };
      return (await check({ project })).results[0]?.ok ?? false;
    },
    enabled: Boolean(account),
    staleTime: FRESH_MS,
  });
}
