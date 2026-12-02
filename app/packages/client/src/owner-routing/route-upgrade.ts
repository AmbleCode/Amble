/** A live relay stays usable while direct reachability is checked. The transport owns disposal. */
export function watchOwnerRouteUpgrade(input: {
  signal: AbortSignal;
  check: () => Promise<void>;
  failed: (error: unknown) => void;
}): { checkNow(): void } {
  let pending: Promise<void> | undefined;
  const checkNow = () => {
    if (input.signal.aborted || pending) return;
    pending = Promise.resolve()
      .then(() => (input.signal.aborted ? undefined : input.check()))
      .catch((error: unknown) => {
        if (!input.signal.aborted) input.failed(error);
      })
      .finally(() => {
        pending = undefined;
      });
  };
  if (!input.signal.aborted) {
    const timer = setInterval(checkNow, 15_000);
    // A probe must not keep a desktop process alive during shutdown.
    (timer as ReturnType<typeof setInterval> & { unref?: () => void }).unref?.();
    input.signal.addEventListener("abort", () => clearInterval(timer), { once: true });
  }
  return { checkNow };
}
