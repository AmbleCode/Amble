import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

/**
 * ADR-0108 coverage guard. Every Chords owner RPC needs an explicit decision: agent tools that
 * control it, or a reason it is owner-only. A new `bot.*.request` fails this test until someone
 * records that decision, so a Chords control cannot ship UI-only by accident.
 *
 * `gap` means the owner wants a tool and none exists yet (docs/plan/chords-agent-control-20261103.md).
 */
type Coverage =
  | { status: "covered"; tools: string[] }
  | { status: "partial"; tools: string[]; missing: string }
  | { status: "gap"; planned: string }
  | { status: "owner-only"; reason: string };

const COVERAGE: Record<string, Coverage> = {
  "bot.pages.request": {
    status: "covered",
    tools: ["create_space_page", "edit_space_page", "list_space_pages", "read_space_page"],
  },
  "bot.bots.request": {
    status: "partial",
    tools: [
      "assign_bot",
      "call_rules",
      "get_bots_project",
      "list_bot_assignments",
      "manage_bots_project",
      "manage_bots_project_members",
      "manage_bots_space",
      "remove_bot",
    ],
    missing: "bot name, instructions, model and policy ceilings; Space delete (owner-only)",
  },
  "bot.pets.request": {
    status: "partial",
    tools: ["add_pet", "set_bot_pet"],
    missing: "remove a pet from the library and read its sheet (owner-only)",
  },
  "bot.run-audit.request": { status: "gap", planned: "read-only run audit tool" },
  "bot.specialists.request": { status: "gap", planned: "publish and unpublish specialist" },
  "bot.account-specialists.request": { status: "gap", planned: "account specialist listing" },
  "bot.knowledge.request": {
    status: "covered",
    tools: ["read_bot_knowledge", "recall_bot_memories"],
  },
  "bot.workflows.request": {
    status: "partial",
    tools: ["create_schedule", "list_schedules", "update_schedule"],
    missing: "voice workflow settings",
  },
  "bot.connections.request": {
    status: "partial",
    tools: ["list_bot_connections", "list_bot_connection_tools", "run_bot_connection_action"],
    missing: "enable a tool, Ask first policy, bind and unbind (widening: needs approval)",
  },
  "bot.responsibilities.request": {
    status: "covered",
    tools: ["create_bot_responsibility", "list_bot_responsibilities"],
  },
  "bot.runtime.request": {
    status: "covered",
    tools: ["get_bots_runtime", "set_bots_runtime_paused"],
  },
  "bot.learning.request": {
    status: "covered",
    tools: ["propose_bot_learning", "read_bot_learning_evidence"],
  },
  "bot.computer.request": {
    status: "partial",
    tools: ["get_bot_computer", "set_bot_computer_grant"],
    missing: "granting an external device or desktop source stays owner-only",
  },
  "bot.live-browser.request": {
    status: "owner-only",
    reason: "Take-over and hand-back are owner-present by ADR-0103; bots use request_browser_help.",
  },
  "bot.tracking.request": {
    status: "owner-only",
    reason:
      "A Tracking is an Owner record for a Bot; creating, pausing, checking and removing one are Owner actions and agents have no path to the request (ADR-0179).",
  },
  "bot.room-transcript.request": {
    status: "owner-only",
    reason:
      "The room transcript merges a project's Bots' own conversations for the Owner; no Bot has a path to it, because a Bot reading another Bot's conversation would widen its access (ADR-0186).",
  },
  "bot.room.request": {
    status: "owner-only",
    reason:
      "The shared room is the Owner's view: only the Owner message reaches each Bot's own conversation, and a Bot has no tool to send as the Owner or read another Bot's conversation.",
  },
  "bot.handoff-recovery.request": {
    status: "owner-only",
    reason:
      "Retrying, pausing or giving a stuck handoff to another Bot is the Owner's own recovery action; retry/reassign go through the existing handoff limits, and no agent tool reaches this request.",
  },
  "bot.bot-desktop.request": {
    status: "owner-only",
    reason:
      "Starting, taking over or stopping a bot's cloud desktop is the owner's own decision; it is gated by Cloud entitlement, Web Access, capacity and revocation.",
  },
  "bot.owner-approvals.request": {
    status: "owner-only",
    reason: "Approving an agent-prepared change is the owner's own decision (ADR-0108).",
  },
  "bot.chords-memory.request": {
    status: "owner-only",
    reason:
      "Approving a bot's Memory proposal is the owner's own decision; bots only propose (add_memory, patch_memory, remove_memory).",
  },
  "bot.run-reflection.request": {
    status: "owner-only",
    reason:
      "Whether a bot gets a post-run reflection turn, and its limits, is the owner's decision; a bot must not be able to switch on its own extra turns (default off).",
  },
  "bot.corrections.request": {
    status: "owner-only",
    reason:
      "Turning on rules from corrections and approving, editing or removing one is the Owner's own decision; a Bot must not be able to add rules to itself (ADR-0474).",
  },
  "bot.skill-compare.request": {
    status: "owner-only",
    reason:
      "Comparing a proposed skill change is how the Owner decides on it; the agent that proposed it must not run or judge the comparison (ADR-0474).",
  },
  "bot.proactivity.request": {
    status: "covered",
    tools: ["proactivity_settings"],
  },
  "bot.research.request": {
    status: "covered",
    tools: ["read_bot_research", "record_bot_research"],
  },
  "bot.slack-tools.request": { status: "gap", planned: "Slack tool review" },
  "bot.cost-history.request": {
    status: "owner-only",
    reason:
      "A Bot's reported cost history is Owner-only spending information; no agent tool reaches the request.",
  },
  "bot.bot-checkpoints.request": {
    status: "owner-only",
    reason:
      "Snapshotting and restoring a Bot's working files is the Owner's own decision; no agent tool reaches the request, and the setting starts off (ADR-0319).",
  },
  "bot.bot-curator.request": {
    status: "owner-only",
    reason:
      "Deciding which skills are stale and requesting archival is the Owner's own decision; the curator submits reviewed proposals and no agent tool reaches the request (ADR-0319).",
  },
  "bot.bot-import.request": {
    status: "owner-only",
    reason:
      "Reviewing an imported Bot package is the Owner's own decision; preview creates nothing and no agent tool reaches the request (ADR-0319).",
  },
  "bot.bot-memory-source.request": {
    status: "owner-only",
    reason:
      "Choosing, changing or removing the connected-app operation a Bot's memory copy comes from is the Owner's own decision; a Bot only reads the bounded copy (read_app_memory, ADR-0349).",
  },
};

function ownerRpcs() {
  const source = readFileSync(
    new URL("../../../../server/authorization/operation-permissions.ts", import.meta.url),
    "utf8",
  );
  return [...new Set(source.match(/"bot\.[a-z-]+\.request"/g) ?? [])]
    .map((name) => name.slice(1, -1))
    .sort();
}

it("records a control decision for every Chords owner RPC", () => {
  expect(Object.keys(COVERAGE).sort()).toEqual(ownerRpcs());
});

it("only names tools that the installed tool index documents", () => {
  const index = JSON.parse(
    readFileSync(
      new URL("../../../../../../../skills/amble/references/tool-index.json", import.meta.url),
      "utf8",
    ),
  ) as { families: Array<{ tools: string[] }> };
  const documented = new Set(index.families.flatMap((family) => family.tools));
  const named = Object.values(COVERAGE).flatMap((entry) => ("tools" in entry ? entry.tools : []));
  expect(named.filter((tool) => !documented.has(tool))).toEqual([]);
});

function explanation(entry: Exclude<Coverage, { status: "covered" }>) {
  if (entry.status === "owner-only") return entry.reason;
  if (entry.status === "gap") return entry.planned;
  return entry.missing;
}

it("keeps owner-only and gap entries explained", () => {
  for (const [rpc, entry] of Object.entries(COVERAGE)) {
    if (entry.status === "covered") {
      expect(entry.tools.length, rpc).toBeGreaterThan(0);
      continue;
    }
    const text = explanation(entry);
    expect(text.length, rpc).toBeGreaterThan(3);
  }
});
