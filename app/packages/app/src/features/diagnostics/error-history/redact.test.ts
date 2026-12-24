import { describe, expect, it, vi } from "vitest";
import { formatErrorHistoryReport, redactDeviceErrorEntry, redactErrorHistoryText } from "./redact";
import type { DeviceErrorEntry } from "./types";
import type { HostProfile } from "@/types/host-connection";
import { defaultHostAppearance } from "@/hosts/appearance";

function entry(overrides: Partial<DeviceErrorEntry>): DeviceErrorEntry {
  return {
    id: "e1",
    at: "2026-06-01T00:00:00.000Z",
    deviceKind: "host",
    deviceId: "host:a",
    deviceLabel: "Computer A",
    code: "PREVIEW_LAUNCH_FAILED",
    severity: "error",
    projectId: null,
    sessionId: null,
    workspaceId: null,
    transport: "unknown",
    resolutionState: "open",
    userMessage: "Unable to open the app.",
    context: {},
    ...overrides,
  };
}

function makeHost(): HostProfile {
  return {
    serverId: "srv-secret",
    label: "Secret host",
    appearance: defaultHostAppearance(),
    lifecycle: {},
    preferredConnectionId: "direct:secret.example.test:6767",
    createdAt: "2026-06-25T00:00:00.000Z",
    updatedAt: "2026-06-25T00:00:00.000Z",
    connections: [
      {
        id: "direct:secret.example.test:6767",
        type: "directTcp",
        endpoint: "secret.example.test:6767",
        useTls: true,
        password: "tcp-password",
      },
    ],
  };
}

describe("error history redaction", () => {
  it("redacts token-shaped values and authorization links", () => {
    const report = [
      "token=secret123",
      "authorization: Bearer abc.def.ghi",
      "Open amble-foundation://pair?code=abcd",
      "See https://relay.example.test/session?token=xyz",
    ].join("\n");

    const redacted = redactErrorHistoryText(report, []);

    expect(redacted).not.toContain("secret123");
    expect(redacted).not.toContain("abc.def.ghi");
    expect(redacted).not.toContain("amble-foundation://pair");
    expect(redacted).not.toContain("relay.example.test");
    expect(redacted).toContain("[redacted]");
  });

  it("leaves ordinary error text intact", () => {
    expect(redactErrorHistoryText("Message: boom", [])).toBe("Message: boom");
  });

  it("redacts every string field of an entry, including context", () => {
    const redacted = redactDeviceErrorEntry(
      entry({
        deviceLabel: "token=secret-label",
        userMessage: "Open amble-foundation://pair?code=abcd",
        context: { serverId: "https://relay.example.test/session?token=xyz" },
      }),
      [],
    );

    expect(redacted.deviceLabel).not.toContain("secret-label");
    expect(redacted.userMessage).not.toContain("amble-foundation://pair");
    expect(redacted.context.serverId).not.toContain("relay.example.test");
  });

  it("redacts saved host connection secrets from an exported report", () => {
    const report = formatErrorHistoryReport(
      [
        entry({
          deviceLabel: "secret.example.test:6767",
          context: { endpoint: "secret.example.test:6767", password: "tcp-password" },
        }),
      ],
      [makeHost()],
    );

    expect(report).not.toContain("secret.example.test");
    expect(report).not.toContain("tcp-password");
    expect(report).toContain("PREVIEW_LAUNCH_FAILED");
  });
});

vi.mock("@/runtime/host-runtime", () => ({ getHostRuntimeStore: () => ({ getHosts: () => [] }) }));
