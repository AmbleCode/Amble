/** Bound IPC/token waits as well as fetch. A timeout is an unknown delivery result. */
export async function peopleDeadline<T>(
  signal: AbortSignal,
  action: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (signal.aborted) throw new Error("ACCOUNT_AUTH_REQUIRED");
  const controller = new AbortController();
  let retire!: () => void;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stopped = new Promise<never>((_, reject) => {
    retire = () => {
      reject(new Error("ACCOUNT_AUTH_REQUIRED"));
      controller.abort();
    };
    signal.addEventListener("abort", retire, { once: true });
    timer = setTimeout(() => {
      reject(new Error("TEAMS_PEOPLE_UNAVAILABLE"));
      controller.abort();
    }, 15_000);
    if (signal.aborted) retire();
  });
  try {
    return await Promise.race([stopped, action(controller.signal)]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", retire);
    controller.abort();
  }
}
