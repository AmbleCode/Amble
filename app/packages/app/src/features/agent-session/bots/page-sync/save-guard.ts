import type { DotsSnapshot } from "../repository";

/** flush() can resolve after a storage error; only its owning repository's committed status permits leaving. */
export async function flushBotsPageBeforeLeaving(ports: {
  flush(): Promise<void>;
  getSnapshot(): Pick<DotsSnapshot, "ready" | "status" | "code">;
  isCurrent(): boolean;
}): Promise<boolean> {
  if (!ports.isCurrent()) return false;
  await ports.flush();
  // A computer sync can apply a change right as the first flush ends; settle that before judging.
  for (let attempt = 0; attempt < 3 && ports.getSnapshot().status === "saving"; attempt++)
    await ports.flush();
  if (!ports.isCurrent()) return false;
  const state = ports.getSnapshot();
  return state.ready && state.status === "saved";
}
