import { existsSync } from "node:fs";
import { link, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentPermissionRequest } from "@getpaseo/protocol/agent-types";
import type { AgentPublishAccess } from "../agent-publish/contracts.js";
import type { StoreReleaseEnvironment } from "../store-submission/index.js";
import { createPublishSetupApprovals } from "./approvals.js";
import { publishSetupAttendance } from "./attendance.js";
import { createPublishSetupService, type PublishSetupAttendance } from "./service.js";
import { registerPublishSetupToolsInScope, type PublishSetupToolPort } from "./tools.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----\nMIIEfake\n-----END PRIVATE KEY-----";
const APP_JSON = `${JSON.stringify({ expo: { name: "Demo" } }, null, 2)}\n`;

let base: string;
let root: string;
let allowed: boolean;
let attendance: PublishSetupAttendance;
let turn: number;
let cards: AgentPermissionRequest[];
let onCard: (request: AgentPermissionRequest) => void;

const approvals = createPublishSetupApprovals(
  {
    getAgent: () => ({ provider: "claude" }),
    publishSitePrompt: async (_agentId, request) => {
      cards.push(request);
      onCard(request);
    },
    resolveSitePrompt: async () => {},
  },
  500,
);

const environment: StoreReleaseEnvironment = {
  readTextFile: () => null,
  exists: existsSync,
  join,
  env: {},
  platform: "linux",
  homeDir: "/nowhere",
  run: async () => {
    throw new Error("No process may start");
  },
};

const service = createPublishSetupService({
  approvals,
  environment,
  attendance: async () => attendance,
  turn: () => turn,
});

const access = (): AgentPublishAccess => ({
  agentId: "agent-1",
  workspaceId: "workspace-1",
  projectId: "project-1",
  cwd: root,
  scopeId: "scope-1",
  authorize: async () => allowed,
});

const person = { person: true, mayPublish: async () => true };
const answer = (
  request: AgentPermissionRequest,
  responder: Parameters<typeof approvals.respond>[3] = person,
) =>
  approvals.respond(
    "agent-1",
    request.id,
    { behavior: "allow", selectedActionId: "apply" },
    responder,
  );

const identity = { kind: "app-identity", platform: "ios", identifier: "com.example.demo" } as const;
const change = (input: unknown) => service.change(access(), { change: input });
const text = (path: string) => readFile(join(root, path), "utf8");
const put = async (path: string, content: string) => {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), content);
};

beforeEach(async () => {
  base = await createTempDir("amble-publish-setup-", { cleanup: "manual" });
  root = join(base, "project");
  await mkdir(root);
  await put("app.json", APP_JSON);
  allowed = true;
  attendance = "attended";
  turn = 1;
  cards = [];
  onCard = (request) => void answer(request);
});
afterEach(async () => {
  await removeTempDir(base);
});

describe("a change the person approves", () => {
  it("shows the exact diff and writes only that file", async () => {
    await expect(change(identity)).resolves.toEqual({ status: "written", path: "app.json" });
    expect(JSON.parse(await text("app.json")).expo.ios.bundleIdentifier).toBe("com.example.demo");
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ title: "Change app.json?", detail: { type: "edit" } });
    expect(JSON.stringify(cards[0]!.detail)).toContain("com.example.demo");
  });

  it("writes fastlane settings as literals and keeps other lines", async () => {
    await put("fastlane/Appfile", '# mine\nteam_id "ABCDE12345"\nputs "hello"\n');
    await put(".amble/store/play-service-account.json", "{}");
    await change({ kind: "appfile", appleTeamId: "ZZZZZ99999", useSavedPlayKey: true });
    expect(await text("fastlane/Appfile")).toBe(
      '# mine\nteam_id("ZZZZZ99999")\nputs "hello"\njson_key_file(".amble/store/play-service-account.json")\n',
    );
  });

  it("replaces a multi-line screenshot list and writes listing text", async () => {
    await put("fastlane/Snapfile", 'devices([\n  "iPad Pro (12.9-inch)",\n])\n');
    await change({ kind: "screenshots", platform: "ios", devices: ["iPhone 16 Pro"] });
    expect(await text("fastlane/Snapfile")).toBe('devices(["iPhone 16 Pro"])\n');
    await change({
      kind: "listing-text",
      platform: "android",
      locale: "en-US",
      field: "changelog",
      text: "Fixes.",
    });
    expect(await text("fastlane/metadata/android/en-US/changelogs/default.txt")).toBe("Fixes.\n");
  });
});

describe("refusals", () => {
  const nothingWritten = async () => {
    expect(await text("app.json")).toBe(APP_JSON);
    expect(existsSync(join(root, "fastlane"))).toBe(false);
  };

  it("without Publish permission, before anything is read or shown", async () => {
    allowed = false;
    await expect(change(identity)).rejects.toMatchObject({ code: "PUBLISH_SETUP_DENIED" });
    await expect(service.read(access())).rejects.toMatchObject({ code: "PUBLISH_SETUP_DENIED" });
    expect(cards).toEqual([]);
    await nothingWritten();
  });

  it("when permission is withdrawn while the card is open", async () => {
    onCard = (request) => {
      allowed = false;
      void answer(request);
    };
    await expect(change(identity)).rejects.toMatchObject({ code: "PUBLISH_SETUP_DENIED" });
    await nothingWritten();
  });

  it.each([
    ["unattended", "PUBLISH_SETUP_UNATTENDED"],
    ["skips-prompts", "PUBLISH_SETUP_MODE"],
  ] as const)("in a %s turn, without showing a card", async (state, code) => {
    attendance = state;
    await expect(change(identity)).rejects.toMatchObject({ code });
    expect(cards).toEqual([]);
    await nothingWritten();
  });

  it("when the card outlives the turn that showed it", async () => {
    onCard = (request) => {
      turn = 2;
      void answer(request);
    };
    await expect(change(identity)).rejects.toMatchObject({ code: "PUBLISH_SETUP_NOT_APPROVED" });
    await nothingWritten();
  });

  it("when the person says no", async () => {
    onCard = (request) =>
      void approvals.respond(
        "agent-1",
        request.id,
        { behavior: "deny" },
        { person: true, mayPublish: async () => true },
      );
    await expect(change(identity)).rejects.toMatchObject({ code: "PUBLISH_SETUP_NOT_APPROVED" });
    await nothingWritten();
  });

  it.each([
    ["an agent or relayed answer", { mayPublish: async () => true }],
    ["a client without Publish access", { person: true, mayPublish: async () => false }],
  ])("when only %s approves", async (_name, responder) => {
    let reply: unknown;
    onCard = (request) => void answer(request, responder).then((value) => (reply = value));
    await expect(change(identity)).rejects.toMatchObject({ code: "PUBLISH_SETUP_NOT_APPROVED" });
    expect(reply).toMatchObject({ behavior: "deny" });
    await nothingWritten();
  });

  it("does not accept an answer for another agent's card or a plain allow", async () => {
    onCard = (request) =>
      void Promise.all([
        approvals.respond("agent-2", request.id, { behavior: "allow" }, person),
        approvals.respond("agent-1", request.id, { behavior: "allow" }, person),
      ]);
    await expect(change(identity)).rejects.toMatchObject({ code: "PUBLISH_SETUP_NOT_APPROVED" });
    await nothingWritten();
  });

  it("when the file changed while the card was open", async () => {
    onCard = (request) => void put("app.json", "{}").then(() => answer(request));
    await expect(change(identity)).rejects.toMatchObject({ code: "PUBLISH_SETUP_STALE" });
    expect(await text("app.json")).toBe("{}");
  });

  it.each([
    { kind: "listing-text", platform: "ios", locale: "../..", field: "name", text: "x" },
    { kind: "listing-text", platform: "ios", locale: "en/../..", field: "name", text: "x" },
    { kind: "listing-text", platform: "ios", locale: "en-US", field: "../../x", text: "x" },
    { kind: "listing-text", platform: "ios", locale: "en-US", field: "title", text: "x" },
    { kind: "appfile", path: "../outside", appleTeamId: "ABCDE12345" },
    { kind: "appfile", appleId: 'a@b.co"; system("x")' },
    { kind: "screenshots", platform: "ios", scheme: "#{`id`}" },
    { kind: "write-file", path: "../x", content: "x" },
  ])("for path or code input %#", async (input) => {
    await expect(change(input)).rejects.toMatchObject({ code: "PUBLISH_SETUP_INVALID" });
    expect(cards).toEqual([]);
    await nothingWritten();
  });

  it("when a folder or file in the way leads outside the project", async () => {
    const outside = join(base, "outside");
    await mkdir(outside);
    await symlink(outside, join(root, "fastlane"), "junction");
    await expect(change({ kind: "appfile", appleTeamId: "ABCDE12345" })).rejects.toMatchObject({
      code: "PUBLISH_SETUP_PATH",
    });
    expect(existsSync(join(outside, "Appfile"))).toBe(false);

    await writeFile(join(outside, "app.json"), APP_JSON);
    await rm(join(root, "app.json"));
    await link(join(outside, "app.json"), join(root, "app.json"));
    await expect(change(identity)).rejects.toMatchObject({ code: "PUBLISH_SETUP_PATH" });
    expect(cards).toEqual([]);
  });

  it.each([
    { kind: "appfile", appleTeamId: "ABCDE12345", password: "hunter2hunter2" },
    { kind: "appfile", apiKey: "AIzaSyA1234567890abcdefghijklmnopqrstu" },
    {
      kind: "listing-text",
      platform: "ios",
      locale: "en-US",
      field: "description",
      text: PRIVATE_KEY,
    },
    {
      kind: "listing-text",
      platform: "ios",
      locale: "en-US",
      field: "description",
      text: "Token ghp_abcdefghijklmnopqrstuvwxyz0123456789",
    },
  ])("for secret input %#, without echoing it", async (input) => {
    const error = await change(input).catch((caught: Error & { code?: string }) => caught);
    expect(["PUBLISH_SETUP_SECRET", "PUBLISH_SETUP_INVALID"]).toContain(
      (error as { code?: string }).code,
    );
    expect((error as Error).message).not.toMatch(/hunter2|AIza|MIIE|ghp_/);
    expect(cards).toEqual([]);
    await nothingWritten();
  });

  it.each([
    'ENV["FASTLANE_PASSWORD"] = "hunter2hunter2"',
    "ENV['MATCH_PASSWORD'] ||= 'hunter2hunter2'",
    'ENV.store("FASTLANE_SESSION_TOKEN", "hunter2hunter2")',
    'apple_dev_portal_password "hunter2hunter2"',
    'api_key("hunter2hunter2")',
  ])("rather than show or rewrite a file that already holds %s", async (line) => {
    await put("fastlane/Appfile", `${line}\n`);
    await expect(change({ kind: "appfile", appleTeamId: "ABCDE12345" })).rejects.toMatchObject({
      code: "PUBLISH_SETUP_SECRET",
    });
    expect(cards).toEqual([]);
  });

  it("to rewrite custom code", async () => {
    await put("fastlane/Appfile", 'for_lane :x do\n  team_id "ABCDE12345"\nend\n');
    await expect(change({ kind: "appfile", appleTeamId: "ZZZZZ99999" })).rejects.toMatchObject({
      code: "PUBLISH_SETUP_CUSTOM",
    });
  });
});

describe("reading", () => {
  it("reports credential presence and never a key or other file content", async () => {
    await put(".amble/store/play-service-account.json", `{"private_key":"SECRETKEY"}`);
    await put(".amble/store/match-password", "SECRETPASSWORD\n");
    await put(
      "fastlane/Appfile",
      'app_identifier "com.example.demo"\nENV["X_PASSWORD"] = "SECRETENV1"\n',
    );
    await put("fastlane/metadata/en-US/name.txt", "Demo\n");
    const result = await service.read(access());
    expect(result.savedCredentials).toMatchObject({ android: true, ios: false });
    expect(result.appfile).toMatchObject({ withheld: true });
    expect(result.listingTextEnUS).toMatchObject({ "fastlane/metadata/en-US/name.txt": "Demo\n" });
    expect(JSON.stringify(result)).not.toContain("SECRET");
  });
});

describe("who is attending", () => {
  const modes = [
    { id: "default", label: "Default" },
    { id: "acceptEdits", label: "Accept edits" },
    { id: "auto", label: "Auto" },
    { id: "plan", label: "Plan" },
    { id: "dontAsk", label: "Don't ask" },
    { id: "bypassPermissions", label: "Bypass", isUnattended: true },
    { id: "mystery", label: "Mystery" },
  ];
  const agent = (currentModeId: string | null, extra: object = {}) => ({
    provider: "claude",
    currentModeId,
    availableModes: modes,
    labels: {},
    ...extra,
  });

  it("accepts only a person's own turn in an ask-first mode", () => {
    expect(publishSetupAttendance({ agent: agent("default"), personRequestTurn: true })).toBe(
      "attended",
    );
    for (const mode of [
      "acceptEdits",
      "auto",
      "plan",
      "dontAsk",
      "bypassPermissions",
      "mystery",
      null,
    ])
      expect(publishSetupAttendance({ agent: agent(mode), personRequestTurn: true })).toBe(
        "skips-prompts",
      );
  });

  it.each([
    ["a scheduled or agent-sent turn", agent("default"), false],
    ["a daemon-run agent", agent("default", { owner: { kind: "daemon" } }), true],
    ["a delegated agent", agent("default", { labels: { "paseo.parent-agent-id": "p" } }), true],
    ["a missing agent", null, true],
  ])("refuses %s", (_name, value, personRequestTurn) => {
    expect(publishSetupAttendance({ agent: value, personRequestTurn })).toBe("unattended");
  });
});

describe("the tools", () => {
  const register = (port: PublishSetupToolPort, callerAgentId: string) => {
    const tools = new Map<string, (input: unknown, context: object) => Promise<unknown>>();
    registerPublishSetupToolsInScope({ callerAgentId }, port, (name, _config, handler) =>
      tools.set(name, handler as never),
    );
    return tools;
  };

  it("offer only reading and one approved change, never release or upload", () => {
    const tools = register({ service, resolveAccess: async () => access() }, "agent-1");
    expect([...tools.keys()]).toEqual(["get_publish_setup", "change_publish_setup"]);
  });

  it.each([
    ["no project access", async () => null],
    ["another agent's project binding", async () => ({ ...access(), agentId: "agent-9" })],
  ])("refuse %s", async (_name, resolveAccess) => {
    const tools = register({ service, resolveAccess }, "agent-1");
    for (const handler of tools.values())
      await expect(handler({ change: identity }, {})).resolves.toMatchObject({
        isError: true,
        structuredContent: { code: "PUBLISH_SETUP_DENIED" },
      });
    expect(cards).toEqual([]);
  });

  it("do not accept a project, folder or approval from the caller", async () => {
    const tools = register({ service, resolveAccess: async () => access() }, "agent-1");
    for (const extra of [{ cwd: base }, { workspaceId: "other" }, { approved: true }])
      await expect(
        tools.get("change_publish_setup")!({ change: identity, ...extra }, {}),
      ).resolves.toMatchObject({ structuredContent: { code: "PUBLISH_SETUP_INVALID" } });
    expect(cards).toEqual([]);
  });
});
