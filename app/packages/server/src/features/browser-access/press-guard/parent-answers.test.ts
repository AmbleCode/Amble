import { describe, expect, test, vi } from "vitest";
import { PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentTimelineItem,
} from "../../../server/agent/agent-sdk-types.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { PressGuardBook } from "./book.js";
import { createParentAnswers, OWNER_ONLY_ANSWER } from "./parent-answers.js";
import { PressPrompts, type GuardChoice } from "./prompts.js";

const childOf = (parent: string) => ({ labels: { [PARENT_AGENT_ID_LABEL]: parent } });
const AGENTS: Record<string, { labels?: Record<string, string>; title?: string }> = {
  root: { title: "Orchestrator" },
  parent: { ...childOf("root"), title: "Lead" },
  child: childOf("parent"),
  sibling: childOf("parent"),
  stranger: {},
};

async function setup(
  overrides: {
    enabled?: boolean;
    lineageProtected?: boolean;
    shared?: boolean;
    ownerOnly?: boolean;
  } = {},
) {
  const requests: AgentPermissionRequest[] = [];
  const resolved: AgentPermissionResponse[] = [];
  const notes: AgentTimelineItem[] = [];
  const prompts = new PressPrompts({
    getAgent: () => ({ provider: "claude" }),
    publishSitePrompt: async (_agentId, request) => {
      requests.push(request);
    },
    resolveSitePrompt: async (_agentId, _requestId, resolution) => {
      resolved.push(resolution);
    },
  });
  const info = vi.fn();
  const answers = createParentAnswers({
    serverId: "srv",
    enabled: () => overrides.enabled ?? true,
    lineageProtected: () => overrides.lineageProtected ?? true,
    prompts,
    agent: (id) => AGENTS[id] ?? null,
    savedLabels: async () => undefined,
    isSharedChat: () => overrides.shared ?? false,
    record: async (_agentId, item) => {
      notes.push(item);
    },
    logger: { info, warn: vi.fn() },
  });
  const question = await prompts.ask("child", {
    probe: { site: "example.com", url: "https://example.com/", title: "Example" } as never,
    kind: "script",
    choices: ["once", "session", "always", "deny"] satisfies GuardChoice[],
    unread: false,
    ownerOnly: overrides.ownerOnly,
  });
  const requestId = requests[0]!.id;
  const answer = (
    callerAgentId: string | undefined,
    response: AgentPermissionResponse = { behavior: "allow" },
  ) => answers.answer({ callerAgentId, agentId: "child", requestId, response });
  return { answers, answer, question: question!, requestId, resolved, notes, info, prompts };
}

describe("parent answers for browser cards", () => {
  test("off refuses, and the card stays for the owner", async () => {
    const { answer, resolved, prompts, requestId } = await setup({ enabled: false });
    await expect(answer("parent")).rejects.toThrow(OWNER_ONLY_ANSWER);
    await expect(answer("parent", { behavior: "deny" })).rejects.toThrow(OWNER_ONLY_ANSWER);
    expect(resolved).toEqual([]);
    expect(prompts.isOpen("child", requestId)).toBe(true);
  });

  test.each([
    ["itself", "child"],
    ["a sibling", "sibling"],
    ["an unrelated agent", "stranger"],
    ["a caller that is no agent", undefined],
  ])("refuses %s", async (_name, caller) => {
    const { answer, resolved } = await setup();
    await expect(answer(caller)).rejects.toThrow(OWNER_ONLY_ANSWER);
    expect(resolved).toEqual([]);
  });

  test("refuses when agents may rewrite who started whom", async () => {
    const { answer } = await setup({ lineageProtected: false });
    await expect(answer("parent")).rejects.toThrow(OWNER_ONLY_ANSWER);
  });

  test.each([
    ["parent", { behavior: "allow" }, "once"],
    ["root", { behavior: "allow", selectedActionId: "session" }, "session"],
    ["parent", { behavior: "deny" }, "deny"],
  ] as const)(
    "lets %s answer, records who did and clears the card",
    async (caller, response, choice) => {
      const { answer, question, resolved, notes, info, prompts, requestId } = await setup();
      await answer(caller, response);
      await expect(question.answer).resolves.toBe(choice);
      expect(resolved).toEqual([
        { behavior: choice === "deny" ? "deny" : "allow", selectedActionId: choice },
      ]);
      expect(prompts.isOpen("child", requestId)).toBe(false);
      expect(notes).toEqual([
        expect.objectContaining({
          type: "notification",
          message: expect.stringContaining(
            `(${caller}): Let this agent run a script on example.com?`,
          ),
        }),
      ]);
      expect(info).toHaveBeenCalledWith(
        expect.objectContaining({ answeredBy: caller, choice }),
        expect.any(String),
      );
    },
  );

  test("never allows Always on a site", async () => {
    const { answer, resolved } = await setup();
    await expect(
      answer("parent", { behavior: "allow", selectedActionId: "always" }),
    ).rejects.toThrow("Only the owner can choose Always allow");
    expect(resolved).toEqual([]);
  });

  test("a payment card kept with Amble permissions off is the owner's alone to allow", async () => {
    const { answers, answer, question, requestId } = await setup({ ownerOnly: true });
    await expect(answers.access("parent", "child", requestId)).resolves.toBe("owner-only");
    await expect(answer("parent")).rejects.toThrow(OWNER_ONLY_ANSWER);
    await answer("parent", { behavior: "deny" });
    await expect(question.answer).resolves.toBe("deny");
  });

  test("in a shared chat a parent can deny but not allow", async () => {
    const { answer, question } = await setup({ shared: true });
    await expect(answer("parent")).rejects.toThrow(OWNER_ONLY_ANSWER);
    await answer("parent", { behavior: "deny" });
    await expect(question.answer).resolves.toBe("deny");
  });

  test("a card that is not a browser press stays owner-only", async () => {
    const { answers } = await setup();
    await expect(
      answers.answer({
        callerAgentId: "parent",
        agentId: "child",
        requestId: "site-login-1",
        response: { behavior: "allow" },
      }),
    ).rejects.toThrow(OWNER_ONLY_ANSWER);
    await expect(answers.access("parent", "child", "site-login-1")).resolves.toBe("owner-only");
  });

  test("the setting is off until the owner turns it on, and is kept", async () => {
    const directory = await createTempDir("parent-answers-");
    try {
      const book = new PressGuardBook(directory);
      await book.load();
      expect(book.parentAnswers).toBe(false);
      await book.setParentAnswers(true);
      const again = new PressGuardBook(directory);
      await again.load();
      expect(again.get().parentAnswers).toBe(true);
    } finally {
      await removeTempDir(directory);
    }
  });
});
