import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  AGENT_HOOK_PROVIDERS,
  installRegisteredAgentHooks,
  registeredAgentHooksAreInstalled,
  resolveHookActivity,
  uninstallRegisteredAgentHooks,
} from "../provider-registry.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const temporaryDirs: string[] = [];

afterEach(() => {
  while (temporaryDirs.length > 0) {
    const dir = temporaryDirs.pop();
    if (dir) removeTempDirSync(dir);
  }
});

function createTempDir(prefix: string): string {
  const dir = createTempDirSync(prefix, { cleanup: "manual" });
  temporaryDirs.push(dir);
  return dir;
}

function createGrokEnv(root: string) {
  return {
    env: {
      CLAUDE_CONFIG_DIR: join(root, "claude"),
      CODEX_HOME: join(root, "codex"),
      GROK_HOME: join(root, "grok"),
      OPENCODE_CONFIG_DIR: join(root, "opencode"),
    },
    homeDir: join(root, "home"),
  };
}

describe("Grok terminal activity hook provider", () => {
  it("installs a self-contained hooks file under GROK_HOME and uninstalls it", () => {
    const root = createTempDir("paseo-grok-hook-");
    const install = createGrokEnv(root);

    installRegisteredAgentHooks(install);

    const configPath = join(root, "grok", "hooks", "paseo-terminal-activity.json");
    expect(existsSync(configPath)).toBe(true);
    expect(registeredAgentHooksAreInstalled(install)).toBe(true);

    const parsed = JSON.parse(readFileSync(configPath, "utf8")) as {
      hooks: Record<string, unknown>;
    };
    const stop = parsed.hooks.Stop;
    expect(Array.isArray(stop)).toBe(true);
    expect(JSON.stringify(stop)).toContain("hooks grok Stop");

    installRegisteredAgentHooks(install);
    expect(existsSync(configPath)).toBe(true);

    uninstallRegisteredAgentHooks(install);
    expect(existsSync(configPath)).toBe(false);
    expect(registeredAgentHooksAreInstalled(install)).toBe(false);
  });

  it("defaults to ~/.grok/hooks when GROK_HOME is unset", () => {
    const root = createTempDir("paseo-grok-default-");
    const install = {
      env: {
        CLAUDE_CONFIG_DIR: join(root, "claude"),
        CODEX_HOME: join(root, "codex"),
        OPENCODE_CONFIG_DIR: join(root, "opencode"),
      },
      homeDir: join(root, "home"),
    };
    installRegisteredAgentHooks(install);
    expect(existsSync(join(root, "home", ".grok", "hooks", "paseo-terminal-activity.json"))).toBe(
      true,
    );
  });

  it("maps Grok hook events to Amble activity states", async () => {
    const provider = AGENT_HOOK_PROVIDERS.grok;
    expect(provider.events.map((event) => event.event)).toEqual(
      expect.arrayContaining([
        "UserPromptSubmit",
        "PermissionRequest",
        "Stop",
        "SessionEnd",
        "Notification",
      ]),
    );
    const noInput = {
      read: async () => null,
    };
    await expect(
      resolveHookActivity({ provider: "grok", event: "UserPromptSubmit", input: noInput }),
    ).resolves.toBe("running");
    await expect(
      resolveHookActivity({ provider: "grok", event: "PermissionRequest", input: noInput }),
    ).resolves.toBe("needs-input");
    await expect(
      resolveHookActivity({ provider: "grok", event: "Stop", input: noInput }),
    ).resolves.toBe("idle");
    await expect(
      resolveHookActivity({
        provider: "grok",
        event: "Notification",
        input: { read: async () => JSON.stringify({ notification_type: "permission_prompt" }) },
      }),
    ).resolves.toBe("needs-input");
    await expect(
      resolveHookActivity({
        provider: "grok",
        event: "Notification",
        input: { read: async () => JSON.stringify({ notification_type: "auth_success" }) },
      }),
    ).resolves.toBeNull();
  });
});
