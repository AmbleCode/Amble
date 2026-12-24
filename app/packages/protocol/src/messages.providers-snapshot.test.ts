// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import {
  AgentConfigApplyRequestMessageSchema,
  CompactProviderSnapshotSchema,
  GetProvidersSnapshotRequestMessageSchema,
  GetProvidersSnapshotResponseMessageSchema,
  ProviderSnapshotEntrySchema,
  ProvidersSnapshotUpdateMessageSchema,
} from "./messages.js";

describe("provider snapshot message schemas", () => {
  test("accepts an optional opaque local endpoint identity in full and compact snapshots", () => {
    const entry = {
      provider: "local-model",
      status: "ready" as const,
      localEndpointKey: "0123456789abcdef01234567",
    };
    expect(ProviderSnapshotEntrySchema.parse(entry).localEndpointKey).toBe(entry.localEndpointKey);
    expect(
      CompactProviderSnapshotSchema.parse({ entries: [entry], thinkingSets: [] }).entries[0]
        ?.localEndpointKey,
    ).toBe(entry.localEndpointKey);
    expect(
      ProviderSnapshotEntrySchema.parse({ provider: "local-old", status: "ready" })
        .localEndpointKey,
    ).toBeUndefined();
  });
  test.each([true, false, undefined])(
    "retains reported MCP support %s in full and compact snapshots",
    (supportsMcpServers) => {
      const entry = {
        provider: "codex",
        status: "ready",
        enabled: true,
        ...(supportsMcpServers === undefined ? {} : { supportsMcpServers }),
      };
      expect(ProviderSnapshotEntrySchema.parse(entry)).toEqual(entry);
      expect(CompactProviderSnapshotSchema.parse({ entries: [entry], thinkingSets: [] })).toEqual({
        entries: [entry],
        thinkingSets: [],
      });
    },
  );

  test("keeps saved-key source metadata optional for older hosts", () => {
    expect(
      ProviderSnapshotEntrySchema.parse({ provider: "codex", status: "ready" }).directKeySource,
    ).toBeUndefined();
    expect(
      ProviderSnapshotEntrySchema.parse({
        provider: "direct-key-work",
        status: "ready",
        directKeySource: "codex",
      }).directKeySource,
    ).toBe("codex");
  });

  test("accepts a same-conversation key choice and automatic failover preference", () => {
    const parsed = AgentConfigApplyRequestMessageSchema.parse({
      type: "agent.config.apply.request",
      agentId: "agent-1",
      requestId: "request-1",
      config: { providerId: "direct-key-work", modelId: "openai/gpt", autoKeyFailover: true },
    });
    expect(parsed.config).toMatchObject({ providerId: "direct-key-work", autoKeyFailover: true });
  });
  test("defaults missing provider snapshot entry enabled state to true", () => {
    const parsed = ProviderSnapshotEntrySchema.parse({
      provider: "codex",
      status: "ready",
      label: "Codex",
    });

    expect(parsed.enabled).toBe(true);
  });

  test("preserves disabled provider snapshot entries", () => {
    const parsed = ProviderSnapshotEntrySchema.parse({
      provider: "claude",
      status: "unavailable",
      enabled: false,
      label: "Claude",
    });

    expect(parsed.enabled).toBe(false);
  });

  test("preserves enabled provider snapshot entries", () => {
    const parsed = ProviderSnapshotEntrySchema.parse({
      provider: "opencode",
      status: "loading",
      enabled: true,
      label: "OpenCode",
    });

    expect(parsed.enabled).toBe(true);
  });

  test("preserves the managed and preferred-default provider entry flags", () => {
    const parsed = ProviderSnapshotEntrySchema.parse({
      provider: "amble-ai",
      status: "ready",
      enabled: true,
      managed: true,
      preferredDefault: true,
    });

    expect(parsed.managed).toBe(true);
    expect(parsed.preferredDefault).toBe(true);
  });

  test("preserves provider snapshot entry source", () => {
    const parsed = ProviderSnapshotEntrySchema.parse({
      provider: "gemini",
      status: "ready",
      enabled: true,
      source: "custom",
      label: "Gemini",
    });

    expect(parsed.source).toBe("custom");
  });

  test("preserves the optional remote source computer", () => {
    const parsed = ProviderSnapshotEntrySchema.parse({
      provider: "remote-source",
      status: "ready",
      enabled: true,
      remoteSourceServerId: "source-computer",
    });

    expect(parsed.remoteSourceServerId).toBe("source-computer");
  });

  test("preserves the not-installed flag that keeps a picker from offering a provider", () => {
    const parsed = ProvidersSnapshotUpdateMessageSchema.parse({
      type: "providers_snapshot_update",
      payload: {
        cwd: "/tmp/repo",
        entries: [
          {
            provider: "kimi",
            status: "unavailable",
            enabled: true,
            notInstalled: true,
          },
          {
            provider: "codex",
            status: "ready",
            enabled: true,
          },
        ],
        generatedAt: "2026-09-26T00:00:00.000Z",
      },
    });

    expect(parsed.payload.entries[0]?.notInstalled).toBe(true);
    // Absent means the runtime exists, so a client must not read it as absent.
    expect(parsed.payload.entries[1]?.notInstalled).toBeUndefined();
  });

  test("keeps launch-wrap support and leaves it absent when not reported", () => {
    const entry = { provider: "codex", status: "loading", label: "Codex" };
    expect(ProviderSnapshotEntrySchema.parse({ ...entry, launchWrap: true }).launchWrap).toBe(true);
    expect(ProviderSnapshotEntrySchema.parse(entry)).not.toHaveProperty("launchWrap");
  });

  test("defaults missing enabled state in providers snapshot response entries", () => {
    const parsed = GetProvidersSnapshotResponseMessageSchema.parse({
      type: "get_providers_snapshot_response",
      payload: {
        entries: [
          {
            provider: "codex",
            status: "ready",
            label: "Codex",
          },
          {
            provider: "claude",
            status: "unavailable",
            enabled: false,
            label: "Claude",
          },
        ],
        generatedAt: "2026-04-24T00:00:00.000Z",
        requestId: "req-providers",
      },
    });

    expect(parsed.payload.entries.map((entry) => entry.enabled)).toEqual([true, false]);
  });

  test("defaults missing enabled state in providers snapshot update entries", () => {
    const parsed = ProvidersSnapshotUpdateMessageSchema.parse({
      type: "providers_snapshot_update",
      payload: {
        cwd: "/tmp/repo",
        entries: [
          {
            provider: "codex",
            status: "ready",
            label: "Codex",
          },
        ],
        generatedAt: "2026-04-24T00:00:00.000Z",
      },
    });

    expect(parsed.payload.entries[0]?.enabled).toBe(true);
  });
});

// The first import of the generated AOT validator is heavy (and slower again under
// coverage), so give this one test a budget beyond the default.
test("accepts a bodyless announcement with separate discovery freshness", async () => {
  const { validateWSOutboundMessage } = await import("./validation/ws-outbound.js");
  const message = {
    type: "providers_snapshot_update",
    payload: {
      cwd: "/project",
      entries: [],
      snapshotHash: "content-hash",
      fetchedAt: { codex: "2026-09-06T12:00:00.000Z" },
      generatedAt: "2026-09-06T13:00:00.000Z",
    },
  };
  expect(ProvidersSnapshotUpdateMessageSchema.parse(message)).toEqual(message);
  const result = validateWSOutboundMessage({ type: "session", message });
  expect(result.success).toBe(true);
}, 30_000);

test("accepts saved-key source metadata in a snapshot announcement", async () => {
  const { validateWSOutboundMessage } = await import("./validation/ws-outbound.js");
  const result = validateWSOutboundMessage({
    type: "session",
    message: {
      type: "providers_snapshot_update",
      payload: {
        cwd: "/project",
        entries: [
          {
            provider: "direct-key-codex",
            directKeySource: "codex",
            status: "ready",
            enabled: true,
          },
        ],
        generatedAt: "2026-09-26T00:00:00.000Z",
      },
    },
  });
  expect(result.success).toBe(true);
}, 30_000);

test("a snapshot request names held hashes, and stays valid for peers that never send them", () => {
  const legacy = {
    type: "get_providers_snapshot_request",
    cwd: "/project",
    ifNoneMatch: "directory-hash",
    requestId: "request-1",
  };
  const current = { ...legacy, knownHashes: ["directory-hash", "another-directory-hash"] };
  expect(GetProvidersSnapshotRequestMessageSchema.parse(legacy)).toEqual(legacy);
  expect(GetProvidersSnapshotRequestMessageSchema.parse(current)).toEqual(current);
  // A daemon from before knownHashes reads the request it always read.
  const BeforeKnownHashes = GetProvidersSnapshotRequestMessageSchema.omit({ knownHashes: true });
  expect(BeforeKnownHashes.parse(current)).toEqual(legacy);
});
