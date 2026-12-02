/** The UI can retire a request; the host still owns any configuration write already sent. */
export function addCatalogProvider({
  save,
  refresh,
  signal,
  timeoutMs = 30_000,
}: {
  save: () => Promise<unknown>;
  refresh: () => Promise<unknown>;
  signal: AbortSignal;
  timeoutMs?: number;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let saved = false;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      if (error === undefined) resolve();
      else reject(error);
    };
    const cancel = () => finish(new Error("PROVIDER_ADD_CANCELLED"));
    const timer = setTimeout(
      () =>
        finish(
          new Error(
            saved
              ? "Provider saved, but checking it timed out. Open it from Providers to check setup. (PROVIDER_ADD_REFRESH_TIMEOUT)"
              : "Adding the provider timed out. Check Providers before trying again. (PROVIDER_ADD_TIMEOUT)",
          ),
        ),
      timeoutMs,
    );
    if (signal.aborted) {
      cancel();
      return;
    }
    signal.addEventListener("abort", cancel, { once: true });
    void (async () => {
      await save();
      // A late save must not start discovery after timeout, dismissal or a host change.
      if (settled) return;
      saved = true;
      await refresh();
      finish();
    })().catch((error: unknown) => finish(error ?? new Error("PROVIDER_ADD_FAILED")));
  });
}
