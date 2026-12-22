import { randomUUID } from "node:crypto";

/** Paseo ends an RPC after 30 seconds, and a person may take longer to approve. The client polls these instead. */
export function createJobs<Result>(lost: Result) {
  const jobs = new Map<string, Result | null>();
  return {
    start(run: Promise<Result>) {
      const id = randomUUID();
      jobs.set(id, null);
      void run.catch(() => lost).then((result) => {
        jobs.set(id, result);
        setTimeout(() => jobs.delete(id), 10 * 60_000).unref();
      });
      return { id };
    },
    /** The result is `null` while running, and `lost` after a failure or a plugin restart. */
    read({ id }: { id: string }) {
      const result = jobs.get(id);
      return { result: result === undefined ? lost : result };
    },
  };
}
