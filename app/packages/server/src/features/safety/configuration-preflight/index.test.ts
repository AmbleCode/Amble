import { describe, expect, test, vi } from "vitest";
import {
  ConfigurationPreflightService,
  assertPreflightCurrent,
  scanSelectedConfiguration,
} from "./index.js";
const selected = (content = "{}") => ({
  kind: "plugin",
  source: "selected-local-package",
  version: "1",
  inventoryComplete: true,
  files: [{ path: "package.json", content }],
});
describe("selected configuration preflight", () => {
  test("finds scripts, secrets, broad permission and conflicting hooks without returning content", () => {
    const secret = "sk-proj-abcdefghijklmnopqrstuvw";
    const content = JSON.stringify({
      scripts: { postinstall: "run a command" },
      permissions: ["*"],
      token: secret,
      hooks: {
        PreToolUse: [
          { matcher: "*", hooks: ["one"] },
          { matcher: "*", hooks: ["two"] },
        ],
      },
    });
    const report = scanSelectedConfiguration(selected(content));
    expect(report.findings.map((row) => row.code)).toEqual(
      expect.arrayContaining([
        "INSTALL_SCRIPT",
        "KNOWN_SECRET",
        "BROAD_PERMISSION",
        "CONFLICTING_HOOK",
      ]),
    );
    expect(JSON.stringify(report)).not.toContain(secret);
    expect(JSON.stringify(report)).not.toContain("run a command");
    expect(report.executionAuthorized).toBe(false);
    expect(
      scanSelectedConfiguration(selected('{"password":"long-private-value123"}')).findings.map(
        (row) => row.code,
      ),
    ).toContain("KNOWN_SECRET");
  });
  test("changed source/version/content invalidates exact review", () => {
    const report = scanSelectedConfiguration(selected());
    for (const changed of [
      { ...selected(), version: "2" },
      { ...selected(), source: "new-source" },
      selected('{"name":"changed"}'),
    ])
      expect(() => assertPreflightCurrent(report, changed)).toThrow(
        "CONFIGURATION_PREFLIGHT_REVIEW_CHANGED",
      );
    const next = scanSelectedConfiguration({
      ...selected(),
      version: "2",
      previous: { sourceDigest: report.sourceDigest, version: "1", binding: report.binding },
    });
    expect(next.findings.map((row) => row.code)).toContain("PROVENANCE_CHANGED");
  });
  test("malformed, incomplete and out-of-bounds inventories never look clean", () => {
    expect(scanSelectedConfiguration(selected("{")).status).toBe("incomplete");
    expect(scanSelectedConfiguration({ ...selected(), inventoryComplete: false }).status).toBe(
      "incomplete",
    );
    expect(
      scanSelectedConfiguration({ ...selected(), files: [{ path: "../../outside", content: "x" }] })
        .status,
    ).toBe("unavailable");
    expect(
      scanSelectedConfiguration({
        ...selected(),
        files: Array.from({ length: 5 }, (_, i) => ({
          path: `${i}.md`,
          content: "x".repeat(65_536),
        })),
      }).status,
    ).toBe("unavailable");
    expect(
      scanSelectedConfiguration({
        ...selected(),
        files: [
          { path: "a.json", content: "{}" },
          { path: "A.json", content: "{}" },
        ],
      }).status,
    ).toBe("unavailable");
  });
  test("denies before package read and again after asynchronous revocation", async () => {
    const readSelected = vi.fn(async () => selected());
    const service = new ConfigurationPreflightService({ readSelected });
    await expect(
      service.inspect({ authorize: async () => false }, { kind: "plugin", id: "one" }),
    ).rejects.toThrow("CONFIGURATION_PREFLIGHT_DENIED");
    expect(readSelected).not.toHaveBeenCalled();
    let allowed = true;
    readSelected.mockImplementation(async () => {
      allowed = false;
      return selected();
    });
    await expect(
      service.inspect({ authorize: async () => allowed }, { kind: "plugin", id: "one" }),
    ).rejects.toThrow("CONFIGURATION_PREFLIGHT_DENIED");
  });
});
