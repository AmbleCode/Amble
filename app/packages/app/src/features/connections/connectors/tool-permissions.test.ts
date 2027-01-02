import { describe, expect, it } from "vitest";
import type { ConnectorRow } from "@getpaseo/protocol/connectors";
import {
  classifyConnectorTool,
  connectorServerNames,
  deniedToolsForConnector,
  groupToolsByPermission,
  toolRuleKeys,
} from "./tool-permissions";

describe("tool-permissions classification and deny mapping", () => {
  it("classifies read, write, and destructive tools conservatively", () => {
    expect(classifyConnectorTool({ name: "list_messages" })).toBe("read");
    expect(classifyConnectorTool({ name: "search_threads" })).toBe("read");
    expect(classifyConnectorTool({ name: "send_email" })).toBe("write");
    expect(classifyConnectorTool({ name: "delete_message" })).toBe("destructive");
    expect(classifyConnectorTool({ name: "trash_thread" })).toBe("destructive");
    // Unknown tool defaults to write, never read.
    expect(classifyConnectorTool({ name: "mystery_action" })).toBe("write");
    // Annotations are respected, with destructive winning over read.
    expect(classifyConnectorTool({ name: "custom_op", readOnlyHint: true })).toBe("read");
    expect(
      classifyConnectorTool({ name: "custom_op", readOnlyHint: true, destructiveHint: true }),
    ).toBe("destructive");
    // A write verb overrides a misleading readOnlyHint.
    expect(classifyConnectorTool({ name: "send_message", readOnlyHint: true })).toBe("write");
  });

  it("covers default and extra-account server names in rule keys", () => {
    const row = {
      definition: { id: "github" },
      account: {
        connectorId: "github",
        state: "connected",
        verified: true,
        keySaved: true,
        managedServer: true,
        accounts: [
          {
            accountId: "default",
            isDefault: true,
            state: "connected",
            verified: true,
            keySaved: true,
            managedServer: true,
            serverName: "amble-connector-github",
          },
          {
            accountId: "acc-1234abcd",
            isDefault: false,
            state: "connected",
            verified: true,
            keySaved: true,
            managedServer: true,
            serverName: "amble-connector-github--acc-1234abcd",
          },
        ],
      },
    } as ConnectorRow;

    const names = connectorServerNames(row);
    expect(names).toEqual(["amble-connector-github", "amble-connector-github--acc-1234abcd"]);
    expect(toolRuleKeys(names, "delete_repo")).toEqual([
      "mcp__amble-connector-github__delete_repo",
      "mcp__amble-connector-github--acc-1234abcd__delete_repo",
    ]);

    const tools = [{ name: "list_repos" }, { name: "create_issue" }, { name: "delete_repo" }];
    // Only denied across ALL account servers counts as fully denied.
    const partialDeny = deniedToolsForConnector(
      [{ rule: "mcp__amble-connector-github__delete_repo", verb: "deny" }],
      names,
      tools,
    );
    expect(partialDeny.has("delete_repo")).toBe(false);

    const fullDeny = deniedToolsForConnector(
      [
        { rule: "mcp__amble-connector-github__delete_repo", verb: "deny" },
        { rule: "mcp__amble-connector-github--acc-1234abcd__delete_repo", verb: "deny" },
      ],
      names,
      tools,
    );
    expect(fullDeny.has("delete_repo")).toBe(true);

    const groups = groupToolsByPermission(tools, fullDeny);
    expect(groups.find((g) => g.category === "read")?.anyEnabled).toBe(true);
    expect(groups.find((g) => g.category === "write")?.anyEnabled).toBe(true);
    expect(groups.find((g) => g.category === "destructive")?.anyEnabled).toBe(false);
  });

  it("reports mixed state when some tools in a group are denied", () => {
    const tools = [{ name: "list_repos" }, { name: "get_repo" }];
    const denied = new Set(["get_repo"]);
    const read = groupToolsByPermission(tools, denied).find((g) => g.category === "read")!;
    expect(read.totalCount).toBe(2);
    expect(read.enabledCount).toBe(1);
    expect(read.anyEnabled).toBe(true);
    expect(read.allEnabled).toBe(false);
    expect(read.mixed).toBe(true);
  });
});
