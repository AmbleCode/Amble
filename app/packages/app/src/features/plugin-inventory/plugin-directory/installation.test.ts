import { describe, expect, it, vi } from "vitest";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import { gitFixtureEntry, npmFixtureEntry } from "./fixtures.test-support";
import {
  directoryInstallationUnavailable,
  installedDirectoryIds,
  runDirectoryInstallation,
} from "./installation";

const npmEntry = npmFixtureEntry;
const gitEntry = gitFixtureEntry;
const plugin = (installation: PluginListItem["installation"]): PluginListItem => ({
  id: "different-runtime-id",
  path: "/plugins/fixture",
  enabled: true,
  status: "running",
  installation,
});

describe("directory installation", () => {
  it("recognizes the same package regardless of runtime ID and installed version", () => {
    expect(
      installedDirectoryIds(
        [npmEntry],
        [
          plugin({
            identity: { kind: "npm", packageName: "@example/bots-plugin", pluginPath: "." },
            currentRevision: "0.1.0",
          }),
        ],
      ),
    ).toEqual([npmEntry.id]);
  });

  it("distinguishes plugins in the same repository and unrelated reused manifest IDs", () => {
    const entries = [
      gitEntry,
      {
        ...gitEntry,
        id: "fixture/other",
        installInput: {
          ...gitEntry.installInput,
          source: "github:example/plugin-kit:plugins/other",
        },
      },
    ];
    expect(
      installedDirectoryIds(entries, [
        plugin({
          identity: {
            kind: "git",
            remote: "git@github.com:example/plugin-kit.git",
            pluginPath: "plugins/host-monitor",
          },
        }),
      ]),
    ).toEqual([gitEntry.id]);
    expect(
      installedDirectoryIds([npmEntry], [{ ...plugin(undefined), id: npmEntry.runtimeId }]),
    ).toEqual([]);
  });

  it.each([
    "ssh://github.com/example/plugin-kit.git",
    "ssh://git@github.com/example/plugin-kit.git",
    "git://github.com/example/plugin-kit.git",
  ])("recognizes existing GitHub source identity %s", (remote) => {
    expect(
      installedDirectoryIds(
        [gitEntry],
        [plugin({ identity: { kind: "git", remote, pluginPath: "plugins/host-monitor" } })],
      ),
    ).toEqual([gitEntry.id]);
  });

  it("does not confuse another host or monorepo path with an installed catalog source", () => {
    expect(
      installedDirectoryIds(
        [gitEntry],
        [
          plugin({
            identity: {
              kind: "git",
              remote: "https://github.com.example.org/example/plugin-kit.git",
              pluginPath: "plugins/host-monitor",
            },
          }),
        ],
      ),
    ).toEqual([]);
    expect(
      installedDirectoryIds(
        [gitEntry],
        [
          plugin({
            identity: {
              kind: "git",
              remote: "ssh://github.com/example/plugin-kit.git",
              pluginPath: ".",
            },
          }),
        ],
      ),
    ).toEqual([]);
  });

  it("retains the native execution gate and requires current source installation support and enablement", () => {
    const available = {
      native: false,
      connected: true,
      supported: true,
      sourceSupported: true,
      pluginsEnabled: true,
    };
    expect(directoryInstallationUnavailable(available)).toBeNull();
    expect(directoryInstallationUnavailable({ ...available, native: true })).toContain(
      "desktop or web",
    );
    expect(directoryInstallationUnavailable({ ...available, connected: false })).toContain(
      "Connect",
    );
    expect(directoryInstallationUnavailable({ ...available, sourceSupported: false })).toContain(
      "Update",
    );
    expect(directoryInstallationUnavailable({ ...available, pluginsEnabled: false })).toContain(
      "Enable plugins",
    );
  });

  it("submits the exact reviewed source and commit only after explicit confirmation", async () => {
    const install = vi.fn(async () => ({ id: "installed" }));
    const confirm = vi.fn(async () => true);
    expect(
      await runDirectoryInstallation(gitEntry, { isCurrent: () => true, confirm, install }),
    ).toEqual({ id: "installed" });
    expect(confirm).toHaveBeenCalledOnce();
    expect(install).toHaveBeenCalledExactlyOnceWith(gitEntry.installInput);
    expect(gitEntry.installInput.ref).toMatch(/^[a-f0-9]{40}$/);
  });

  it("does not install after cancellation, a failed check or revoked scope during confirmation", async () => {
    const install = vi.fn(async () => ({}));
    const confirm = vi.fn(async () => false);
    expect(
      await runDirectoryInstallation(npmEntry, { isCurrent: () => true, confirm, install }),
    ).toBeNull();
    const failed = {
      ...npmEntry,
      verification: { ...npmEntry.verification, status: "static-check-failed" as const },
    };
    expect(
      await runDirectoryInstallation(failed, { isCurrent: () => true, confirm, install }),
    ).toBeNull();
    expect(confirm).toHaveBeenCalledOnce();
    let current = true;
    expect(
      await runDirectoryInstallation(npmEntry, {
        isCurrent: () => current,
        confirm: async () => {
          current = false;
          return true;
        },
        install,
      }),
    ).toBeNull();
    expect(install).not.toHaveBeenCalled();
  });

  it("retains host denial errors for the existing Settings recovery feedback", async () => {
    const denial = new Error("Permission denied");
    await expect(
      runDirectoryInstallation(npmEntry, {
        isCurrent: () => true,
        confirm: async () => true,
        install: async () => {
          throw denial;
        },
      }),
    ).rejects.toBe(denial);
  });
});
