import { expect, test } from "vitest";
import type { PreviewClient } from "@/features/app-development/app-preview";
import { openWorkspaceApp, type WorkspaceAppPorts } from "./open-workspace-app";

function fixture() {
  const calls: unknown[] = [];
  let active = true;
  const input = {
    serverId: "host-a",
    workspaceId: "project-a",
    scriptName: "preview",
    client: {} as PreviewClient,
    isActive: () => active,
  };
  const ports: WorkspaceAppPorts = {
    resume: async (target) => {
      calls.push(["resume", target]);
      return false;
    },
    start: async ({ workspaceId, scriptName }) => {
      calls.push(["start", workspaceId, scriptName]);
      return { scriptName: "preview" };
    },
    open: async (target) => {
      calls.push(["open", target]);
    },
    configure: (target) => {
      calls.push(["configure", target]);
    },
  };
  return {
    input,
    ports,
    calls,
    cancel: () => {
      active = false;
    },
  };
}
test("App resumes the retained service without starting the default service or opening another viewer", async () => {
  const f = fixture();
  f.ports.resume = async (target) => {
    f.calls.push(["resume", target]);
    return true;
  };
  await openWorkspaceApp(f.input, f.ports);
  expect(f.calls).toEqual([["resume", { serverId: "host-a", workspaceId: "project-a" }]]);
});
test("a first app launch uses existing readiness and then opens the exact project", async () => {
  const f = fixture();
  await openWorkspaceApp(f.input, f.ports);
  expect(f.calls).toEqual([
    ["resume", { serverId: "host-a", workspaceId: "project-a" }],
    ["start", "project-a", "preview"],
    ["open", { serverId: "host-a", workspaceId: "project-a", scriptName: "preview" }],
  ]);
});
test("an unprepared project opens its own tools without choosing another app", async () => {
  const f = fixture();
  await openWorkspaceApp({ ...f.input, scriptName: undefined }, f.ports);
  expect(f.calls).toEqual([
    ["resume", { serverId: "host-a", workspaceId: "project-a" }],
    ["configure", { serverId: "host-a", workspaceId: "project-a" }],
  ]);
});
test("leaving during resume prevents a late service start", async () => {
  const f = fixture();
  f.ports.resume = async () => {
    f.cancel();
    return false;
  };
  await openWorkspaceApp(f.input, f.ports);
  expect(f.calls).toEqual([]);
});
test("leaving during readiness prevents a late preview presentation", async () => {
  const f = fixture();
  f.ports.start = async () => {
    f.cancel();
    return { scriptName: "preview" };
  };
  await openWorkspaceApp(f.input, f.ports);
  expect(f.calls).toEqual([["resume", { serverId: "host-a", workspaceId: "project-a" }]]);
});
test("resume denial is reported to the caller without falling through to another viewer", async () => {
  const f = fixture();
  f.ports.resume = async () => {
    throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  };
  await expect(openWorkspaceApp(f.input, f.ports)).rejects.toThrow("PREVIEW_CLIENT_UNAVAILABLE");
  expect(f.calls).toEqual([]);
});

test("an explicit preview choice resumes only that service", async () => {
  const f = fixture();
  f.ports.resume = async (target) => {
    f.calls.push(["resume", target]);
    return true;
  };
  await openWorkspaceApp({ ...f.input, resumeScriptName: "landing" }, f.ports);
  expect(f.calls).toEqual([
    [
      "resume",
      {
        serverId: "host-a",
        workspaceId: "project-a",
        scriptName: "landing",
      },
    ],
  ]);
});
