import { expect, test } from "vitest";
import {
  syncStorageStatusMessage,
  useSyncStorageStatusStore,
  type SyncStorageStatus,
} from "./storage-status";

const t = (key: string) => key;

test("a budget refusal reads as a full-storage warning", () => {
  for (const reason of ["per-map", "aggregate"] as const) {
    expect(syncStorageStatusMessage({ state: "rejected", reason }, t)).toBe(
      "workspaceChrome.settings.general.accountListSync.storageFull",
    );
  }
});

test("a backing failure and an invalid proposal both read as a save failure", () => {
  // `invalid` is not a budget problem, so it must not borrow the "no longer fit" wording.
  expect(syncStorageStatusMessage({ state: "rejected", reason: "invalid" }, t)).toBe(
    "workspaceChrome.settings.general.accountListSync.storageFailed",
  );
  expect(syncStorageStatusMessage({ state: "failed", reason: "backing" }, t)).toBe(
    "workspaceChrome.settings.general.accountListSync.storageFailed",
  );
});

test("a healthy device shows nothing", () => {
  expect(syncStorageStatusMessage({ state: "idle" }, t)).toBeNull();
});

test("the reported status carries only the category", () => {
  useSyncStorageStatusStore.getState().report({
    status: "rejected",
    reason: "aggregate",
  });
  const status = useSyncStorageStatusStore.getState().status;
  expect(Object.keys(status).sort()).toEqual(["reason", "state"]);
  // No account id, byte count or timestamp, in the value or in its keys.
  const serialized = JSON.stringify(status);
  expect(serialized).toBe('{"state":"rejected","reason":"aggregate"}');

  // A later write wins, so a stale success cannot clear a newer refusal.
  useSyncStorageStatusStore.getState().report({ status: "stored" });
  expect(useSyncStorageStatusStore.getState().status).toEqual({ state: "idle" });
  useSyncStorageStatusStore.getState().report({ status: "failed", reason: "backing" });
  useSyncStorageStatusStore.getState().report({ status: "stored" });
  expect(useSyncStorageStatusStore.getState().status).toEqual({ state: "idle" });
  useSyncStorageStatusStore.getState().report({ status: "rejected", reason: "per-map" });
  expect(useSyncStorageStatusStore.getState().status).toEqual({
    state: "rejected",
    reason: "per-map",
  });
});

test("every reported status maps to one of the two warnings", () => {
  const statuses: SyncStorageStatus[] = [
    { state: "idle" },
    { state: "rejected", reason: "invalid" },
    { state: "rejected", reason: "per-map" },
    { state: "rejected", reason: "aggregate" },
    { state: "failed", reason: "backing" },
  ];
  for (const status of statuses) {
    const message = syncStorageStatusMessage(status, t);
    if (status.state === "idle") expect(message).toBeNull();
    else
      expect([
        "workspaceChrome.settings.general.accountListSync.storageFull",
        "workspaceChrome.settings.general.accountListSync.storageFailed",
      ]).toContain(message);
  }
});
