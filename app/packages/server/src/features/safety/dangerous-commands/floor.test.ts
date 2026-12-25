import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import type { AgentPermissionRequest } from "../../../server/agent/agent-sdk-types.js";
import { applyDangerousCommandFloor } from "./apply.js";
import { createFloorPreToolUseHook } from "./claude-hook.js";
import {
  annotateRequest,
  assessCommand,
  clampResponse,
  DEFAULT_FLOOR_POLICY,
  FLOOR_POLICY_FILE,
  inspectFloorPolicy,
  loadFloorPolicy,
  saveFloorMode,
  shellCommandOf,
} from "./floor.js";
import { isFlooredBash } from "./is-floored.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const dirs: string[] = [];
function tempHome(): string {
  const dir = createTempDirSync("floor-", { cleanup: "manual" });
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) removeTempDirSync(dir);
});

function bashRequest(command: string): AgentPermissionRequest {
  return {
    id: "r1",
    provider: "claude",
    name: "Bash",
    kind: "tool",
    input: { command },
    detail: { type: "shell", command },
    suggestions: [{ type: "addRules", behavior: "allow" }],
    actions: [
      { id: "allow", label: "Allow", behavior: "allow" },
      { id: "allow-always", label: "Always allow", behavior: "allow" },
      { id: "deny", label: "Deny", behavior: "deny" },
    ],
  };
}

describe("policy", () => {
  it("defaults to the floor when there is no file", () => {
    expect(loadFloorPolicy(tempHome(), {})).toEqual(DEFAULT_FLOOR_POLICY);
  });

  it("keeps the floor on when the file is unreadable", () => {
    const home = tempHome();
    writeFileSync(path.join(home, FLOOR_POLICY_FILE), "{not json");
    expect(loadFloorPolicy(home, {}).mode).toBe("floor");
  });

  it("lets the owner turn the floor off, from the file or the environment", () => {
    const home = tempHome();
    writeFileSync(path.join(home, FLOOR_POLICY_FILE), JSON.stringify({ mode: "off" }));
    expect(loadFloorPolicy(home, {}).mode).toBe("off");
    expect(loadFloorPolicy(tempHome(), { AMBLE_DANGEROUS_COMMAND_FLOOR: "off" }).mode).toBe("off");
  });

  it("demotes hardline findings to warnings when off, never hides them", () => {
    const verdict = assessCommand("rm -rf /", { mode: "off", allowRules: [] });
    expect(verdict?.tier).toBe("dangerous");
    expect(verdict?.findings.length).toBeGreaterThan(0);
  });

  it("drops only the rules the owner exempted", () => {
    const policy = { mode: "floor", allowRules: ["shutdown"] } as const;
    expect(assessCommand("reboot", policy)).toBeNull();
    expect(assessCommand("rm -rf /", policy)?.tier).toBe("hardline");
  });
});

describe("settings snapshot and save", () => {
  const fileOf = (home: string) => path.join(home, FLOOR_POLICY_FILE);
  const readJson = (home: string) => JSON.parse(readFileSync(fileOf(home), "utf8"));

  it("reports the default when there is no file", () => {
    expect(inspectFloorPolicy(tempHome(), {})).toEqual({
      effectiveMode: "floor",
      savedMode: null,
      allowRules: [],
      fileState: "missing",
      environmentOverride: null,
    });
  });

  it("reports what the file says and keeps the rules this switch does not touch", () => {
    const home = tempHome();
    writeFileSync(
      fileOf(home),
      JSON.stringify({ mode: "off", allowRules: ["shutdown"], future: { keep: true } }),
    );
    expect(inspectFloorPolicy(home, {})).toEqual({
      effectiveMode: "off",
      savedMode: "off",
      allowRules: ["shutdown"],
      fileState: "ok",
      environmentOverride: null,
    });
  });

  it("keeps the check on and names an unreadable file", () => {
    const home = tempHome();
    writeFileSync(fileOf(home), "{not json");
    expect(inspectFloorPolicy(home, {})).toMatchObject({
      effectiveMode: "floor",
      savedMode: null,
      fileState: "unreadable",
    });
    writeFileSync(fileOf(home), '["not", "an", "object"]');
    expect(inspectFloorPolicy(home, {}).fileState).toBe("unreadable");
  });

  it("names the environment variable as the reason the switch cannot decide", () => {
    const home = tempHome();
    writeFileSync(fileOf(home), JSON.stringify({ mode: "floor" }));
    expect(inspectFloorPolicy(home, { AMBLE_DANGEROUS_COMMAND_FLOOR: "off" })).toMatchObject({
      effectiveMode: "off",
      savedMode: "floor",
      environmentOverride: "off",
    });
  });

  it("writes the mode and preserves rules and unknown content", async () => {
    const home = tempHome();
    writeFileSync(
      fileOf(home),
      JSON.stringify({ mode: "floor", allowRules: ["shutdown"], future: { keep: true } }),
    );
    const result = await saveFloorMode(home, "off", {});
    expect(result).toMatchObject({ ok: true, snapshot: { effectiveMode: "off" } });
    expect(readJson(home)).toEqual({
      mode: "off",
      allowRules: ["shutdown"],
      future: { keep: true },
    });
    expect(loadFloorPolicy(home, {})).toEqual({ mode: "off", allowRules: ["shutdown"] });
  });

  it("creates the file when it is missing", async () => {
    const home = tempHome();
    await expect(saveFloorMode(home, "off", {})).resolves.toMatchObject({ ok: true });
    expect(readJson(home)).toEqual({ mode: "off" });
  });

  it("never overwrites a file it could not read", async () => {
    const home = tempHome();
    writeFileSync(fileOf(home), "{not json");
    await expect(saveFloorMode(home, "off", {})).resolves.toEqual({
      ok: false,
      reason: "unreadable",
    });
    expect(readFileSync(fileOf(home), "utf8")).toBe("{not json");
  });

  it("refuses to save while the environment variable decides", async () => {
    const home = tempHome();
    writeFileSync(fileOf(home), JSON.stringify({ mode: "floor" }));
    await expect(
      saveFloorMode(home, "off", { AMBLE_DANGEROUS_COMMAND_FLOOR: "off" }),
    ).resolves.toEqual({ ok: false, reason: "environment" });
    expect(readJson(home)).toEqual({ mode: "floor" });
  });
});

describe("request annotation", () => {
  it("reads the command from detail, input, and array commands", () => {
    expect(shellCommandOf(bashRequest("ls"))).toBe("ls");
    expect(
      shellCommandOf({
        id: "x",
        provider: "codex",
        name: "exec_command",
        kind: "tool",
        input: { cmd: ["rm", "-rf", "/"] },
      }),
    ).toBe("rm -rf /");
    expect(
      shellCommandOf({
        id: "x",
        provider: "claude",
        name: "Edit",
        kind: "tool",
        input: { command: "rm -rf /" },
      }),
    ).toBeNull();
  });

  // OpenCode names the command only in `patterns`, one entry per chained command.
  it("reads an OpenCode shell request that carries its command as patterns", () => {
    const request = {
      id: "per_1",
      provider: "opencode",
      name: "shell",
      kind: "tool" as const,
      input: { patterns: ["cd /tmp", "shutdown /s /t 3600"] },
      detail: { type: "unknown" as const, input: { permission: "shell" }, output: null },
    };
    expect(shellCommandOf(request)).toBe("cd /tmp\nshutdown /s /t 3600");
    applyDangerousCommandFloor(request);
    expect(request).toMatchObject({ metadata: { dangerousCommand: { tier: "hardline" } } });
    // The patterns of another tool are paths, not commands.
    expect(shellCommandOf({ ...request, name: "external_directory" })).toBeNull();
  });

  it("forces a one-time prompt with a reason for a hardline command", () => {
    const verdict = assessCommand("sudo rm -rf /", DEFAULT_FLOOR_POLICY)!;
    const annotated = annotateRequest(bashRequest("sudo rm -rf /"), verdict);
    expect(annotated.description).toContain("needs your approval every time");
    expect(annotated.suggestions).toBeUndefined();
    expect(annotated.actions?.map((action) => action.id)).toEqual(["allow", "deny"]);
    expect(annotated.metadata?.dangerousCommand).toMatchObject({ tier: "hardline", floor: true });
  });

  it("only warns for a dangerous command and keeps its options", () => {
    const verdict = assessCommand("git push --force", DEFAULT_FLOOR_POLICY)!;
    const annotated = annotateRequest(bashRequest("git push --force"), verdict);
    expect(annotated.description).toContain("Careful");
    expect(annotated.suggestions).toHaveLength(1);
    expect(annotated.actions).toHaveLength(3);
  });

  it("removes the remember-this-answer options in place from a floored request", () => {
    const request = bashRequest("rm -rf /");
    applyDangerousCommandFloor(request);
    expect(request.suggestions).toBeUndefined();
    expect(request.actions?.map((action) => action.id)).toEqual(["allow", "deny"]);
  });

  it("annotates in place through the manager seam and leaves clean requests alone", () => {
    const risky = bashRequest("echo hi; rm -rf /");
    applyDangerousCommandFloor(risky);
    expect(risky.metadata?.dangerousCommand).toBeDefined();
    const clean = bashRequest("git status");
    applyDangerousCommandFloor(clean);
    expect(clean.metadata).toBeUndefined();
    expect(clean.description).toBeUndefined();
  });
});

describe("response clamp", () => {
  const floored = (): AgentPermissionRequest => {
    const request = bashRequest("rm -rf /");
    applyDangerousCommandFloor(request);
    return request;
  };

  it("drops lasting permission updates and persistent action ids", () => {
    const clamped = clampResponse(floored(), {
      behavior: "allow",
      selectedActionId: "allow-always",
      updatedPermissions: [{ type: "addRules" }],
    });
    expect(clamped).toEqual({ behavior: "allow", selectedActionId: "allow" });
  });

  it("passes denials and unfloored requests through untouched", () => {
    expect(clampResponse(floored(), { behavior: "deny", message: "no" })).toEqual({
      behavior: "deny",
      message: "no",
    });
    const response = { behavior: "allow" as const, updatedPermissions: [{ type: "addRules" }] };
    expect(clampResponse(bashRequest("ls"), response)).toBe(response);
  });
});

describe("Claude seams", () => {
  const hook = createFloorPreToolUseHook(() => DEFAULT_FLOOR_POLICY);

  it("asks for a floored Bash command even when a mode would allow it", async () => {
    const result = await hook({
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command: "FOO=1 /bin/rm -rf '/'" },
    });
    expect(result).toMatchObject({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask" },
    });
  });

  it("stays silent for other tools, clean commands and junk input", async () => {
    expect(
      await hook({
        hook_event_name: "PreToolUse",
        tool_name: "Bash",
        tool_input: { command: "ls" },
      }),
    ).toEqual({});
    expect(
      await hook({
        hook_event_name: "PreToolUse",
        tool_name: "Edit",
        tool_input: { command: "rm -rf /" },
      }),
    ).toEqual({});
    expect(await hook(null)).toEqual({});
    expect(
      await hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: {} }),
    ).toEqual({});
  });

  it("keeps a floored Bash call out of the bypass shortcut", () => {
    expect(isFlooredBash("Bash", { command: "echo x && mkfs.ext4 /dev/sda1" })).toBe(true);
    expect(isFlooredBash("Bash", { command: "npm test" })).toBe(false);
    expect(isFlooredBash("Read", { command: "rm -rf /" })).toBe(false);
  });
});
