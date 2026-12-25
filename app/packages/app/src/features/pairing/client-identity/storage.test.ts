import { expect, test, vi } from "vitest";
import { indexedDB } from "fake-indexeddb";
import { installationIdentity } from "./index";
test("browser tabs serialize one durable origin key and recover it after reopening storage", async () => {
  vi.stubGlobal("indexedDB", indexedDB);
  const [first, second] = await Promise.all([installationIdentity(), installationIdentity()]);
  expect(first.publicKey).toBe(second.publicKey);
  expect((await installationIdentity()).publicKey).toBe(first.publicKey);
  vi.unstubAllGlobals();
});
test("unavailable browser storage fails before providing a signing identity", async () => {
  vi.stubGlobal("indexedDB", undefined);
  await expect(installationIdentity()).rejects.toThrow("PAIRING_IDENTITY_STORAGE_UNAVAILABLE");
  vi.unstubAllGlobals();
});

test("an installation seed saved by v0.1.11 in amble-client-identity-v1 is kept, not regenerated", async () => {
  const { IDBFactory } = await import("fake-indexeddb");
  const fresh = new IDBFactory();
  vi.stubGlobal("indexedDB", fresh);
  const { createSigningIdentity } = await import("@amble/relay/e2ee");
  const old = createSigningIdentity();
  const legacy = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = fresh.open("amble-client-identity-v1", 1);
    request.addEventListener("upgradeneeded", () => request.result.createObjectStore("identity"));
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(new Error("open")));
  });
  await new Promise<void>((resolve) => {
    const transaction = legacy.transaction("identity", "readwrite");
    transaction.objectStore("identity").put(old.seed, "installation");
    transaction.oncomplete = () => resolve();
  });
  legacy.close();
  expect((await installationIdentity()).publicKey).toBe(old.publicKey);
  // The renamed database now holds the same seed, and a second call still finds it.
  expect((await installationIdentity()).publicKey).toBe(old.publicKey);
  vi.unstubAllGlobals();
});

test("a browser with no pre-rename database gets a new identity and no empty amble database", async () => {
  const { IDBFactory } = await import("fake-indexeddb");
  const fresh = new IDBFactory();
  vi.stubGlobal("indexedDB", fresh);
  await installationIdentity();
  const names = (await fresh.databases()).map((database) => database.name);
  expect(names).toContain("amble-client-identity-v1");
  expect(names).not.toContain("amble-client-identity-v1");
  vi.unstubAllGlobals();
});
