// Modified by Amble: framing tests moved here with the shared task-mode owner.
import { describe, expect, it } from "vitest";
import previousConcurrentPrompt from "../test-fixtures/multitask-concurrent-prompt.json";
import previousSoloPrompt from "../test-fixtures/multitask-solo-prompt.json";
import type { PromptTaskMode } from "@getpaseo/protocol/messages";
import { buildTaskModePrompt, parseTaskModePrompt } from "./task-mode.js";

const FRAMED_MODES = ["plan", "debug", "multitask", "ask", "manager"] satisfies PromptTaskMode[];

it.each(["multitask", "manager"] as const)(
  "emits Amble guidance and preserves pre-rename %s history",
  (mode) => {
    const current = buildTaskModePrompt({ mode, text: "Review this request" });
    expect(current).toContain("Amble");
    expect(current).toContain(`--- Amble task mode: ${mode}`);
    expect(current.replace(`--- Amble task mode: ${mode}`, "")).not.toContain("Lyre");
    const previous = current.replaceAll("Amble", "Lyre");
    expect(parseTaskModePrompt(current)).toEqual({ mode, text: "Review this request" });
    expect(parseTaskModePrompt(previous)).toEqual({ mode, text: "Review this request" });
    expect(buildTaskModePrompt({ mode, text: previous })).toBe(previous);
  },
);

it("keeps Manager framing singular across composer and SDK image submission boundaries", () => {
  const once = buildTaskModePrompt({ mode: "manager", text: "Create the ten-year report" });
  const twice = buildTaskModePrompt({ mode: "manager", text: once });
  expect(twice).toBe(once);
  expect(parseTaskModePrompt(twice)).toEqual({
    mode: "manager",
    text: "Create the ten-year report",
  });
});

it.each(FRAMED_MODES)("frames %s once however many boundaries frame it", (mode) => {
  const once = buildTaskModePrompt({ mode, text: "Do the thing" });
  const twice = buildTaskModePrompt({ mode, text: once });
  const thrice = buildTaskModePrompt({ mode, text: twice });
  expect(twice).toBe(once);
  expect(thrice).toBe(once);
  expect(once.split("(this request only)")).toHaveLength(2);
  expect(parseTaskModePrompt(thrice)).toEqual({ mode, text: "Do the thing" });
});

describe("native command text", () => {
  it("retains native goal Multitask intent across continuations without changing the objective", () => {
    const text = buildTaskModePrompt({ mode: "multitask", text: "Continue the active goal" });
    expect(text).toContain("retain that intent across native goal continuation turns");
    expect(text).toContain("existing team journal and queued task assignments");
    expect(text).toContain("Always attempt to split remaining work into useful worker assignments");
    expect(text).not.toContain("when useful independent work calls for them");
    expect(text).toContain("completion criteria, results and remaining work");
    expect(text).toContain("complete, paused, blocked or limited");
    expect(text).toContain("native goal objective and token budget exactly");
    expect(buildTaskModePrompt({ mode: "multitask", text: "/goal ship the app" })).toBe(
      "/goal ship the app",
    );
  });
  it.each(["agent", ...FRAMED_MODES] satisfies PromptTaskMode[])(
    "preserves slash invocations verbatim in %s, including helper choices",
    (mode) => {
      for (const text of [
        "/goal ship the app",
        "/goal pause",
        "  /goal clear  ",
        "/goal resume\n",
        "/goal " + "x".repeat(3990),
        "/compact",
        "/my-provider-command keep these args",
      ]) {
        expect(
          buildTaskModePrompt({
            mode,
            text,
            orchestration: { subAgentModels: ["codex/gpt-6.1-sol"] },
          }),
        ).toBe(text);
      }
    },
  );

  it("continues framing ordinary text containing slash commands and filesystem paths", () => {
    for (const text of [
      "Explain /goal pause",
      "/tmp/project/file.ts",
      "Quoted: /goal clear",
      "// comment",
    ]) {
      expect(buildTaskModePrompt({ mode: "multitask", text })).not.toBe(text);
    }
  });
});

// Snapshot of the framing used before automatic delegation, independent of the builder.
const previousMultitaskSuffix = [
  "",
  "--- Amble task mode: multitask (this request only) ---",
  "These instructions apply only to this request. Later requests use their own selected task mode.",
  "This task mode provides guidance; existing provider permissions and approval requirements still apply.",
  "Decide first whether the work actually splits. If one worker can finish it, do that and say you stayed with one worker.",
  "Otherwise start a small, bounded set of workers using the agent tools you actually have: create_agent for Amble-managed workers, or your provider's own subagent tool. Never describe a worker you did not start.",
  "Give each worker a clear scope and its own file ownership, and use a separate worktree when two workers would edit the same files. Keep dependent diagnosis, fixes, and validation with one owner.",
  "Call get_orchestration to read the helper models this host's owner saved. When it returns a subAgents list, start workers with those exact provider/model pairs instead of choosing your own.",
  "State how many workers you started in your first reply, then collect their real results, integrate the work, and verify the combined result. Preserve existing changes and respect the configured tools, approvals, and access.",
  "If the tools you need are unavailable or the task is better handled sequentially, say that plainly and continue with the workflow you do have.",
].join("\n");

// Snapshot of the initial automatic-delegation framing before the owner set the ten-agent limit.
const previousAutomaticMultitaskSuffix = [
  "",
  "--- Amble task mode: multitask (this request only) ---",
  "These instructions apply only to this request. Later requests use their own selected task mode.",
  "This task mode provides guidance; existing provider permissions and approval requirements still apply.",
  "You are the coordinating agent: automatically split the current problem into concrete subtasks and delegate them to separate subagents. Use the request above and relevant conversation context; if the user is asking to multitask an earlier problem, use that unresolved request from the conversation.",
  "Work out the split yourself. Do not ask the user to write subtasks or confirm routine delegation. Aim for 2-4 workers with distinct useful responsibilities, within the available concurrency limit; do not invent unrelated work to fill slots.",
  "Start a small, bounded set of workers using the agent tools you actually have: create_agent for Amble-managed workers, or your provider's own subagent tool. Never describe a worker you did not start.",
  "Call get_orchestration when available to read the helper models this host's owner saved. When it returns a subAgents list, start workers with those exact provider/model pairs instead of choosing your own. For Amble-managed workers with no saved helper models, use list_providers and list_models to choose available models rather than guessing.",
  "Give each worker the relevant request and conversation context, a clear scope, an expected result, and its own file ownership. Use a separate worktree when two workers would edit the same files. Keep dependent diagnosis, fixes, and validation with one owner.",
  "Start all independent workers before waiting for any of them to finish, so their work runs concurrently. Use asynchronous/background creation where supported, and keep Amble-managed completion notifications enabled. Start dependent subtasks after their prerequisites finish.",
  "State how many workers you started once the tool calls confirm creation. Wait for their actual results, handle failures or permission requests through the existing workflow, integrate the work, and verify the combined result before the final answer. Preserve existing changes and respect the configured tools, approvals, and access.",
  "If the tools you need are unavailable or there is no meaningful independent split, explain the specific limitation and continue with one agent. Do not silently treat Multitask as ordinary single-agent work or claim that delegation happened when it did not.",
].join("\n");

// Frozen ten-worker framing, including the later safe-follow-up guidance.
const previousTenWorkerMultitaskSuffix = previousAutomaticMultitaskSuffix
  .replace(
    "Aim for 2-4 workers with distinct useful responsibilities, within the available concurrency limit; do not invent unrelated work to fill slots.",
    "Choose the number of subagents based on the problem's complexity and independent work. The hard limit is 10 subagents total for this request, including any nested delegation; the coordinating agent is not counted. Respect lower tool concurrency limits and launch the chosen workers in waves if necessary. Do not invent unrelated work to fill slots.",
  )
  .replace("Start a small, bounded set of workers", "Start the chosen workers")
  .replace(
    "Start all independent workers before waiting for any of them to finish, so their work runs concurrently.",
    "Start all independent workers before waiting for any of them to finish when the tool's concurrency limit allows it; otherwise run them in waves.",
  );
const previousIntakeMultitaskSuffix = [
  previousTenWorkerMultitaskSuffix,
  "Treat additional requests as additional work: retain unfinished assignments, their owners, and pending questions. A correction or cancellation applies only to the task or worker the user identifies; if the target is ambiguous, ask before stopping unrelated work.",
  "For a follow-up on an existing assignment, reuse its worker through an available follow-up tool instead of creating a replacement. For a running Amble-managed worker, use send_agent_prompt with activeTurnBehavior steer only when the tool advertises that option; otherwise retain the follow-up until it is idle. Send the changed requirement and the smallest relevant context: task identity, approved project scope and constraints, decisions, affected files, unresolved questions, and expected result. Preserve the worker's existing conversation; do not copy the full transcript or repeat completed discovery without a changed input.",
  "Check the worker's actual state and tools before sending a follow-up. Do not interrupt or repurpose a busy worker for unrelated work. If safe concurrent intake or worker reuse is unavailable, retain the request for the current assignment to finish and explain that it is waiting; prompt guidance alone does not guarantee provider concurrency.",
  "When create_agent advertises dispatch ownership, declare exclusive resource claims in its labels using lyre.dispatch.ownership: a JSON array of {kind,value}, where kind is file, worktree, process or port. Use separate existing workspaces for overlapping write work. These claims coordinate dispatch and grant no access; retain host project permissions and collect each worker's changed files and verification evidence before integration.",
].join("\n");

// Frozen framing that required at least two subagents for every Multitask request.
const previousRequiredMultitaskSuffix = previousIntakeMultitaskSuffix
  .replace(
    "Work out the split yourself. Do not ask the user to write subtasks or confirm routine delegation.",
    "Always assume Multitask will use more than one subagent. Work out the split yourself. Do not ask the user to write subtasks or confirm routine delegation. Start with at least 2 subagents.",
  )
  .replace(
    "Do not invent unrelated work to fill slots.",
    "For small or sequential tasks, assign useful investigation, implementation, or independent review within the original scope and schedule dependencies. Do not invent unrelated work to fill slots.",
  )
  .replace(
    "If the tools you need are unavailable or there is no meaningful independent split, explain the specific limitation and continue with one agent. Do not silently treat Multitask as ordinary single-agent work or claim that delegation happened when it did not.",
    "If the tools you need are unavailable or host/provider limits prevent delegation, explain the specific limitation and continue with the tools and access actually available. Task size or sequential work alone does not justify skipping delegation. Do not silently treat Multitask as ordinary single-agent work or claim that delegation happened when it did not.",
  );

// Frozen October 7 policy: history must remain readable after removing its cap.
const previousTaskDecisionMultitaskSuffix = previousIntakeMultitaskSuffix
  .replace(
    "You are the coordinating agent: automatically split the current problem into concrete subtasks and delegate them to separate subagents. Use the request above and relevant conversation context; if the user is asking to multitask an earlier problem, use that unresolved request from the conversation.",
    "You are the coordinating agent. Use the request above and relevant conversation context; if the user is asking to multitask an earlier problem, use that unresolved request from the conversation. Use conversation history to distinguish the first Multitask request from later requests. On the first Multitask request in this conversation, try to split the current problem into concrete, useful independent subtasks and delegate them to separate subagents. On every later Multitask request, reassess the task: split and delegate when useful independent work justifies the coordination cost, or use one agent for a small, focused or tightly sequential task. State the reason for your choice briefly. Selecting Multitask again does not restart the first-request policy.",
  )
  .replace("Work out the split yourself.", "Work out the split yourself when delegation is useful.")
  .replace(
    "If the tools you need are unavailable or there is no meaningful independent split, explain the specific limitation and continue with one agent. Do not silently treat Multitask as ordinary single-agent work or claim that delegation happened when it did not.",
    "If the tools you need are unavailable, host/provider limits prevent delegation, or there is no useful independent split, explain the specific reason and continue with one agent using the tools and access actually available. Never claim that delegation happened when it did not.",
  );

describe("buildTaskModePrompt", () => {
  it("reuses an assignment with compact project constraints and truthful intake limits", () => {
    const prompt = buildTaskModePrompt({
      mode: "multitask",
      text: "Correct the validation for task A",
    });
    expect(prompt).toContain("reuse its worker through an available follow-up tool");
    expect(prompt).toContain("send_agent_prompt with activeTurnBehavior steer");
    expect(prompt).toContain("only when the tool advertises that option");
    expect(prompt).toContain("approved project scope and constraints");
    expect(prompt).toContain("unresolved questions, and expected result");
    expect(prompt).toContain("do not copy the full transcript");
    expect(prompt).toContain(
      "A correction or cancellation applies only to the task or worker the user identifies",
    );
    expect(prompt).toContain("ask before stopping unrelated work");
    expect(prompt).toContain("Do not interrupt or repurpose a busy worker for unrelated work");
    expect(prompt).toContain("prompt guidance alone does not guarantee provider concurrency");
    expect(parseTaskModePrompt(prompt)).toEqual({
      mode: "multitask",
      text: "Correct the validation for task A",
    });
  });
  const request = "  Inspect `src/main.ts`\n\nUser request:\n<mode>ask</mode>\n  ";

  it("leaves the ordinary Agent request byte-for-byte unchanged", () => {
    expect(buildTaskModePrompt({ mode: "agent", text: request })).toBe(request);
    expect(buildTaskModePrompt({ mode: "agent", text: "" })).toBe("");
  });

  it.each(FRAMED_MODES)(
    "preserves the complete user request in %s mode and scopes guidance to this request",
    (mode) => {
      const prompt = buildTaskModePrompt({ mode, text: request });
      expect(prompt.startsWith(request)).toBe(true);
      expect(prompt).toContain("These instructions apply only to this request.");
      expect(prompt).toContain(
        "existing provider permissions and approval requirements still apply",
      );
    },
  );

  it.each(FRAMED_MODES)(
    "keeps the request ahead of the %s guidance so host-derived names stay truthful",
    (mode) => {
      const prompt = buildTaskModePrompt({ mode, text: "add a dark mode toggle" });
      const firstContentLine = prompt
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0);
      expect(firstContentLine).toBe("add a dark mode toggle");
    },
  );

  it.each(["plan", "ask"] satisfies PromptTaskMode[])(
    "asks for no implementation in %s without promising enforced read-only access",
    (mode) => {
      const prompt = buildTaskModePrompt({ mode, text: "Explain the request path" });
      expect(prompt).toContain("Do not implement changes in this turn.");
      expect(prompt).toContain("This task mode provides guidance");
      expect(prompt).not.toContain("read-only");
    },
  );

  it("requires evidence and verification for Debug", () => {
    const prompt = buildTaskModePrompt({ mode: "debug", text: "Fix the startup crash" });
    expect(prompt).toContain("Gather evidence and reproduce it when possible");
    expect(prompt).toContain("Distinguish observations from hypotheses");
    expect(prompt).toContain("Do not claim the issue is fixed without verification.");
  });

  it("names the real delegation tools and requires an honest worker count", () => {
    const prompt = buildTaskModePrompt({ mode: "multitask", text: "Inspect the UI and server" });
    expect(prompt).toContain("Use create_agents");
    expect(prompt).toContain("entire Amble-managed team in one call");
    expect(prompt).toContain("Never describe a worker you did not start");
    expect(prompt).toContain("its own file ownership");
    expect(prompt).toContain("State how many workers you started");
    expect(prompt).toContain("If tools, permissions or provider capacity prevent");
  });

  it("honors explicit delegation using unresolved conversation context", () => {
    const prompt = buildTaskModePrompt({
      mode: "multitask",
      text: "Multitask the problem I asked about",
    });
    expect(prompt).toContain("An explicit split or worker count takes precedence");
    expect(prompt).toContain("Honor the requested count");
    expect(prompt).toContain("use that unresolved request from the conversation");
    expect(prompt).toContain("Do not ask the user to write subtasks");
    expect(prompt).not.toContain("If one worker can finish it, do that");
  });

  it("requires a complete concurrent team without a default count cap", () => {
    const prompt = buildTaskModePrompt({ mode: "multitask", text: "Split this complex migration" });
    expect(prompt).not.toContain("Always assume Multitask will use more than one subagent");
    expect(prompt).toContain("Start with at least 2 subagents when no count is specified");
    expect(prompt).toContain("no default worker-count or concurrency cap");
    expect(prompt).not.toContain("The hard limit is 10");
    expect(prompt).toContain("without reducing the total requested count");
    expect(prompt).toContain("The coordinator is separate from the requested workers");
    expect(prompt).toContain("Respect explicitly configured owner limits");
    expect(prompt).toContain("Use create_agents");
    expect(prompt).toContain("launch exactly that many workers together");
    expect(prompt).not.toContain("otherwise run them in waves");
    expect(prompt).toContain("Never invent unrelated work or recursively multiply");
    expect(prompt).not.toContain("2-4");
    expect(prompt).not.toContain("a small, bounded set");
  });

  it.each([
    "Fix this one validation error",
    "Now update its test",
    "Multitask the earlier problem",
  ])("requires a useful split and subagents on every request: %s", (text) => {
    const prompt = buildTaskModePrompt({
      mode: "multitask",
      text,
    });
    expect(prompt).toContain("on the first request and on later requests");
    expect(prompt).toContain("Multitask always requires subagents");
    expect(prompt).toContain("Always attempt to split the current problem");
    expect(prompt).toContain("Work out the split yourself on every Multitask request");
    expect(prompt).toContain("For small or sequential tasks, assign useful investigation");
    expect(prompt).toContain(
      "Task size or sequential work alone does not justify skipping delegation",
    );
    expect(prompt).not.toContain("work solo with the same behavior as Agent mode");
    expect(prompt).not.toContain("no minimum worker count");
    expect(prompt).not.toContain("The host rejects completion");
    expect(prompt).toContain("Start dependent subtasks after their prerequisites finish");
    expect(parseTaskModePrompt(prompt)).toEqual({ mode: "multitask", text });
  });

  it("reports actual blockers and started/waiting counts without claiming unstarted workers", () => {
    const prompt = buildTaskModePrompt({
      mode: "multitask",
      text: "Fix this one validation error",
    });
    expect(prompt).toContain("If tools, permissions or provider capacity prevent");
    expect(prompt).toContain("requested, started and waiting worker counts");
    expect(prompt).toContain("Never claim a worker started without a successful creation result");
  });

  it("launches independent subtasks before waiting and collects the real results", () => {
    const prompt = buildTaskModePrompt({
      mode: "multitask",
      text: "Fix the UI and investigate the server errors",
    });
    expect(prompt).toContain(
      "Start all independent workers before waiting for any of them to finish",
    );
    expect(prompt).toContain("relevant request and conversation context");
    expect(prompt).toContain("Wait for their actual results");
    expect(prompt).toContain("verify the combined result before the final answer");
  });

  it("tells Multitask to read the host's saved helper models", () => {
    const prompt = buildTaskModePrompt({ mode: "multitask", text: "Split the migration" });
    expect(prompt).toContain("Call get_orchestration");
    expect(prompt).toContain("subAgents list");
  });

  it.each(["plan", "debug", "ask"] satisfies PromptTaskMode[])(
    "does not ask %s mode about orchestration",
    (mode) => {
      expect(
        buildTaskModePrompt({ mode, text: "request", orchestration: { subAgentModels: ["a/b"] } }),
      ).not.toContain("get_orchestration");
      expect(
        buildTaskModePrompt({ mode, text: "request", orchestration: { subAgentModels: ["a/b"] } }),
      ).not.toContain("Helper models for this run");
    },
  );

  it("carries a per-run helper-model choice as explicit provider/model refs", () => {
    const prompt = buildTaskModePrompt({
      mode: "multitask",
      text: "Split the migration",
      orchestration: { subAgentModels: ["codex/gpt-5.4", "claude/opus"] },
    });
    expect(prompt).toContain("Helper models for this run: `codex/gpt-5.4`, `claude/opus`.");
    expect(prompt).toContain("this request only");
  });

  it("adds no helper line when the run has no per-run choice", () => {
    const withEmpty = buildTaskModePrompt({
      mode: "multitask",
      text: "Split the migration",
      orchestration: { subAgentModels: [] },
    });
    expect(withEmpty).toBe(buildTaskModePrompt({ mode: "multitask", text: "Split the migration" }));
  });

  it("does not carry the previous prompt mode into a later Agent request", () => {
    buildTaskModePrompt({ mode: "plan", text: "Plan the change" });
    expect(buildTaskModePrompt({ mode: "agent", text: "Implement the plan" })).toBe(
      "Implement the plan",
    );
  });
});

describe("parseTaskModePrompt", () => {
  it("preserves saved solo-policy requests with goals and helper choices", () => {
    const hint =
      "\nHelper models for this run: `codex/gpt-5.4`. Use these exact provider/model values; they replace this host's saved orchestration.subAgents for this request only.";
    const suffix = previousSoloPrompt.slice("Saved solo request".length);
    for (const text of ["", "  Saved solo request\nKeep whitespace  "]) {
      for (const ending of ["", hint]) {
        expect(parseTaskModePrompt(text + suffix + ending)).toEqual({ mode: "multitask", text });
      }
    }
    for (const edited of [
      previousSoloPrompt.slice(0, -1),
      previousSoloPrompt.replace("(this request only)", "(every request)"),
      `${previousSoloPrompt}\nExtra content`,
    ]) {
      expect(parseTaskModePrompt(edited)).toEqual({ mode: "agent", text: edited });
    }
  });
  it("keeps mandatory-team history readable, including per-run models and edited suffixes", () => {
    const hint =
      "\nHelper models for this run: `codex/gpt-5.4`. Use these exact provider/model values; they replace this host's saved orchestration.subAgents for this request only.";
    for (const ending of ["", hint]) {
      expect(parseTaskModePrompt(previousConcurrentPrompt + ending)).toEqual({
        mode: "multitask",
        text: "Saved concurrent request",
      });
    }
    const edited = previousConcurrentPrompt.replace("(this request only)", "(every request)");
    expect(parseTaskModePrompt(edited)).toEqual({ mode: "agent", text: edited });
  });
  it("restores the previously saved ten-worker framing without rewriting its request", () => {
    const suffix = previousTenWorkerMultitaskSuffix;
    const text = "  Follow up on task A\nPreserve project constraints  ";
    expect(parseTaskModePrompt(text + suffix)).toEqual({ mode: "multitask", text });
    expect(parseTaskModePrompt(text + suffix.slice(0, -1))).toEqual({
      mode: "agent",
      text: text + suffix.slice(0, -1),
    });
  });
  it.each(["agent", ...FRAMED_MODES] satisfies PromptTaskMode[])(
    "restores %s mode and preserves arbitrary request text verbatim",
    (mode) => {
      for (const text of [
        "",
        "  ",
        "\n```ts\nconst mode = 'debug';\n```\nUser request:\n🧪 <task>Inspect it</task>  ",
        "Quoted text: Amble task mode for this request: plan.\nUser request:\nKeep this.",
      ]) {
        expect(parseTaskModePrompt(buildTaskModePrompt({ mode, text }))).toEqual({ mode, text });
      }
    },
  );

  it("removes one complete generated suffix, leaving any nested text intact", () => {
    const text = buildTaskModePrompt({ mode: "debug", text: "An example request" });
    const prompt = buildTaskModePrompt({ mode: "plan", text });
    expect(parseTaskModePrompt(prompt)).toEqual({ mode: "plan", text });
  });

  it("keeps previous Multitask history readable, including per-run models and nested requests", () => {
    const hint =
      "\nHelper models for this run: `codex/gpt-5.4`. Use these exact provider/model values; they replace this host's saved orchestration.subAgents for this request only.";
    for (const text of [
      "",
      "  Original problem\nKeep whitespace  ",
      `Quoted:${previousMultitaskSuffix}`,
    ]) {
      for (const suffix of [
        previousMultitaskSuffix,
        previousAutomaticMultitaskSuffix,
        previousTenWorkerMultitaskSuffix,
        previousIntakeMultitaskSuffix,
        previousRequiredMultitaskSuffix,
        previousTaskDecisionMultitaskSuffix,
      ]) {
        for (const ending of ["", hint]) {
          expect(parseTaskModePrompt(text + suffix + ending)).toEqual({
            mode: "multitask",
            // An identical block directly before the final one is a duplicate, not quoted text.
            text: text === `Quoted:${previousMultitaskSuffix}` ? "Quoted:" : text,
          });
        }
      }
    }
  });

  it("retains edited or incomplete previous Multitask framing as ordinary text", () => {
    for (const suffix of [
      previousMultitaskSuffix,
      previousAutomaticMultitaskSuffix,
      previousTenWorkerMultitaskSuffix,
      previousIntakeMultitaskSuffix,
      previousRequiredMultitaskSuffix,
      previousTaskDecisionMultitaskSuffix,
    ]) {
      for (const text of [
        suffix.slice(0, -1),
        suffix.replace("(this request only)", "(every request)"),
        `${suffix}\nExtra content`,
      ]) {
        expect(parseTaskModePrompt(text)).toEqual({ mode: "agent", text });
      }
    }
  });

  it("retains partial, modified, and embedded lookalikes as ordinary Agent text", () => {
    const suffix = buildTaskModePrompt({ mode: "plan", text: "" });
    const lookalikes = [
      "Implement this.\n\n--- Amble task mode: plan (this request only) ---",
      suffix.slice(1),
      `${suffix.replace("Do not implement changes in this turn.", "Please implement changes.")}Task`,
      `Quoted prompt:${suffix}Task`,
      suffix.replaceAll("\n", "\r\n"),
    ];
    for (const text of lookalikes) {
      expect(parseTaskModePrompt(text)).toEqual({ mode: "agent", text });
    }
  });

  it("recovers the request from a complete trailing envelope after a nested round trip", () => {
    // A literal request ending in the exact envelope is indistinguishable from
    // framing without separate wire metadata; the envelope is the rarer input.
    const quoted = `Quoted prompt:${buildTaskModePrompt({ mode: "plan", text: "" })}`;
    expect(parseTaskModePrompt(quoted)).toEqual({ mode: "plan", text: "Quoted prompt:" });
  });

  it("recovers the request and mode from a run that carried per-run helper models", () => {
    for (const text of ["", "  ", "Split the migration", "Line one\nLine two  "]) {
      const prompt = buildTaskModePrompt({
        mode: "multitask",
        text,
        orchestration: { subAgentModels: ["codex/gpt-5.4"] },
      });
      expect(parseTaskModePrompt(prompt)).toEqual({ mode: "multitask", text });
    }
  });

  it("keeps an incomplete or altered helper line as ordinary Agent text", () => {
    const withHint = buildTaskModePrompt({
      mode: "multitask",
      text: "Split the migration",
      orchestration: { subAgentModels: ["codex/gpt-5.4"] },
    });
    const lookalikes = [
      withHint.slice(0, withHint.indexOf("Helper models for this run")),
      withHint.replace("for this request only", "for every later request"),
      `${withHint}Extra`,
    ];
    for (const text of lookalikes) {
      expect(parseTaskModePrompt(text)).toEqual({ mode: "agent", text });
    }
  });
});

describe("repeated or reshaped framing", () => {
  const userText = "Diagnose a separate issue in an agent\n\nSecond paragraph.";

  it.each(["plan", "debug", "multitask", "ask"] satisfies PromptTaskMode[])(
    "removes every back-to-back %s block and keeps the user's text",
    (mode) => {
      const once = buildTaskModePrompt({ mode, text: userText });
      const twice = buildTaskModePrompt({ mode, text: once });
      const thrice = buildTaskModePrompt({ mode, text: twice });
      for (const sent of [once, twice, thrice]) {
        expect(parseTaskModePrompt(sent)).toEqual({ mode, text: userText });
      }
    },
  );

  it("removes duplicated Multitask framing that carries a helper-model hint", () => {
    const orchestration = { subAgentModels: ["claude/sonnet"] };
    const once = buildTaskModePrompt({ mode: "multitask", text: userText, orchestration });
    const twice = buildTaskModePrompt({ mode: "multitask", text: once, orchestration });
    expect(parseTaskModePrompt(twice)).toEqual({ mode: "multitask", text: userText });
  });

  it("keeps a different mode's block as the message text", () => {
    const inner = buildTaskModePrompt({ mode: "plan", text: userText });
    const stacked = buildTaskModePrompt({ mode: "multitask", text: inner });
    expect(parseTaskModePrompt(stacked)).toEqual({ mode: "multitask", text: inner });
  });

  it("does not hide text that only resembles the generated block", () => {
    const lookalike = `${userText}\n--- Amble task mode: multitask (this request only) ---\nMy own notes.`;
    expect(parseTaskModePrompt(lookalike)).toEqual({ mode: "agent", text: lookalike });
    const edited = buildTaskModePrompt({ mode: "multitask", text: userText }).replace(
      "coordinating agent",
      "coordinator",
    );
    expect(parseTaskModePrompt(edited).mode).toBe("agent");
  });

  it("leaves a block that is not at the end visible", () => {
    const sent = buildTaskModePrompt({ mode: "multitask", text: userText });
    const trailing = `${sent}\nAnother line`;
    expect(parseTaskModePrompt(trailing).mode).toBe("agent");
  });
});
