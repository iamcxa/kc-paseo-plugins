import { randomUUID } from "node:crypto";

/** Paseo ends an RPC after 30 seconds, and a person may take longer to approve. The client polls these instead. */
export function createJobs<Result>() {
  const jobs = new Map<string, Result | null>();
  return {
    start(run: Promise<Result>): string {
      const id = randomUUID();
      jobs.set(id, null);
      void run.then((result) => {
        jobs.set(id, result);
        setTimeout(() => jobs.delete(id), 10 * 60_000).unref();
      });
      return id;
    },
    /** `null` while running, `undefined` when unknown, such as after a plugin restart. */
    read: (id: string) => jobs.get(id),
  };
}
