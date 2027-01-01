// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { DaemonTarget } from "../../utils/daemon-target.js";
import { describe, expect, test, vi } from "vitest";
import { OWNER_PERMISSIONS } from "@getpaseo/server/owner-permissions";
import { invitationPermissions } from "@getpaseo/protocol/invitation-permissions";

import {
  runPairCommand,
  resolveLocalPairingOffer,
  type PairCommandOutput,
  type PairingOffer,
} from "./pair.js";

const daemonTarget: DaemonTarget = {
  kind: "instance",
  home: path.join(tmpdir(), "amble-pair-fixture"),
};

const disabledOffer: PairingOffer = { relayEnabled: false, url: null, qr: null };
const enabledOffer: PairingOffer = {
  relayEnabled: true,
  url:
    "https://app.lyrestudio.net/#offer=" +
    Buffer.from(
      JSON.stringify({
        v: 2,
        serverId: "test",
        daemonPublicKeyB64: "key",
        relay: { endpoint: "relay.test" },
        enrollment: {
          kind: "amble-owner-v1",
          code: "one-time",
          // A real host trims the code to what every released app knows.
          permissions: invitationPermissions(OWNER_PERMISSIONS),
        },
      }),
    ).toString("base64url"),
  qr: null,
};

function offerWithPermissions(permissions: string[]): PairingOffer {
  return {
    relayEnabled: true,
    url:
      "https://app.lyrestudio.net/#offer=" +
      Buffer.from(
        JSON.stringify({
          v: 2,
          serverId: "test",
          daemonPublicKeyB64: "key",
          relay: { endpoint: "relay.test" },
          enrollment: { kind: "amble-owner-v1", code: "one-time", permissions },
        }),
      ).toString("base64url"),
    qr: null,
  };
}

interface RecordedPairCommandOutput extends PairCommandOutput {
  stdout: string[];
  stderr: string[];
  successes: string[];
  exitCode: number | undefined;
}

function createRecordedOutput(): RecordedPairCommandOutput {
  return {
    columns: 80,
    stdout: [],
    stderr: [],
    successes: [],
    exitCode: undefined,
    writeStdout(message) {
      this.stdout.push(message);
    },
    writeStderr(message) {
      this.stderr.push(message);
    },
    setExitCode(code) {
      this.exitCode = code;
    },
    success(message) {
      this.successes.push(message);
    },
  };
}

describe("daemon pair workflow", () => {
  test("old host offer is not displayed after explicit approval", async () => {
    const output = createRecordedOutput();
    const url =
      "https://app.lyrestudio.net/#offer=" +
      Buffer.from(
        JSON.stringify({
          v: 2,
          serverId: "test",
          daemonPublicKeyB64: "key",
          relay: { endpoint: "relay.test" },
        }),
      ).toString("base64url");
    await expect(
      runPairCommand(
        { daemonTarget, fullHost: true, deviceName: "Phone" },
        { resolveOffer: async () => ({ relayEnabled: true, url, qr: null }), output },
      ),
    ).rejects.toThrow("OWNER_HOST_UPDATE_REQUIRED");
    expect(output.stdout).toEqual([]);
  });
  test("legacy invocation cannot issue owner authority", async () => {
    const resolveOffer = vi.fn(async () => enabledOffer);
    const output = createRecordedOutput();
    await runPairCommand({ daemonTarget, relay: true, json: true }, { resolveOffer, output });
    expect(resolveOffer).not.toHaveBeenCalled();
    expect(output.exitCode).toBe(1);
    expect(output.stderr.join("")).toContain("OWNER_APPROVAL_REQUIRED");
    expect(output.stderr.join("")).toContain("all projects");
  });
  test("interactive decline prints direct guidance and creates no pairing output", async () => {
    const resolveOffer = vi.fn(async () => disabledOffer);
    const confirmRelay = vi.fn(async () => false);
    const printDirectGuidance = vi.fn();
    const output = createRecordedOutput();

    await runPairCommand(
      { daemonTarget, fullHost: true, deviceName: "Phone" },
      { resolveOffer, confirmRelay, printDirectGuidance, isInteractive: () => true, output },
    );

    expect(confirmRelay).toHaveBeenCalledOnce();
    expect(printDirectGuidance).toHaveBeenCalledOnce();
    expect(output.stderr.join("")).toContain("No pairing QR was created");
    expect(output.exitCode).toBe(1);
  });

  test("interactive consent enables relay and prints the refreshed offer", async () => {
    const resolveOffer = vi
      .fn<(options: { target: DaemonTarget; enableRelay?: boolean }) => Promise<PairingOffer>>()
      .mockResolvedValueOnce(disabledOffer)
      .mockResolvedValueOnce(enabledOffer);
    const output = createRecordedOutput();

    await runPairCommand(
      { daemonTarget, fullHost: true, deviceName: "Phone" },
      {
        resolveOffer,
        confirmRelay: async () => true,
        printDirectGuidance: vi.fn(),
        isInteractive: () => true,
        output,
      },
    );

    expect(resolveOffer).toHaveBeenNthCalledWith(2, expect.objectContaining({ enableRelay: true }));
    expect(output.stdout.join("")).toContain(enabledOffer.url ?? "");
    expect(output.successes).toEqual(["Relay enabled"]);
  });

  test("JSON mode never prompts and returns a structured relay-disabled error", async () => {
    const confirmRelay = vi.fn(async () => true);
    const output = createRecordedOutput();

    await runPairCommand(
      { daemonTarget, json: true, fullHost: true, deviceName: "Phone" },
      {
        resolveOffer: async () => disabledOffer,
        confirmRelay,
        printDirectGuidance: vi.fn(),
        isInteractive: () => true,
        output,
      },
    );

    expect(confirmRelay).not.toHaveBeenCalled();
    expect(output.stderr.join("")).toContain('"code":"RELAY_DISABLED"');
    expect(output.exitCode).toBe(1);
  });

  test("explicit relay opts in without prompting", async () => {
    const resolveOffer = vi.fn(async () => enabledOffer);
    const confirmRelay = vi.fn(async () => false);
    const output = createRecordedOutput();

    await runPairCommand(
      { daemonTarget, relay: true, json: true, fullHost: true, deviceName: "Phone" },
      {
        resolveOffer,
        confirmRelay,
        printDirectGuidance: vi.fn(),
        isInteractive: () => false,
        output,
      },
    );

    expect(resolveOffer).toHaveBeenCalledWith(expect.objectContaining({ enableRelay: true }));
    expect(confirmRelay).not.toHaveBeenCalled();
    expect(output.exitCode).toBeUndefined();
  });

  test("surfaces launch-override rejection", async () => {
    await expect(
      runPairCommand(
        { daemonTarget, relay: true, fullHost: true, deviceName: "Phone" },
        {
          resolveOffer: async () => {
            throw new Error("Relay is controlled by a daemon launch override");
          },
          confirmRelay: vi.fn(),
          printDirectGuidance: vi.fn(),
          isInteractive: () => false,
          output: createRecordedOutput(),
        },
      ),
    ).rejects.toThrow("launch override");
  });
});

test("offline pairing cannot create a host identity or grant, even with relay consent", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-offline-pair-"));
  const home = path.join(root, "home");
  try {
    for (const enableRelay of [undefined, true]) {
      await expect(resolveLocalPairingOffer({ paseoHome: home, enableRelay })).rejects.toThrow(
        "OWNER_APPROVAL_UNAVAILABLE",
      );
      expect(existsSync(home)).toBe(false);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("reviewed approval stays bound to the selected daemon", async () => {
  const target: DaemonTarget = { kind: "endpoint", host: "tcp://host.example:6777" };
  const resolveOffer = vi.fn(async () => enabledOffer);
  const output = createRecordedOutput();
  await runPairCommand(
    { daemonTarget: target, fullHost: true, deviceName: " Team phone ", json: true },
    { resolveOffer, output },
  );
  expect(resolveOffer).toHaveBeenCalledWith({
    target,
    enableRelay: false,
    approval: { label: "Team phone", permissions: [...OWNER_PERMISSIONS] },
  });
  expect(output.exitCode).toBeUndefined();
});

describe("owner approval scope", () => {
  test("requests exactly the owner permission set and never app.share", async () => {
    const resolveOffer = vi.fn(async () => enabledOffer);
    const output = createRecordedOutput();
    await runPairCommand(
      { daemonTarget, fullHost: true, deviceName: "Phone", json: true },
      { resolveOffer, output },
    );
    const request = resolveOffer.mock.calls[0]?.[0] as unknown as {
      approval: { permissions: string[] };
    };
    expect(request.approval.permissions).toEqual([...OWNER_PERMISSIONS]);
    expect(request.approval.permissions).not.toContain("app.share");
    expect(request.approval.permissions).toContain("access.manage");
    const review = output.stderr.join("");
    expect(review).toContain("Permissions: ");
    expect(review).not.toContain("app.share");
  });

  test("rejects an issued enrollment that is missing an owner permission", async () => {
    const reduced = OWNER_PERMISSIONS.filter((permission) => permission !== "workspace.write");
    await expect(
      runPairCommand(
        { daemonTarget, fullHost: true, deviceName: "Phone", json: true },
        {
          resolveOffer: async () => offerWithPermissions(reduced),
          output: createRecordedOutput(),
        },
      ),
    ).rejects.toThrow("OWNER_HOST_UPDATE_REQUIRED");
  });

  test("an issued owner enrollment is accepted and printed", async () => {
    const output = createRecordedOutput();
    await runPairCommand(
      { daemonTarget, fullHost: true, deviceName: "Phone", json: true },
      { resolveOffer: async () => enabledOffer, output },
    );
    expect(output.exitCode).toBeUndefined();
    expect(output.stdout.join("")).toContain(enabledOffer.url ?? "");
  });
});

describe("runPairCommand on a computer the relay refuses", () => {
  test.each([
    [true, 1],
    [false, 0],
  ])("warns only when refused (%s)", async (refused, warnings) => {
    const output = createRecordedOutput();
    await runPairCommand(
      { daemonTarget, fullHost: true, deviceName: "Phone" },
      {
        resolveOffer: async () => enabledOffer,
        relayRefused: async () => refused,
        isInteractive: () => false,
        output,
      },
    );
    expect(output.stderr.filter((line) => line.includes("need Premium"))).toHaveLength(warnings);
    expect(output.stdout.join("")).toContain("#offer=");
  });
});
