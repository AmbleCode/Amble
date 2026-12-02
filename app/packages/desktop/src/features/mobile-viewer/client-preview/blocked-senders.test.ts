import { expect, test } from "vitest";
import { parsePairingRefreshInput, blockedPreviewSender } from "./blocked-senders";

test("IPC pairing refresh bounds public identity choices and rejects credentials or extra fields", () => {
  expect(() =>
    parsePairingRefreshInput({
      blockedSenders: Array.from({ length: 257 }, () => ({ serverId: "host" })),
    }),
  ).toThrow("PREVIEW_ACCESS_DENIED");
  expect(() =>
    parsePairingRefreshInput({ blockedSenders: [{ serverId: "host", credential: "private" }] }),
  ).toThrow("PREVIEW_ACCESS_DENIED");
  expect(() => parsePairingRefreshInput({ blockedSenders: [], other: true })).toThrow(
    "PREVIEW_ACCESS_DENIED",
  );
  expect(() =>
    parsePairingRefreshInput({
      blockedSenders: [{ serverId: "host.name: local", daemonPublicKeyB64: "key" }],
    }),
  ).not.toThrow();
  expect(parsePairingRefreshInput(undefined)).toEqual({ blockedSenders: [] });
});

test("the main-process refresh gate uses the pinned key and retains keyless compatibility", () => {
  const sender = [{ serverId: "same", daemonPublicKeyB64: "first" }];
  expect(blockedPreviewSender(sender, { serverId: "renamed", daemonPublicKeyB64: "first" })).toBe(
    true,
  );
  expect(blockedPreviewSender(sender, { serverId: "same", daemonPublicKeyB64: "other" })).toBe(
    false,
  );
  expect(
    blockedPreviewSender([{ serverId: "same" }], { serverId: "same", daemonPublicKeyB64: "first" }),
  ).toBe(true);
});
