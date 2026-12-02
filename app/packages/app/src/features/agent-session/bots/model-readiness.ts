/** A cold catalog is loading, rather than evidence that a saved model disappeared. */
export async function waitForBotsModelCatalog<
  T extends { entries: readonly { provider: string; status: string }[] },
>(ports: {
  provider: string;
  read(): Promise<T>;
  current(): boolean;
  timeoutMs?: number;
  intervalMs?: number;
}): Promise<T> {
  const deadline = Date.now() + (ports.timeoutMs ?? 10_000);
  let loading = false;
  const assertCurrent = () => {
    if (!ports.current()) throw new Error("DOTS_MODEL_UNAVAILABLE");
  };
  while (true) {
    assertCurrent();
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error(loading ? "DOTS_MODEL_LOADING" : "DOTS_MODEL_UNAVAILABLE");
    let timer: ReturnType<typeof setTimeout> | undefined;
    let catalog: T;
    try {
      catalog = await Promise.race([
        ports.read(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("DOTS_MODEL_LOADING")), remaining);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    assertCurrent();
    loading =
      catalog.entries.find((entry) => entry.provider === ports.provider)?.status === "loading";
    if (!loading) return catalog;
    await new Promise<void>((resolve) =>
      setTimeout(resolve, Math.min(ports.intervalMs ?? 250, Math.max(0, deadline - Date.now()))),
    );
  }
}
