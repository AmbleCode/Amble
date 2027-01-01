/**
 * An inert stand-in for `@/runtime/host-runtime`: no hosts, no clients, nothing connected.
 *
 * Spread it into a `vi.mock` factory and override what the test drives. Do not use
 * `importOriginal` for that module in browser tests: the real one is imported back by modules
 * it loads, so the factory and the original wait for each other and the file never starts.
 */
const unsubscribe = () => undefined;
// One shared set: a store snapshot that changes identity on each read never settles.
const noPendingArchives: ReadonlySet<string> = new Set<string>();

export class HostRuntimeController {
  readonly inert = true;
}
export class HostRuntimeStore {
  readonly inert = true;
}

export const shouldShowHostRuntimeConnectionWarning = () => false;
export const isHostRuntimeConnected = () => false;
export const isHostRuntimeDirectoryLoading = () => false;
export const readInitialDaemonConnectionHint = () => null;
export const hasConfiguredLocalDaemonOverride = () => false;
export const installHostRuntimeStore = () => undefined;
// One store, as the app has: a hook that builds state from the store would otherwise rebuild it on
// every render and never settle.
const inertStore = {
  getClient: () => null,
  getSnapshot: () => null,
  getHosts: () => [],
  getVersion: () => 0,
  getPendingArchiveAgentKeys: () => noPendingArchives,
  subscribeAgentArchive: () => unsubscribe,
  subscribe: () => unsubscribe,
  subscribeAll: () => unsubscribe,
};
export const getHostRuntimeStore = () => inertStore;
export const useHostRuntimeStore = () => getHostRuntimeStore();
export const HostRuntimeStoreProvider = ({ children }: { children?: unknown }) => children;
export const buildRoutedProbeClientConfig = async () => null;
export const getHostRuntimeConnectionStatusSince = () => null;
export const useHostRuntimeSnapshot = () => null;
export const useHostRuntimeActiveConnection = () => null;
export const useHostRuntimeClient = () => null;
export const useHostRuntimeIsConnected = () => false;
export const useHostRuntimeConnectionStatus = () => "offline";
export const useHostRuntimeConnectionStatuses = () => new Map();
export const useHostRuntimeLastError = () => null;
export const useHostRuntimeConnectionWarnings = () => [];
export const useHostRuntimeIsInitialConnectionPending = () => false;
export const useHostRuntimeAgentDirectoryStatus = () => "ready";
export const useHostRuntimeIsDirectoryLoading = () => false;
export const useHosts = () => [];
export const useHostsOnFirstConnection = () => new Set<string>();
export const useHostRuntimeHelloRejection = () => null;
export const useHostRegistryStatus = () => "ready";
export const useHostRegistryLoaded = () => true;
export const useHostConfirmation = () => ({ confirm: async () => false });
export const useHostMutations = () => ({});
