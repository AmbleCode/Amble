import { expect, test, vi } from "vitest";
import { createAccountPreviewWatch } from "./account-preview-watch-controller";

test("account change restores once, then only a new authenticated host epoch restores that host", async () => {
  const sync = vi.fn(async (_serverId?: string) => undefined);
  const watch = createAccountPreviewWatch(sync);
  const host = { serverId: "host-a", connectionEpoch: 1 };
  watch.hostsChanged([host]);
  expect(sync).not.toHaveBeenCalled();
  watch.accountChanged("account-a:1", [host]);
  watch.accountChanged("account-a:1", [host]);
  watch.hostsChanged([host]);
  expect(sync).toHaveBeenCalledTimes(1);
  expect(sync).toHaveBeenCalledWith(undefined);
  watch.hostsChanged([{ ...host, connectionEpoch: 2 }]);
  watch.hostsChanged([{ ...host, connectionEpoch: 2 }]);
  expect(sync).toHaveBeenCalledTimes(2);
  expect(sync).toHaveBeenLastCalledWith("host-a");
  watch.accountChanged(null, []);
  watch.hostsChanged([{ ...host, connectionEpoch: 3 }]);
  expect(sync).toHaveBeenCalledTimes(2);
  watch.accountChanged("account-b:3", [host]);
  await vi.waitFor(() => expect(sync).toHaveBeenCalledTimes(3));
  watch.close();
  watch.hostsChanged([{ ...host, connectionEpoch: 4 }]);
  expect(sync).toHaveBeenCalledTimes(3);
});

test("concurrent duplicate reconnect notices are coalesced", async () => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sync = vi.fn(async (_serverId?: string) => pending);
  const watch = createAccountPreviewWatch(sync);
  watch.accountChanged("account:1", []);
  const host = { serverId: "host-a", connectionEpoch: 1 };
  watch.hostsChanged([host]);
  watch.hostsChanged([host]);
  expect(sync).toHaveBeenCalledTimes(2);
  watch.hostsChanged([{ ...host, connectionEpoch: 2 }]);
  release();
  await pending;
  await vi.waitFor(() => expect(sync).toHaveBeenCalledTimes(3));
  watch.close();
});
