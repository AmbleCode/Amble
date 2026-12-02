/** Logout fences pending account enrollment before retiring saved connections. */
let generation = 0;
let cleanup: ((accessToken?: string, afterSignOut?: Promise<void>) => Promise<void>) | undefined;
let pending = Promise.resolve();
let running = false;

export const getAccountPairingGeneration = () => generation;
export const waitForAccountPairingCleanup = () => pending;

/** The application registry owns live connections and installs its cleanup. */
export function registerAccountPairingCleanup(
  value: (accessToken?: string, afterSignOut?: Promise<void>) => Promise<void>,
): void {
  cleanup = value;
}

export function clearAccountPairings(
  accessToken?: string,
  afterSignOut?: Promise<void>,
): Promise<void> {
  generation += 1;
  const invoke = () => cleanup?.(accessToken, afterSignOut) ?? Promise.resolve();
  const operation = running ? pending.catch(() => {}).then(invoke) : invoke();
  running = true;
  pending = operation;
  const settled = () => {
    if (pending === operation) running = false;
  };
  void operation.then(settled, settled);
  return operation;
}
