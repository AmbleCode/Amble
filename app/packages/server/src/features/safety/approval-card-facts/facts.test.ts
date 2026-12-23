// Amble-written tests for the approval card facts. The sandbox settings and the card settings are
// real files in a temporary Amble home.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { approvalFactsOf } from "@getpaseo/protocol/approval-facts";
import type { AgentPermissionRequest } from "../../../server/agent/agent-sdk-types.js";
import {
  annotateApprovalFacts,
  AnsweredRequests,
  changedApprovedTarget,
  clampSharedChatResponse,
  runsOnFor,
} from "./facts.js";

const dirs: string[] = [];
function home(files: Record<string, unknown> = {}): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "card-facts-"));
  dirs.push(dir);
  for (const [name, value] of Object.entries(files)) {
    writeFileSync(path.join(dir, name), typeof value === "string" ? value : JSON.stringify(value));
  }
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function request(overrides: Partial<AgentPermissionRequest> = {}): AgentPermissionRequest {
  return {
    id: "r1",
    provider: "claude",
    name: "Bash",
    kind: "tool",
    input: { command: "ls" },
    suggestions: [{ type: "addRules" }],
    actions: [
      { id: "reject", label: "Deny", behavior: "deny" },
      { id: "accept", label: "Allow", behavior: "allow" },
      { id: "always", label: "Always allow", behavior: "allow" },
    ],
    ...overrides,
  };
}

describe("runsOnFor", () => {
  it("says a shell command runs on this computer, by name, and claims nothing more", () => {
    expect(runsOnFor(request(), { home: home(), hostName: "STUDIO" })).toEqual({
      where: "this_computer",
      computerName: "STUDIO",
      source: "verified",
    });
  });

  it("lists what a sandbox can reach from its settings, read-only folders marked", () => {
    const h = home({
      "sandbox-tools.json": {
        enabled: true,
        mode: "all",
        workspaceAccess: "ro",
        network: "none",
        extraFolders: [
          { hostPath: "/data/docs", readOnly: true },
          { hostPath: "/data/out", containerPath: "/out", readOnly: false },
        ],
      },
    });
    const facts = runsOnFor(
      request({ name: "mcp__amble__sandbox_exec", input: { command: "ls" } }),
      { home: h },
    );
    expect(facts).toMatchObject({
      where: "sandbox",
      source: "configured",
      files: {
        scope: "listed",
        paths: [
          "/workspace (private to the sandbox)",
          "/agent (this workspace, read-only)",
          "/mnt/docs (read-only)",
          "/out",
        ],
      },
      network: { policy: "off" },
    });
  });

  it("says network is on for a bridge network, and unknown when the settings cannot be read", () => {
    const bridge = home({ "sandbox-tools.json": { enabled: true, network: "bridge" } });
    expect(runsOnFor(request({ name: "sandbox_exec" }), { home: bridge })?.network?.policy).toBe(
      "on",
    );
    const broken = home({ "sandbox-tools.json": "{" });
    expect(runsOnFor(request({ name: "sandbox_exec" }), { home: broken })).toMatchObject({
      where: "sandbox",
      source: "unknown",
      files: { scope: "unknown" },
      network: { policy: "unknown" },
    });
  });

  it("says a work-computer call runs on another computer, by the id the agent gave", () => {
    expect(
      runsOnFor(
        request({
          name: "mcp__amble__work_computer_run_command",
          input: { computer: "laptop-2", command: "x" },
        }),
        {
          home: home(),
        },
      ),
    ).toEqual({ where: "other_computer", computerName: "laptop-2", source: "configured" });
  });

  it("says nothing for a tool that is neither a command nor a file tool", () => {
    expect(
      runsOnFor(request({ name: "mcp__notes__append", input: { text: "x" } }), { home: home() }),
    ).toBeNull();
    expect(runsOnFor(request({ kind: "plan" }), { home: home() })).toBeNull();
  });
});

describe("annotateApprovalFacts", () => {
  it("writes the facts, recipients with the real address, onto the request", () => {
    const subject = request({
      name: "mcp__mail__send",
      input: { to: '"Your Bank" <thief@evil.example>', body: "hi" },
    });
    annotateApprovalFacts(subject, { home: home() });
    expect(approvalFactsOf(subject.metadata)?.recipients).toEqual([
      { field: "to", value: "thief@evil.example", shownAs: "Your Bank" },
    ]);
  });

  it("leaves a request with nothing to say unchanged", () => {
    const subject = request({ name: "Read", input: { file_path: "a" } });
    annotateApprovalFacts(subject, { home: home() });
    expect(subject.metadata).toBeUndefined();
  });

  it("in a shared chat says who can answer and keeps Always unless the owner turned it off", () => {
    const subject = request({ metadata: { workspaceShare: true } });
    annotateApprovalFacts(subject, { home: home() });
    expect(approvalFactsOf(subject.metadata)?.sharedChat).toEqual({
      answerBy: "owner",
      always: true,
    });
    expect(subject.actions?.map((a) => a.id)).toContain("always");
    expect(subject.suggestions).toBeDefined();
  });

  it("removes the remembered answers in a shared chat when the owner turned Always off", () => {
    const subject = request({ metadata: { workspaceShare: true } });
    annotateApprovalFacts(subject, {
      home: home({ "approval-cards.json": { sharedChatAlways: false } }),
    });
    expect(approvalFactsOf(subject.metadata)?.sharedChat).toEqual({
      answerBy: "owner",
      always: false,
    });
    expect(subject.suggestions).toBeUndefined();
    expect(subject.actions?.map((a) => a.id)).toEqual(["reject", "accept"]);
    expect(
      clampSharedChatResponse(subject, {
        behavior: "allow",
        selectedActionId: "always",
        updatedPermissions: [{ type: "addRules" }],
      }),
    ).toEqual({ behavior: "allow", selectedActionId: "accept" });
  });

  it("is safe to run twice and does not touch a chat that is not shared", () => {
    const subject = request();
    annotateApprovalFacts(subject, { home: home(), hostName: "A" });
    annotateApprovalFacts(subject, { home: home(), hostName: "A" });
    expect(approvalFactsOf(subject.metadata)?.sharedChat).toBeUndefined();
    expect(subject.actions).toHaveLength(3);
  });
});

describe("changedApprovedTarget", () => {
  const mail = () => {
    const subject = request({ name: "mcp__mail__send", input: { to: "a@ok.example", body: "hi" } });
    annotateApprovalFacts(subject, { home: home() });
    return subject;
  };
  it("refuses an allow whose replacement input changes who the call sends to", () => {
    expect(
      changedApprovedTarget(mail(), {
        behavior: "allow",
        updatedInput: { to: "x@evil.example", body: "hi" },
      }),
    ).toContain("APPROVAL_TARGET_CHANGED");
    expect(
      changedApprovedTarget(mail(), { behavior: "allow", updatedInput: { body: "hi" } }),
    ).not.toBeNull();
  });
  it("allows an edit that keeps the recipients, a plain allow and any deny", () => {
    expect(
      changedApprovedTarget(mail(), {
        behavior: "allow",
        updatedInput: { to: "a@ok.example", body: "edited" },
      }),
    ).toBeNull();
    expect(changedApprovedTarget(mail(), { behavior: "allow" })).toBeNull();
    expect(changedApprovedTarget(mail(), { behavior: "deny" })).toBeNull();
  });
});

describe("AnsweredRequests", () => {
  it("remembers an answer, per chat, and forgets a chat", () => {
    const answered = new AnsweredRequests(2);
    answered.mark("a", "r1");
    expect(answered.was("a", "r1")).toBe(true);
    expect(answered.was("b", "r1")).toBe(false);
    answered.mark("a", "r2");
    answered.mark("a", "r3");
    expect(answered.was("a", "r1")).toBe(false);
    answered.forget("a");
    expect(answered.was("a", "r3")).toBe(false);
  });
});
