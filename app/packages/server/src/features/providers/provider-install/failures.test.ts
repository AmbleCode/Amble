import { expect, test, vi } from "vitest";
import { ProviderInstallSnapshotSchema } from "@getpaseo/protocol/provider-install";
import { ToolRuntimeError } from "../../agent-tools/tool-runtime/index.js";
import { ProviderInstaller } from "./installer.js";
import { providerInstallFailure } from "./failures.js";

const cases = [
  ["ENOSPC", "DISK_FULL"],
  ["EDQUOT", "DISK_FULL"],
  ["EACCES", "PERMISSION"],
  ["EPERM", "PERMISSION"],
  ["EBUSY", "FILE_BUSY"],
  ["ENOTFOUND", "DNS"],
  ["EAI_AGAIN", "DNS"],
  ["ECONNREFUSED", "CONNECTION_REFUSED"],
  ["ECONNRESET", "CONNECTION_RESET"],
  ["ENETUNREACH", "NETWORK_UNREACHABLE"],
  ["ETIMEDOUT", "TIMEOUT"],
  ["UND_ERR_CONNECT_TIMEOUT", "TIMEOUT"],
  ["CERT_HAS_EXPIRED", "CERTIFICATE"],
  ["SELF_SIGNED_CERT_IN_CHAIN", "CERTIFICATE"],
  ["E401", "DOWNLOAD_DENIED"],
  ["E403", "DOWNLOAD_DENIED"],
  ["E407", "PROXY_AUTH"],
  ["E404", "DOWNLOAD_NOT_FOUND"],
  ["E429", "RATE_LIMITED"],
  ["E503", "DOWNLOAD_UNAVAILABLE"],
  ["EINTEGRITY", "INTEGRITY"],
  ["EBADPLATFORM", "PLATFORM"],
  ["ERESOLVE", "PACKAGE_CONFLICT"],
  ["EUSAGE", "ASSETS"],
  ["TOOL_RUNTIME_DOWNLOAD", "DOWNLOAD"],
  ["TOOL_RUNTIME_PLATFORM", "PLATFORM"],
  ["TOOL_RUNTIME_INTEGRITY", "INTEGRITY"],
  ["TOOL_RUNTIME_ARCHIVE", "ARCHIVE"],
  ["TOOL_RUNTIME_SETUP", "PACKAGE_SETUP"],
  ["TOOL_RUNTIME_CANCELLED", "CANCELLED"],
  ["PROVIDER_SETUP_TIMEOUT", "CHECK_TIMEOUT"],
  ...[
    "BUSY",
    "CLOSED",
    "UNAVAILABLE",
    "UPDATE_UNAVAILABLE",
    "REVOKED",
    "UNTRUSTED_REQUEST",
    "INVALID_REQUEST",
    "LOCAL_HOST_REQUIRED",
    "HOST_MISMATCH",
    "CUSTOM_COMMAND",
    "CONFIG_CHANGED",
    "BINARY",
    "CHECK",
    "PREFLIGHT",
    "CHECK_TIMEOUT",
    "VERSION_CHECK",
    "ASSETS",
    "RUNTIME",
    "LAUNCH",
    "RECEIPT",
  ].map((suffix) => [`PROVIDER_INSTALL_${suffix}`, suffix]),
];

test.each(cases)(
  "installation preserves safe cause %s as %s for existing peers",
  async (source, suffix) => {
    const host = {
      check: vi.fn(async () => false),
      configuration: async () => "null",
      activate: vi.fn(),
      close: vi.fn(async () => {}),
    };
    const installer = new ProviderInstaller({
      destination: "/unused",
      connect: async () => host,
      prepare: async () => {
        throw new ToolRuntimeError(
          source!,
          source!.startsWith("TOOL_") || source!.startsWith("PROVIDER_") ? undefined : source,
        );
      },
    });
    installer.start("owner", "host", "opencode");
    await installer.wait("owner");
    const snapshot = installer.get("owner");
    expect(snapshot.job).toMatchObject({ code: `PROVIDER_INSTALL_${suffix}`, phase: "error" });
    expect(snapshot.job!.message.length).toBeLessThanOrEqual(160);
    expect(snapshot.job!.message).not.toContain("with this code");
    expect(ProviderInstallSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(host.activate).not.toHaveBeenCalled();
    await installer.close();
  },
);

test.each(["host", "check", "configuration", "prepare", "activate", "verify"] as const)(
  "unknown %s failures name the stage without leaking private data",
  (stage) => {
    const failure = providerInstallFailure(new Error("C:/private/token=secret"), stage);
    expect(failure.message).not.toMatch(/private|token|secret|Check your connection/);
    expect(failure.message.length).toBeLessThanOrEqual(160);
    expect(failure.code).not.toBe("PROVIDER_INSTALL_DOWNLOAD");
  },
);

test("unrecognized and prototype property codes cannot escape the allowlist", () => {
  for (const code of ["toString", "__proto__", "secret=value", "PROVIDER_INSTALL_FAKE"]) {
    expect(providerInstallFailure(Object.assign(new Error(code), { reason: code })).code).toBe(
      "PROVIDER_INSTALL_FAILED",
    );
  }
});

test("uncertain activation keeps files and tells the user to check before retrying", async () => {
  const discard = vi.fn(async () => {});
  const installer = new ProviderInstaller({
    destination: "/unused",
    connect: async () => ({
      check: async () => false,
      configuration: async () => "null",
      activate: async () => {
        throw new Error("private transport output");
      },
      close: async () => {},
    }),
    prepare: async () => ({ command: ["/unused/provider"], runtimePath: "/unused", discard }),
  });
  installer.start("owner", "host", "opencode");
  await installer.wait("owner");
  expect(installer.get("owner").job).toMatchObject({
    code: "PROVIDER_INSTALL_ACTIVATION",
    message: expect.stringContaining("Check again before retrying"),
  });
  expect(discard).not.toHaveBeenCalled();
  await installer.close();
});
