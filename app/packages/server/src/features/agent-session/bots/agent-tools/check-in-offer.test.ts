import { expect, test, vi } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { assertBotsResponsibilityToolDispatch } from "../responsibilities/tool-dispatch.js";
import {
  assertAgentMakesNoCheckIn,
  isCheckInScheduleName,
  offerCheckIn,
} from "./check-in-offer.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const descriptor = {
  version: 1,
  dotId: "dot-a",
  name: "A",
  instructions: "You are A",
  createdAt: 1,
};
const authorize = vi.fn(async () => true);
const port = {
  authorize,
  candidates: async () => ({
    agents: [
      { agentId: "owner", labels: {}, status: "idle", provider: "claude" },
      {
        agentId: "agent-a",
        labels: { [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify(descriptor) },
        status: "idle",
        provider: "codex",
      },
    ],
  }),
} as unknown as BotsAgentToolsPort;
function offerTool(callerAgentId: string) {
  const map = new Map<string, PaseoToolDefinition>();
  registerBotsAgentToolsInScope({ callerAgentId, agentSchemas: true }, port, (name, config, h) => {
    map.set(name, { name, ...config, handler: h });
  });
  return map.get("offer_check_in");
}

test("a Bot's offer is returned as an offer and creates nothing", async () => {
  const tool = offerTool("agent-a")!;
  const result = await tool.handler(
    {
      subject: "  Launch brief in Notion ",
      focus: "new comments",
      link: "https://notion.so/launch",
    },
    {},
  );
  expect(result.structuredContent).toMatchObject({
    type: "offered",
    subject: "Launch brief in Notion",
    focus: "new comments",
    link: "https://notion.so/launch",
  });
  // The tool has no scheduler: its port is only the Bot lookup.
  expect(Object.keys(port)).toEqual(["authorize", "candidates"]);
});

test("a caller that is not a Bot is refused", async () => {
  await expect(offerTool("owner")!.handler({ subject: "x" }, {})).rejects.toThrow(
    "SONG_AGENT_SETUP_DENIED",
  );
});

test("bad offers are refused with one code", () => {
  const bad: unknown[] = [
    { subject: "" },
    { subject: "x".repeat(121) },
    { subject: "ok", focus: "y".repeat(601) },
    { subject: "ok", extra: 1 },
    { subject: "token: abcdef123456" },
    { subject: "ok", focus: "Bearer abcdefgh12345678" },
    { subject: "ok", link: "javascript:alert(1)" },
    { subject: "ok", link: "https://user:pw@example.com/a" },
    { subject: "ok", link: "https://example.com/a?token=abc" },
    { subject: "ok", link: "not a url" },
    null,
  ];
  for (const input of bad) expect(() => offerCheckIn(input)).toThrow("SONG_CHECK_IN_OFFER_INVALID");
});

test("an agent cannot name a schedule as a check-in, however it is spelled", () => {
  for (const name of [
    "Check-in: x",
    "check-in (on request): x",
    " CHECK‑IN : x",
    "Check in: x",
    "Check-in：x",
  ])
    expect(isCheckInScheduleName(name)).toBe(true);
  for (const name of ["Checking in on x", "Morning brief", undefined, 4])
    expect(isCheckInScheduleName(name)).toBe(false);
  for (const tool of ["create_heartbeat", "create_schedule", "update_schedule"])
    expect(() => assertAgentMakesNoCheckIn("agent-a", tool, { name: "Check-in: Inbox" })).toThrow(
      "SONG_CHECK_IN_DENIED",
    );
  // Ordinary names, other tools, and the Owner (no agent caller) are untouched.
  expect(() =>
    assertAgentMakesNoCheckIn("agent-a", "create_heartbeat", { name: "Morning" }),
  ).not.toThrow();
  expect(() =>
    assertAgentMakesNoCheckIn("agent-a", "list_schedules", { name: "Check-in: x" }),
  ).not.toThrow();
  expect(() =>
    assertAgentMakesNoCheckIn(undefined, "create_heartbeat", { name: "Check-in: x" }),
  ).not.toThrow();
});

test("the host dispatch check refuses it before any handler runs", async () => {
  const service = { monitorContext: vi.fn(async () => null) };
  await expect(
    assertBotsResponsibilityToolDispatch(service, "agent-a", "create_heartbeat", {
      name: "Check-in: Inbox",
      prompt: "p",
      cron: "0 9 * * *",
    }),
  ).rejects.toThrow("SONG_CHECK_IN_DENIED");
  expect(service.monitorContext).not.toHaveBeenCalled();
  await expect(
    assertBotsResponsibilityToolDispatch(service, "agent-a", "create_heartbeat", { name: "Daily" }),
  ).resolves.toBeUndefined();
});
