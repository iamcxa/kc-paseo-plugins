import { useMutation, useQuery } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import { checkField, type TokenStatus, tokenStatus } from "../shared/config";
import { useSurface } from "./controls";

const FRESH_MS = 5 * 60_000;

const tokenErrors = {
  missing: "No token saved on this host",
  truncated: "The token looks truncated. Replace it.",
  invalid: "Could not connect to 1Password with this token",
  ok: null,
  unsupported: "Credentials require a macOS or Linux Paseo host",
};
export const tokenError = (status?: TokenStatus) => status ? tokenErrors[status.state] : null;

export const tokenKey = (hostId: string, account: string) => ["project-env", "token", hostId, account];
export const checkKey = (hostId: string, account: string, ...ref: string[]) => ["project-env", "check", hostId, account, ...ref];

export function useToken(account: string) {
  const { host } = useSurface();
  const check = useRpc(tokenStatus);
  return useQuery({
    queryKey: tokenKey(host.id, account),
    queryFn: () => check({ serviceAccount: account }),
    enabled: Boolean(account),
    staleTime: FRESH_MS,
  });
}

/** Whether one field can be read. */
export function useFieldCheck(account: string, ref: string) {
  const { host } = useSurface();
  const check = useRpc(checkField);
  return useQuery({
    queryKey: checkKey(host.id, account, ref),
    queryFn: async () => (await check({ serviceAccount: account, ref })).ok,
    enabled: Boolean(account),
    staleTime: FRESH_MS,
  });
}

/** Starts a host job, then polls until it has a result. */
export function useJob<Input, Result>(
  begin: (input: Input) => Promise<{ id: string }>,
  poll: (input: { id: string }) => Promise<{ result: Result | null }>,
  beforeResult?: () => Promise<unknown>,
) {
  // The input can hold secrets, so the cache must not outlive the screen.
  const start = useMutation({ mutationFn: begin, gcTime: 0 });
  const id = start.data?.id ?? "";
  const { data: result, isError } = useQuery({
    queryKey: ["project-env", "job", id],
    queryFn: async () => {
      const { result } = await poll({ id });
      if (result) await beforeResult?.();
      return result;
    },
    enabled: Boolean(id),
    refetchInterval: ({ state }) => state.data || state.status === "error" ? false : 1000,
  });
  const failed = start.isError || isError;
  return { start: start.mutate, failed, result, running: start.isPending || (Boolean(id) && !result && !failed) };
}
