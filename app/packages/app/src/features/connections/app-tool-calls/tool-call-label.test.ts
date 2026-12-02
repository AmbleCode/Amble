import { describe, expect, it } from "vitest";
import { buildToolCallPresentation } from "@/tool-calls/presentation";
import { componentForToolCallIcon, resolveToolCallIcon } from "@/utils/tool-call-icon";
import { resolveToolCallIconName } from "@/utils/tool-call-icon-name";
import {
  connectorAppName,
  connectorToolCallIcon,
  connectorToolCallLabel,
  parseConnectorToolName,
} from "./index";

describe("parseConnectorToolName reads every form providers emit", () => {
  it.each([
    ["Claude Code", "mcp__amble-connector-gmail__send_email", "gmail", "send_email"],
    [
      "a client that rewrites - as _",
      "mcp__amble_connector_google_drive__list_files",
      "google-drive",
      "list_files",
    ],
    ["Codex and Pi", "amble-connector-gmail.send_email", "gmail", "send_email"],
    ["Codex with a dotted tool", "amble-connector-github.pulls.list", "github", "pulls.list"],
    ["OpenCode flat ids", "amble-connector-google-drive_list_files", "google-drive", "list_files"],
    ["a slash namespace", "amble-connector-linear/create_issue", "linear", "create_issue"],
    ["a colon namespace", "amble-connector-linear:create_issue", "linear", "create_issue"],
    ["surrounding space", "  amble-connector-gmail.send_email ", "gmail", "send_email"],
  ])("%s", (_, name, connectorId, tool) => {
    expect(parseConnectorToolName(name)).toEqual({ connectorId, tool });
  });

  it.each([
    "mcp__amble__create_agent",
    "amble_create_agent",
    "amble.create_agent",
    "mcp__github__create_issue",
    "gmail.send_email",
    "read_file",
    "amble-connector-gmail",
    "mcp__amble-connector-gmail__",
    "amble-connector-.send",
    "mcp__amble-connector-Bad--id__send",
  ])("leaves %s alone", (name) => {
    expect(parseConnectorToolName(name)).toBeNull();
  });
});

describe("connectorAppName needs no catalogue", () => {
  it.each([
    ["gmail", "Gmail"],
    ["google-drive", "Google Drive"],
    ["github", "GitHub"],
    ["microsoft-onedrive", "Microsoft OneDrive"],
  ])("%s reads as %s", (id, name) => {
    expect(connectorAppName(id)).toBe(name);
  });
});

describe("chat rows for a connected app's tool call", () => {
  const unknown = { type: "unknown" as const, input: { to: "a@example.test" }, output: null };

  it("reads as the app and the tool", () => {
    expect(
      connectorToolCallLabel({
        toolName: "mcp__amble-connector-gmail__send_email",
        detail: unknown,
      }),
    ).toEqual({ connectorId: "gmail", displayName: "Gmail · Send email" });
  });

  it("is the row's title in the timeline presentation", () => {
    const presentation = buildToolCallPresentation({
      toolName: "amble-connector-github.create_issue",
      status: "running",
      error: null,
      detail: unknown,
      resolveIcon: resolveToolCallIcon,
    });
    expect(presentation.displayName).toBe("GitHub · Create issue");
    expect(presentation.icon).toBe(connectorToolCallIcon("amble-connector-github.create_issue"));
  });

  it("keeps a provider's canonical label and every other tool's presentation", () => {
    expect(
      connectorToolCallLabel({
        toolName: "amble-connector-gmail.fetch",
        detail: { type: "fetch", url: "https://example.test" },
      }),
    ).toBeNull();
    const other = buildToolCallPresentation({
      toolName: "mcp__github__create_issue",
      status: "completed",
      error: null,
      detail: unknown,
      resolveIcon: resolveToolCallIcon,
    });
    expect(other.displayName).toBe("mcp__github__create_issue");
    expect(other.icon).toBe(
      componentForToolCallIcon(resolveToolCallIconName("mcp__github__create_issue", unknown)),
    );
  });

  it("gives each app one stable icon", () => {
    const first = connectorToolCallIcon("mcp__amble-connector-gmail__send_email");
    expect(first).not.toBeNull();
    expect(connectorToolCallIcon("amble-connector-gmail.list_labels")).toBe(first);
    expect(connectorToolCallIcon("amble-connector-slack.post")).not.toBe(first);
    expect(connectorToolCallIcon("read_file")).toBeNull();
  });
});
