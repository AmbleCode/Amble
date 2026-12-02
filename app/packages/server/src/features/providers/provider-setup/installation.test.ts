import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { checkProviderInstallation } from "./installation.js";
import { execCommand } from "../../../utils/spawn.js";

vi.mock("../../../utils/spawn.js", () => ({ execCommand: vi.fn(), spawnProcess: vi.fn() }));

const roots: string[] = [];
afterEach(async () => {
  vi.clearAllMocks();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

test("setup discovers a configured launcher without executing it or its arguments", async () => {
  expect(
    await checkProviderInstallation("missing-opencode", {
      command: { mode: "replace", argv: [process.execPath, "private-provider.cjs", "--custom"] },
    }),
  ).toBe(true);
  expect(execCommand).not.toHaveBeenCalled();
});

test("setup reports a definitely missing configured launcher without executing a lookup command", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-setup-discovery-"));
  roots.push(root);
  expect(
    await checkProviderInstallation("opencode", {
      command: { mode: "replace", argv: [path.join(root, "missing-provider")] },
    }),
  ).toBe(false);
  expect(execCommand).not.toHaveBeenCalled();
});

test("setup uses the configured PATH for default launcher discovery", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "amble-setup-discovery-"));
  roots.push(root);
  const name = "amble-setup-test-launcher";
  const file = path.join(root, process.platform === "win32" ? `${name}.cmd` : name);
  if (process.platform === "win32") {
    const entry = path.join(root, "entry.cjs");
    await writeFile(entry, "throw new Error('must never execute');");
    await writeFile(file, `@echo off\r\nsetlocal\r\n"${process.execPath}" "${entry}" %*\r\n`);
  } else await writeFile(file, "#!/bin/sh\nexit 99\n", { mode: 0o755 });
  expect(await checkProviderInstallation(name, { env: { PATH: root } })).toBe(true);
  expect(execCommand).not.toHaveBeenCalled();
});
