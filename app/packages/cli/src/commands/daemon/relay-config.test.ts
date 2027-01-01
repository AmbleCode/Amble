import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { readPersistedConfig } from "@getpaseo/server/configuration";
import { editRelayConfig } from "./relay-config.js";

describe("daemon config relay edits", () => {
  let home: string;
  beforeEach(async () => {
    home = await mkdtemp(path.join(os.tmpdir(), "amble-relay-config-"));
  });
  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  const noLocks = async () => ({});

  test("saves a URL as host:port with its TLS setting", async () => {
    const handled = await editRelayConfig({
      field: "daemon.relay.endpoint",
      edit: { value: "http://relay.example.test:8787/ws" },
      home,
      readLocks: noLocks,
    });
    expect(handled).toBe(true);
    expect(readPersistedConfig(home).daemon?.relay).toMatchObject({
      endpoint: "relay.example.test:8787",
      useTls: false,
    });
  });

  test("refuses a setting the running host takes from its environment", async () => {
    await expect(
      editRelayConfig({
        field: "daemon.relay.endpoint",
        edit: { value: "relay.example.test" },
        home,
        readLocks: async () => ({ endpoint: "AMBLE_RELAY_ENDPOINT" }),
      }),
    ).rejects.toMatchObject({ code: "CONFIG_LOCKED_BY_LAUNCH" });
  });

  test("leaves other settings to the ordinary edit", async () => {
    const handled = await editRelayConfig({
      field: "daemon.listen",
      edit: { value: "127.0.0.1:6767" },
      home,
      readLocks: noLocks,
    });
    expect(handled).toBe(false);
  });
});
