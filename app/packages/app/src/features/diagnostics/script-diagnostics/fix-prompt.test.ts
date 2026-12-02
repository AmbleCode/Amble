import { describe, expect, it } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { boundOutputTail, buildScriptFixPrompt } from "./fix-prompt";

function script(
  input: Partial<WorkspaceScriptPayload> & Pick<WorkspaceScriptPayload, "scriptName">,
): WorkspaceScriptPayload {
  return {
    scriptName: input.scriptName,
    type: input.type ?? "script",
    hostname: input.hostname ?? input.scriptName,
    port: input.port ?? null,
    localProxyUrl: input.localProxyUrl,
    publicProxyUrl: input.publicProxyUrl,
    proxyUrl: input.proxyUrl ?? null,
    lifecycle: input.lifecycle ?? "stopped",
    health: input.health ?? null,
    exitCode: input.exitCode ?? null,
    terminalId: input.terminalId ?? null,
    ...(input.outputTail !== undefined ? { outputTail: input.outputTail } : {}),
  };
}

describe("buildScriptFixPrompt", () => {
  it("describes the failed script and quotes its retained output", () => {
    const prompt = buildScriptFixPrompt(
      script({
        scriptName: "backend",
        type: "service",
        lifecycle: "stopped",
        health: "unhealthy",
        exitCode: 23,
        outputTail: "error: port 8788 already in use",
      }),
    );

    expect(prompt).toContain('"backend" service');
    expect(prompt).toContain("lifecycle stopped");
    expect(prompt).toContain("exit code 23");
    expect(prompt).toContain("health unhealthy");
    expect(prompt).toContain("approved workspace");
    expect(prompt).toContain("error: port 8788 already in use");
  });

  it("omits exit code and output for a clean running script", () => {
    const prompt = buildScriptFixPrompt(
      script({
        scriptName: "preview",
        type: "service",
        lifecycle: "running",
        health: "healthy",
      }),
    );

    expect(prompt).toContain("lifecycle running");
    expect(prompt).toContain("health healthy");
    expect(prompt).not.toContain("exit code");
    expect(prompt).not.toContain("Retained script output");
  });

  it("keeps only the most recent bounded output", () => {
    const output = `${"x".repeat(10_000)}TAIL-MARKER`;
    const prompt = buildScriptFixPrompt(
      script({ scriptName: "broken", lifecycle: "stopped", exitCode: 1, outputTail: output }),
    );

    expect(prompt).toContain("[earlier output omitted]");
    expect(prompt).toContain("TAIL-MARKER");
    const quoted = prompt.split("```text\n")[1]?.split("\n```")[0] ?? "";
    expect(quoted.length).toBeLessThan(4_000 + "[earlier output omitted]\n".length + 1);
  });
});

describe("boundOutputTail", () => {
  it("leaves output at or below the bound untouched", () => {
    expect(boundOutputTail("short")).toBe("short");
    const exact = "y".repeat(4_000);
    expect(boundOutputTail(exact)).toBe(exact);
  });

  it("keeps the newest characters when truncating", () => {
    const bounded = boundOutputTail(`${"z".repeat(4_000)}newest`, 4_000);
    expect(bounded.startsWith("[earlier output omitted]\n")).toBe(true);
    expect(bounded.endsWith("newest")).toBe(true);
    expect(bounded).toHaveLength("[earlier output omitted]\n".length + 4_000);
  });
});
