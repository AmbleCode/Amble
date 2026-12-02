import type {
  CloudComputer,
  CloudWorkspaceCatalog,
  CloudWorkspaceList,
} from "@getpaseo/protocol/cloud-workspaces";

export const computerFixture: CloudComputer = {
  id: "cloud-one",
  name: "Customer portal development",
  projectId: "portal",
  revision: 1,
  status: "running",
  region: "test-region",
  sizeId: "small",
  storageGiB: 20,
  createdAt: "2026-10-22T00:00:00Z",
  updatedAt: "2026-10-22T00:00:00Z",
  lastActiveAt: null,
  activeTasks: 0,
  connectionReady: true,
  lastCheckpoint: null,
};
export const catalogFixture: CloudWorkspaceCatalog = {
  available: true,
  provider: "Test provider",
  regions: [{ id: "test-region", label: "Test region" }],
  sizes: [{ id: "small", label: "Small", cpus: 2, memoryMiB: 4096, computeHourlyCents: 4 }],
  storageMonthlyCentsPerGiB: 10,
  currency: "USD",
  maxStorageGiB: 100,
  maxComputers: 3,
};
export const listFixture: CloudWorkspaceList = {
  computers: [computerFixture],
  usage: {
    periodStart: "2026-10-01T00:00:00Z",
    periodEnd: "2026-11-01T00:00:00Z",
    computeSeconds: 3600,
    storageBytes: 20 * 1024 ** 3,
    estimatedCostCents: 204,
    reservedCents: 10,
    budgetCents: 2000,
    fallbackEnabled: true,
    asOf: "2026-10-22T00:00:00Z",
  },
};
export const offerFixture = {
  serverId: "cloud-host-one",
  daemonPublicKeyB64: `${"A".repeat(43)}=`,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
